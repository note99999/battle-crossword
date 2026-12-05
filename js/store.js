// localStorage 래퍼: 저장소를 쓸 수 없는 환경(사파리 개인정보 보호 모드 등)에서도 앱이 멈추지 않게 한다.
const Store = {
  get(key, fallback = null) {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  },
  set(key, val) {
    try {
      localStorage.setItem(key, String(val));
    } catch (e) {}
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch (e) {}
  },
  getJSON(key, fallback) {
    const raw = this.get(key);
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  },
  setJSON(key, val) {
    this.set(key, JSON.stringify(val));
  },
};
