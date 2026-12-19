// Phòng chơi "Trường Cũ Online": nhiều người đi tự do trong 1 thế giới
// 3D kinh dị, máy chủ giữ vị trí con ma + các mốc cốt truyện dùng chung.

export const ZONES = [
  { id: "bus", x: 0, z: 60, r: 10, text: "Tài xế từ từ quay đầu 360 độ nhìn bạn: 'Hôm nay sẽ là một ngày thú vị đấy.'" },
  { id: "class", x: 0, z: 0, r: 14, text: "Cô giáo: 'Cô mời em số 67 lên bảng trả bài! Thế chồng của Xuân Diệu là ai?'" },
  { id: "dinner", x: -40, z: -20, r: 10, text: "Bố đập mạnh đũa xuống bàn, mặt đỏ tía tai rồi gọi điện cho cô giáo ngay lập tức." },
  { id: "gate", x: 0, z: -70, r: 12, text: "Không có tiếng còi báo cháy, chỉ có tiếng tụng kinh tà đạo vọng ra từ cổng trường..." },
  { id: "ritual", x: 30, z: -90, r: 10, text: "Các thầy cô mặc áo trắng đang làm nghi lễ hiến tế... 'Rắc!' — có người vừa giẫm phải cành cây khô." },
  { id: "storage", x: 60, z: -60, r: 10, text: "Nhà kho tối tăm, tay chân bị trói, bên cạnh có một mảnh dao lam rỉ sét." },
];

const GHOST_SPEED = 3.4;
const JUMPSCARE_RADIUS = 4.5;
const JUMPSCARE_COOLDOWN = 9000;
const POSE_MAX_STEP = 40; // chống dạy, 1 lần gửi không được nhảy quá xa

function dist2(ax, az, bx, bz) {
  const dx = ax - bx, dz = az - bz;
  return dx * dx + dz * dz;
}

export class Room {
  constructor(id, hub) {
    this.id = id;
    this.hub = hub;
    this.members = new Map(); // ws -> {id,name,x,z,yaw}
    this.nextId = 1;
    this.triggered = new Set();
    this.ghost = { x: 10, z: -10, lastScareAt: 0 };
  }

  join(ws, name) {
    const id = "p" + this.nextId++;
    const member = { id, name: (name || "Khách").slice(0, 16), x: 0, z: 70, yaw: 0 };
    this.members.set(ws, member);
    ws.send(JSON.stringify({ t: "welcome", id, zones: ZONES, ghost: this.ghost }));
    this.broadcast({ t: "join", id, name: member.name });
    this._sendRoster(ws);
    return member;
  }

  leave(ws) {
    const member = this.members.get(ws);
    if (!member) return;
    this.members.delete(ws);
    this.broadcast({ t: "leave", id: member.id });
  }

  _sendRoster(ws) {
    const list = [...this.members.values()].map((m) => ({ id: m.id, name: m.name, x: m.x, z: m.z, yaw: m.yaw }));
    ws.send(JSON.stringify({ t: "roster", list }));
  }

  handle(ws, msg) {
    const member = this.members.get(ws);
    if (!member) return;

    if (msg.t === "pose") {
      const x = Number(msg.x), z = Number(msg.z), yaw = Number(msg.yaw);
      if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(yaw)) return;
      if (dist2(x, z, member.x, member.z) > POSE_MAX_STEP * POSE_MAX_STEP) return;
      member.x = x;
      member.z = z;
      member.yaw = yaw;
      this.broadcast({ t: "pose", id: member.id, x, z, yaw }, ws);
      this._checkZones(member);
    }
  }

  _checkZones(member) {
    for (const z of ZONES) {
      const key = z.id; // mốc cốt truyện dùng chung cho cả phòng, chỉ nổ 1 lần
      if (this.triggered.has(key)) continue;
      if (dist2(member.x, member.z, z.x, z.z) <= z.r * z.r) {
        this.triggered.add(key);
        this.broadcast({ t: "story", id: z.id, text: z.text, by: member.name });
      }
    }
  }

  tick(dt, now) {
    if (this.members.size === 0) return;

    // Ma lờ đờ trôi về phía người chơi gần nhất, lâu lâu đổi hướng ngẫu nhiên
    let nearest = null, best = Infinity;
    for (const m of this.members.values()) {
      const d = dist2(this.ghost.x, this.ghost.z, m.x, m.z);
      if (d < best) { best = d; nearest = m; }
    }
    if (nearest) {
      const dx = nearest.x - this.ghost.x, dz = nearest.z - this.ghost.z;
      const len = Math.hypot(dx, dz) || 1;
      this.ghost.x += (dx / len) * GHOST_SPEED * dt;
      this.ghost.z += (dz / len) * GHOST_SPEED * dt;

      if (len <= JUMPSCARE_RADIUS && now - this.ghost.lastScareAt > JUMPSCARE_COOLDOWN) {
        this.ghost.lastScareAt = now;
        this.broadcast({ t: "jumpscare", targetId: nearest.id });
      }
    }
    this.broadcast({ t: "ghost", x: this.ghost.x, z: this.ghost.z });
  }

  broadcast(msg, except) {
    const raw = JSON.stringify(msg);
    for (const ws of this.members.keys()) {
      if (ws === except) continue;
      if (ws.readyState === 1) ws.send(raw);
    }
  }
}

export class Hub {
  constructor(clock) {
    this.clock = clock || (() => Date.now());
    this.room = new Room("main", this);
  }

  join(ws) {
    this.room.join(ws);
  }

  leave(ws) {
    this.room.leave(ws);
  }

  receive(ws, raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg.t === "name") {
      const member = this.room.members.get(ws);
      if (member && typeof msg.name === "string") member.name = msg.name.slice(0, 16) || member.name;
      return;
    }
    this.room.handle(ws, msg);
  }

  tick(dt) {
    this.room.tick(dt, this.clock());
  }
}
