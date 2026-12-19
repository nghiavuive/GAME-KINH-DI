import { Net } from "./net.js";

const T = window.THREE;

const canvas = document.getElementById("view");
const menu = document.getElementById("menu");
const statusEl = document.getElementById("status");
const nameInput = document.getElementById("name");
const enterBtn = document.getElementById("enter");
const captionEl = document.getElementById("caption");
const rosterEl = document.getElementById("roster");
const flashEl = document.getElementById("flash");
const touchControls = document.getElementById("touchControls");
const joyBase = document.getElementById("joyBase");
const joyStick = document.getElementById("joyStick");
const lookPad = document.getElementById("lookPad");
const hintEl = document.getElementById("hint");

const IS_TOUCH = matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;

const net = new Net();

// ---------- Renderer / Scene ----------
const renderer = new T.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.shadowMap.enabled = false;

const scene = new T.Scene();
scene.background = new T.Color(0x05050a);
scene.fog = new T.FogExp2(0x05050a, 0.028);

const camera = new T.PerspectiveCamera(70, 1, 0.1, 400);
camera.position.set(0, 1.6, 70);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// ---------- Môi trường ----------
const ground = new T.Mesh(
  new T.PlaneGeometry(400, 400),
  new T.MeshStandardMaterial({ color: 0x15130f, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

scene.add(new T.AmbientLight(0x1a1a2a, 0.5));

const moon = new T.DirectionalLight(0x8899ff, 0.35);
moon.position.set(-40, 80, 30);
scene.add(moon);

function addLamp(x, z) {
  const pole = new T.Mesh(new T.CylinderGeometry(0.1, 0.1, 3.2, 6), new T.MeshStandardMaterial({ color: 0x222222 }));
  pole.position.set(x, 1.6, z);
  scene.add(pole);
  const bulb = new T.Mesh(new T.SphereGeometry(0.25, 8, 8), new T.MeshStandardMaterial({ color: 0xffdca0, emissive: 0xffbb55, emissiveIntensity: 1 }));
  bulb.position.set(x, 3.3, z);
  scene.add(bulb);
  const light = new T.PointLight(0xffcc77, 1.1, 22, 2);
  light.position.set(x, 3.3, z);
  scene.add(light);
  return { light, bulb, base: 1.1, phase: Math.random() * 10 };
}

const lamps = [];
for (let z = 70; z >= -100; z -= 18) {
  lamps.push(addLamp(-6, z));
  lamps.push(addLamp(6, z));
}

function addWallBlock(x, z, w, d, h = 8) {
  const wall = new T.Mesh(
    new T.BoxGeometry(w, h, d),
    new T.MeshStandardMaterial({ color: 0x2a241e, roughness: 1 })
  );
  wall.position.set(x, h / 2, z);
  scene.add(wall);
}

// Dãy nhà hai bên con đường chính, để tạo cảm giác hành lang trường học
for (let z = 70; z >= -100; z -= 24) {
  addWallBlock(-16, z, 10, 16);
  addWallBlock(16, z, 10, 16);
}

// ---------- Mốc cốt truyện ----------
const zoneMarkers = new Map();
function buildZoneMarkers(zones) {
  for (const z of zones) {
    const marker = new T.Mesh(
      new T.SphereGeometry(0.4, 12, 12),
      new T.MeshStandardMaterial({ color: 0x661111, emissive: 0xaa2222, emissiveIntensity: 0.9, transparent: true, opacity: 0.85 })
    );
    marker.position.set(z.x, 1.1, z.z);
    scene.add(marker);
    zoneMarkers.set(z.id, marker);
  }
}

// ---------- Con ma ----------
function buildGhostMesh() {
  const group = new T.Group();
  const robe = new T.Mesh(
    new T.ConeGeometry(0.75, 2.6, 10, 1, true),
    new T.MeshStandardMaterial({ color: 0x0a0a0d, roughness: 1, side: T.DoubleSide })
  );
  robe.position.y = 1.3;
  group.add(robe);
  const eyeMat = new T.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff0000, emissiveIntensity: 2 });
  const eyeGeo = new T.SphereGeometry(0.08, 6, 6);
  const eyeL = new T.Mesh(eyeGeo, eyeMat); eyeL.position.set(-0.16, 2.15, 0.62);
  const eyeR = new T.Mesh(eyeGeo, eyeMat); eyeR.position.set(0.16, 2.15, 0.62);
  group.add(eyeL, eyeR);
  const glow = new T.PointLight(0xff2222, 0.6, 6, 2);
  glow.position.y = 2.1;
  group.add(glow);
  return group;
}
const ghostMesh = buildGhostMesh();
scene.add(ghostMesh);

// ---------- Người chơi khác ----------
function buildPlayerMesh() {
  // CapsuleGeometry chỉ có từ Three.js r142 trở lên; CDN đang dùng r128 nên
  // dùng hình trụ thay thế (đầu đã có sphere riêng che phần trên).
  const group = new T.Group();
  const body = new T.Mesh(new T.CylinderGeometry(0.35, 0.35, 1.0, 8), new T.MeshStandardMaterial({ color: 0x5577aa }));
  body.position.y = 1.0;
  group.add(body);
  const head = new T.Mesh(new T.SphereGeometry(0.28, 10, 10), new T.MeshStandardMaterial({ color: 0xe0c9a6 }));
  head.position.y = 1.75;
  group.add(head);
  return group;
}
const otherPlayers = new Map(); // id -> { group }

// ---------- Điều khiển góc nhìn + di chuyển ----------
let yaw = Math.PI;
let pitch = 0;
let pointerLocked = false;
const keys = new Set();

// Chuột (PC): pointer lock
canvas.addEventListener("click", () => {
  if (net.onReady && !IS_TOUCH) canvas.requestPointerLock();
});
document.addEventListener("pointerlockchange", () => {
  pointerLocked = document.pointerLockElement === canvas;
});
document.addEventListener("mousemove", (e) => {
  if (!pointerLocked) return;
  yaw -= e.movementX * 0.0022;
  pitch -= e.movementY * 0.0022;
  pitch = Math.max(-1.3, Math.min(1.3, pitch));
});
window.addEventListener("keydown", (e) => keys.add(e.code));
window.addEventListener("keyup", (e) => keys.delete(e.code));

// Cảm ứng (điện thoại/tablet): joystick ảo bên trái để đi, vuốt bên phải để xoay góc nhìn
let joyVec = { x: 0, y: 0 };
let joyTouchId = null;
let lookTouchId = null;
let lastLookX = 0, lastLookY = 0;

function setupTouchControls() {
  touchControls.classList.add("show");
  hintEl.textContent = "Cần/trái: di chuyển · Vuốt phải: xoay góc nhìn";

  joyBase.addEventListener("touchstart", (e) => {
    const t = e.changedTouches[0];
    joyTouchId = t.identifier;
    updateJoy(t);
    e.preventDefault();
  }, { passive: false });

  function updateJoy(t) {
    const rect = joyBase.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    let dx = t.clientX - cx, dy = t.clientY - cy;
    const max = rect.width / 2;
    const len = Math.hypot(dx, dy) || 1;
    if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
    joyStick.style.transform = `translate(${dx}px, ${dy}px)`;
    joyVec.x = dx / max;
    joyVec.y = dy / max;
  }

  function endJoy() {
    joyTouchId = null;
    joyVec.x = 0; joyVec.y = 0;
    joyStick.style.transform = "translate(0,0)";
  }

  window.addEventListener("touchmove", (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyTouchId) { updateJoy(t); e.preventDefault(); }
      if (t.identifier === lookTouchId) {
        yaw -= (t.clientX - lastLookX) * 0.0045;
        pitch -= (t.clientY - lastLookY) * 0.0045;
        pitch = Math.max(-1.3, Math.min(1.3, pitch));
        lastLookX = t.clientX; lastLookY = t.clientY;
        e.preventDefault();
      }
    }
  }, { passive: false });

  window.addEventListener("touchend", (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyTouchId) endJoy();
      if (t.identifier === lookTouchId) lookTouchId = null;
    }
  });

  lookPad.addEventListener("touchstart", (e) => {
    const t = e.changedTouches[0];
    lookTouchId = t.identifier;
    lastLookX = t.clientX; lastLookY = t.clientY;
    e.preventDefault();
  }, { passive: false });
}

