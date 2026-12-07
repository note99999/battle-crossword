// 온라인 대전 통신
// 서버 없이 무료 공개 중계 서버(MQTT 브로커)를 거쳐 같은 방 사람들끼리 메시지를 주고받는다.
//
// - 가입·설치가 필요 없다. 대신 공개 서버라 보장(속도, 항상 켜져 있음)이 없고,
//   같은 방 코드를 아는 사람은 누구나 메시지를 볼 수 있다 (닉네임과 게임 진행만 오간다).
// - 사람이 많아지면 이 파일만 Supabase Realtime 같은 것으로 바꾸면 된다.
//   app.js는 OnlineRoom의 send / onMessage / onStatus만 쓴다.
//
// 아래는 MQTT 3.1.1에서 필요한 최소 기능(접속, 구독, 보내기, 연결 유지)만 직접 구현한 것이다.
const NET_BROKERS = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt"];
const NET_TOPIC_ROOT = "bcw-k7q2/v1"; // 다른 앱과 섞이지 않게 붙이는 앞부분
const NET_KEEPALIVE = 60; // 초. 이 시간 동안 아무 신호가 없으면 서버가 연결이 끊긴 것으로 본다

class MqttLite {
  constructor(url, clientId, will) {
    this.url = url;
    this.clientId = clientId;
    this.will = will; // { topic, payload } 갑자기 끊기면 서버가 대신 보내 주는 메시지
    this.ws = null;
    this.buf = new Uint8Array(0);
    this.packetId = 1;
    this.pingTimer = null;
    this.onMessage = () => {};
    this.onClose = () => {};
  }

  static utf8(s) {
    return new TextEncoder().encode(s);
  }
  static str(s) {
    const b = MqttLite.utf8(s);
    return [b.length >> 8, b.length & 255, ...b];
  }
  static bin(b) {
    return [b.length >> 8, b.length & 255, ...b];
  }
  static packet(type, body) {
    const len = [];
    let n = body.length;
    do {
      let d = n % 128;
      n = Math.floor(n / 128);
      if (n > 0) d |= 128;
      len.push(d);
    } while (n > 0);
    return new Uint8Array([type, ...len, ...body]);
  }

  connect(timeoutMs = 7000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) {
          try {
            this.ws && this.ws.close();
          } catch (e) {}
          reject(err);
        } else resolve();
      };
      const timer = setTimeout(() => done(new Error("timeout")), timeoutMs);
      let ws;
      try {
        ws = new WebSocket(this.url, "mqtt");
      } catch (e) {
        done(e);
        return;
      }
      this.ws = ws;
      ws.binaryType = "arraybuffer";
      ws.onopen = () => {
        let flags = 0x02; // clean session
        const payload = [...MqttLite.str(this.clientId)];
        if (this.will) {
          flags |= 0x04; // will, QoS 0, 보관 안 함
          payload.push(...MqttLite.str(this.will.topic), ...MqttLite.bin(MqttLite.utf8(this.will.payload)));
        }
        const body = [...MqttLite.str("MQTT"), 4, flags, NET_KEEPALIVE >> 8, NET_KEEPALIVE & 255, ...payload];
        ws.send(MqttLite.packet(0x10, body));
      };
      ws.onmessage = (e) => {
        const chunk = new Uint8Array(e.data);
        const merged = new Uint8Array(this.buf.length + chunk.length);
        merged.set(this.buf);
        merged.set(chunk, this.buf.length);
        this.buf = merged;
        this.readPackets((type, data) => {
          if (type === 0x20) {
            if (data[1] === 0) {
              this.pingTimer = setInterval(() => this.raw(MqttLite.packet(0xc0, [])), (NET_KEEPALIVE / 2) * 1000);
              done();
            } else done(new Error("refused " + data[1]));
          } else if ((type & 0xf0) === 0x30) {
            const tlen = (data[0] << 8) | data[1];
            const topic = new TextDecoder().decode(data.slice(2, 2 + tlen));
            const qos = (type >> 1) & 3;
            const start = 2 + tlen + (qos > 0 ? 2 : 0);
            const text = new TextDecoder().decode(data.slice(start));
            let msg = null;
            try {
              msg = JSON.parse(text);
            } catch (err) {}
            if (msg && typeof msg === "object") this.onMessage(topic, msg);
          }
        });
      };
      ws.onerror = () => done(new Error("socket error"));
      ws.onclose = () => {
        clearInterval(this.pingTimer);
        done(new Error("closed"));
        this.onClose();
      };
    });
  }

  // 받은 바이트에서 완성된 패킷을 하나씩 꺼낸다
  readPackets(handle) {
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      let mult = 1;
      let len = 0;
      let i = 1;
      let byte;
      do {
        if (i >= b.length) return;
        byte = b[i++];
        len += (byte & 127) * mult;
        mult *= 128;
      } while (byte & 128);
      if (b.length < i + len) return;
      const type = b[0];
      const data = b.slice(i, i + len);
      this.buf = b.slice(i + len);
      handle(type, data);
    }
  }

  raw(bytes) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(bytes);
  }
  subscribe(topic) {
    const id = this.packetId++ & 0xffff || 1;
    this.raw(MqttLite.packet(0x82, [id >> 8, id & 255, ...MqttLite.str(topic), 0]));
  }
  publish(topic, obj) {
    this.raw(MqttLite.packet(0x30, [...MqttLite.str(topic), ...MqttLite.utf8(JSON.stringify(obj))]));
  }
  // 정상 종료 (이때는 will 메시지가 나가지 않는다)
  close() {
    clearInterval(this.pingTimer);
    this.onClose = () => {};
    this.raw(MqttLite.packet(0xe0, []));
    try {
      this.ws && this.ws.close();
    } catch (e) {}
  }
}

// 방 하나. 방 코드가 같은 사람들끼리 같은 주제(topic)로 메시지를 주고받는다
class OnlineRoom {
  constructor(code, myId) {
    this.code = code;
    this.myId = myId;
    this.topic = `${NET_TOPIC_ROOT}/${code}`;
    this.client = null;
    this.closed = false;
    this.onMessage = () => {};
    this.onStatus = () => {}; // "connected" | "lost"
  }

  async open() {
    let lastErr = null;
    for (const url of NET_BROKERS) {
      const c = new MqttLite(url, `bcw_${this.myId}_${Math.random().toString(36).slice(2, 6)}`, {
        topic: this.topic,
        payload: JSON.stringify({ t: "bye", from: this.myId }),
      });
      try {
        await c.connect();
        this.client = c;
        c.onMessage = (topic, msg) => {
          if (topic === this.topic && msg.from !== this.myId) this.onMessage(msg);
        };
        c.onClose = () => {
          if (!this.closed) this.onStatus("lost");
        };
        c.subscribe(this.topic);
        this.onStatus("connected");
        return;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error("연결 실패");
  }

  send(msg) {
    if (this.client) this.client.publish(this.topic, { ...msg, from: this.myId });
  }

  close() {
    this.closed = true;
    if (this.client) this.client.close();
    this.client = null;
  }
}

// 헷갈리지 않는 글자로만 만든 방 코드 (0/O, 1/I 같은 것 뺌)
function makeRoomCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
}
