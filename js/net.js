export class Net {
  constructor() {
    this.ws = null;
    this.id = null;
    this.players = new Map(); // id -> {id,name,x,z,yaw}
    this.ghost = { x: 10, z: -10 };
    this.zones = [];
    this.onStory = null;
    this.onJumpscare = null;
    this.onReady = false;
  }

  connect(name) {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      this.ws = new WebSocket(`${proto}//${location.host}/ws`);

      this.ws.addEventListener("open", () => {
        this.ws.send(JSON.stringify({ t: "name", name }));
      });

      this.ws.addEventListener("message", (ev) => {
        let m;
        try { m = JSON.parse(ev.data); } catch { return; }
        this._handle(m, resolve);
      });

      this.ws.addEventListener("close", () => { this.onReady = false; });
      this.ws.addEventListener("error", () => reject(new Error("Không kết nối được máy chủ")));
    });
  }

  _handle(m, resolve) {
    switch (m.t) {
      case "welcome":
        this.id = m.id;
        this.zones = m.zones;
        this.ghost = m.ghost;
        this.onReady = true;
        resolve();
        break;
      case "roster":
        for (const p of m.list) if (p.id !== this.id) this.players.set(p.id, p);
        break;
      case "join":
        if (m.id !== this.id && !this.players.has(m.id)) this.players.set(m.id, { id: m.id, name: m.name, x: 0, z: 70, yaw: 0 });
        break;
      case "leave":
        this.players.delete(m.id);
        break;
      case "pose": {
        const p = this.players.get(m.id);
        if (p) { p.x = m.x; p.z = m.z; p.yaw = m.yaw; }
        else this.players.set(m.id, { id: m.id, name: "?", x: m.x, z: m.z, yaw: m.yaw });
        break;
      }
      case "ghost":
        this.ghost.x = m.x;
        this.ghost.z = m.z;
        break;
      case "story":
        if (this.onStory) this.onStory(m.text);
        break;
      case "jumpscare":
        if (this.onJumpscare) this.onJumpscare(m.targetId === this.id);
        break;
    }
  }

  sendPose(x, z, yaw) {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify({ t: "pose", x, z, yaw }));
    }
  }
}
