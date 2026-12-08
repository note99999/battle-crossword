// 온라인 대전 통신 — Supabase Realtime (Broadcast + Presence)
//
//  · 방 하나 = 채널 하나: bcw:room:{방 코드}. 방 코드를 아는 사람끼리만 같은 채널에 모인다.
//  · 빠른 대전 대기열 = bcw:lobby:quick. 공개 방 방장이 Presence에 방 정보를 실어 두면,
//    대기열에 있는 사람이 그 목록을 읽어 들어간다.
//  · app.js는 OnlineRoom의 send / onMessage / onStatus / onLeave / setPresence만 쓴다.
//    (메시지 규약은 예전 MQTT 중계 서버 때와 똑같다: from·t·...)
//  · 로그인(익명)은 js/sb.js가 앱을 열 때 미리 해 둔다. SDK나 네트워크가 없으면
//    open()이 실패하고, 화면에는 "연결하지 못했어요"가 뜬다 (싱글·AI 대전은 그대로).
const NET_EVENT = "msg"; // Broadcast 이벤트 이름
const NET_LOBBY_CHANNEL = "bcw:lobby:quick";
const NET_CHANNEL_PREFIX = "bcw:room:";
// 붙어 있다가 끊기면 SDK가 다시 붙을 때까지 이만큼 기다린다 (화면을 보고 있는 시간 기준).
// 폰에서 카톡으로 초대 링크를 보내러 갔다 오거나 잠깐 화면이 꺼지면 연결이 몇 초 끊기는데,
// 그때마다 방에서 튕기지 않게 한다
const NET_RECONNECT_MS = 20000;

class OnlineRoom {
  constructor(code, myId) {
    this.code = code;
    this.myId = myId;
    this.channelName = code === "_lobby" ? NET_LOBBY_CHANNEL : NET_CHANNEL_PREFIX + code;
    this.channel = null;
    this.closed = false;
    this.meta = { id: myId };
    this.onMessage = () => {};
    this.onStatus = () => {}; // "connected" | "reconnecting" | "reconnected" | "lost"
    this.onLeave = () => {}; // 같은 채널에 있던 사람이 나갔을 때 (presence)
    this.onPresence = () => {}; // presence 상태가 바뀔 때 (key → 메타 배열)
    this.down = false; // 붙었다가 끊겨서 다시 붙기를 기다리는 중
    this.downTimer = null;
    this.onVisible = null;
  }
  // 끊김: 바로 포기하지 않고 SDK가 다시 붙기를 기다린다.
  // 화면이 꺼져 있는(백그라운드) 동안에는 시간을 재지 않고, 다시 보일 때부터 잰다
  markDown() {
    if (this.closed || this.down) return;
    this.down = true;
    this.onStatus("reconnecting");
    this.nudge();
    const wait = () => {
      clearTimeout(this.downTimer);
      this.downTimer = setTimeout(() => {
        if (this.closed || !this.down) return;
        if (typeof document !== "undefined" && document.hidden) return wait();
        this.down = false;
        this.onStatus("lost");
      }, NET_RECONNECT_MS);
    };
    wait();
  }
  markUp() {
    if (!this.down || this.closed) return;
    this.down = false;
    clearTimeout(this.downTimer);
    // 서버의 presence는 끊길 때 지워지므로 다시 올린다
    try {
      Promise.resolve(this.channel && this.channel.track({ ...this.meta })).catch(() => {});
    } catch (e) {}
    this.onStatus("reconnected");
  }
  // 소켓이 죽어 있으면 다시 붙여 보라고 SDK를 깨운다 (백그라운드에서 돌아왔을 때 등)
  nudge() {
    try {
      const rt = window.SB && window.SB.client && window.SB.client.realtime;
      if (rt && typeof rt.isConnected === "function" && !rt.isConnected()) rt.connect();
    } catch (e) {}
  }

  presence() {
    try {
      return this.channel ? this.channel.presenceState() || {} : {};
    } catch (e) {
      return {};
    }
  }

  async open() {
    const sb = window.SB;
    if (!sb || !sb.ready) throw new Error("supabase 없음");
    const ready = await sb.ready;
    if (!ready || !sb.client) throw new Error("연결 실패");
    if (this.closed) throw new Error("닫힘");

    const ch = sb.client.channel(this.channelName, {
      config: {
        broadcast: { self: false }, // 내가 보낸 메시지는 돌아오지 않는다 (보낸 사람은 이미 화면에 반영)
        presence: { key: this.myId },
      },
    });
    this.channel = ch;

    ch.on("broadcast", { event: NET_EVENT }, (msg) => {
      const p = msg && msg.payload;
      if (!p || typeof p !== "object") return;
      if (!p.from || p.from === this.myId) return;
      this.onMessage(p);
    });
    ch.on("presence", { event: "sync" }, () => {
      this.onPresence(this.presence());
    });
    ch.on("presence", { event: "leave" }, (e) => {
      const key = e && e.key;
      if (key && key !== this.myId) this.onLeave(key);
    });

    await new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error(firstErr || "timeout"));
      }, 12000);
      let firstErr = "";
      ch.subscribe((status) => {
        if (!settled) {
          if (status === "SUBSCRIBED") {
            settled = true;
            clearTimeout(timer);
            resolve();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            // 페이지를 막 열었을 때(초대 링크로 바로 들어올 때) SDK가 첫 연결을 한 번 끊고 다시 붙는다.
            // 그 첫 오류에서 포기하면 초대 링크 입장이 매번 실패하므로, SDK가 다시 붙을 때까지(최대 12초) 기다린다
            firstErr = status;
          }
          return;
        }
        // 붙은 뒤에 끊긴 경우: SDK가 소켓과 채널을 다시 붙이므로 잠깐 기다린다
        if (this.closed) return;
        if (status === "SUBSCRIBED") this.markUp();
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") this.markDown();
      });
    }).catch((e) => {
      try {
        ch.unsubscribe();
      } catch (_) {}
      if (this.channel === ch) this.channel = null;
      throw e;
    });

    // 내가 이 방에 있다는 표시 (퇴장 감지 · 대기열 방 목록에 쓰인다)
    try {
      await ch.track({ ...this.meta });
    } catch (e) {}
    // 백그라운드에서 돌아오면 연결이 살아 있는지 확인하고, 죽었으면 바로 다시 붙인다
    if (typeof document !== "undefined") {
      this.onVisible = () => {
        if (document.hidden || this.closed) return;
        this.nudge();
      };
      document.addEventListener("visibilitychange", this.onVisible);
    }
    this.onStatus("connected");
  }

  send(msg) {
    const ch = this.channel;
    if (!ch) return;
    try {
      Promise.resolve(ch.send({ type: "broadcast", event: NET_EVENT, payload: { ...msg, from: this.myId } })).catch(() => {});
    } catch (e) {}
  }

  // Presence에 실어 두는 정보를 바꾼다 (대기열: { room: {...} })
  async setPresence(meta) {
    this.meta = { ...this.meta, ...meta };
    if (!this.channel) return;
    try {
      await this.channel.track(this.meta);
    } catch (e) {}
  }

  close() {
    this.closed = true;
    this.down = false;
    clearTimeout(this.downTimer);
    if (this.onVisible) document.removeEventListener("visibilitychange", this.onVisible);
    this.onVisible = null;
    const ch = this.channel;
    this.channel = null;
    if (!ch) return;
    try {
      ch.untrack();
    } catch (e) {}
    try {
      ch.unsubscribe();
    } catch (e) {}
  }
}

// 헷갈리지 않는 글자로만 만든 방 코드 (0/O, 1/I 같은 것 뺌)
function makeRoomCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
}