if (IS_TOUCH) setupTouchControls();

const MOVE_SPEED = 5.2;
const BOUND = 18;

function updateMovement(dt) {
  let forward = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
  let strafe = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
  if (IS_TOUCH && (joyVec.x || joyVec.y)) {
    forward = -joyVec.y;
    strafe = joyVec.x;
  }
  if (forward || strafe) {
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const dx = (-sin * forward + cos * strafe) * MOVE_SPEED * dt;
    const dz = (-cos * forward - sin * strafe) * MOVE_SPEED * dt;
    camera.position.x = Math.max(-BOUND, Math.min(BOUND, camera.position.x + dx));
    camera.position.z += dz;
    camera.position.z = Math.max(-110, Math.min(90, camera.position.z));
  }
  camera.rotation.order = "YXZ";
  camera.rotation.y = yaw;
  camera.rotation.x = pitch;
}

// ---------- Caption / jumpscare ----------
let captionTimer = null;
function showCaption(text) {
  captionEl.textContent = text;
  captionEl.classList.add("show");
  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => captionEl.classList.remove("show"), 6000);
}

let audioCtx = null;
function scream() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(900, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(90, audioCtx.currentTime + 0.5);
    gain.gain.setValueAtTime(0.25, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.6);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.6);
  } catch { /* trình duyệt chặn âm thanh trước tương tác */ }
}

function jumpscare(onMe) {
  flashEl.classList.remove("on");
  void flashEl.offsetWidth;
  flashEl.classList.add("on");
  scream();
  if (onMe) showCaption("👁️ NÓ Ở NGAY SAU LƯNG BẠN...");
}

// ---------- HUD danh sách người chơi ----------
function syncRoster() {
  const names = [...net.players.values()].map((p) => p.name || "?");
  rosterEl.textContent = `Trong trường: bạn${names.length ? ", " + names.join(", ") : ""}`;
}

// ---------- Vòng lặp chính ----------
let lastT = performance.now();
let lastSend = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;

  if (net.onReady) {
    updateMovement(dt);

    if (now - lastSend > 80) {
      lastSend = now;
      net.sendPose(camera.position.x, camera.position.z, yaw);
    }

    // Đồng bộ người chơi khác
    for (const [id, p] of net.players) {
      let entry = otherPlayers.get(id);
      if (!entry) {
        const group = buildPlayerMesh();
        scene.add(group);
        entry = { group };
        otherPlayers.set(id, entry);
      }
      entry.group.position.set(p.x, 0, p.z);
      entry.group.rotation.y = p.yaw;
    }
    for (const id of [...otherPlayers.keys()]) {
      if (!net.players.has(id)) {
        scene.remove(otherPlayers.get(id).group);
        otherPlayers.delete(id);
      }
    }

    // Con ma
    ghostMesh.position.set(net.ghost.x, 0, net.ghost.z);
    const t = now * 0.001;
    ghostMesh.position.y = Math.sin(t * 1.5) * 0.08;

    // Đèn chập chờn ma quái
    for (const lamp of lamps) {
      lamp.light.intensity = lamp.base * (0.6 + 0.4 * Math.abs(Math.sin(t * 6 + lamp.phase)) * (Math.random() > 0.02 ? 1 : 0));
    }

    syncRoster();
  }

  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

// ---------- Khởi động ----------
enterBtn.addEventListener("click", async () => {
  const name = (nameInput.value || "Khách").trim().slice(0, 16) || "Khách";
  statusEl.textContent = "Đang kết nối...";
  enterBtn.disabled = true;
  try {
    await net.connect(name);
    buildZoneMarkers(net.zones);
    net.onStory = (text) => showCaption(text);
    net.onJumpscare = (onMe) => jumpscare(onMe);
    menu.style.display = "none";
    statusEl.textContent = "";
  } catch (err) {
    statusEl.textContent = "Lỗi: " + err.message;
    enterBtn.disabled = false;
  }
});
nameInput.addEventListener("keydown", (e) => { if (e.key === "Enter") enterBtn.click(); });
