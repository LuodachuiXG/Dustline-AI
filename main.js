import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
const $ = (s) => document.querySelector(s),
  V = T.Vector3,
  scene = new T.Scene(),
  cam = new T.PerspectiveCamera(45, 0.1, 0.025, 180),
  r = new T.WebGLRenderer({ antialias: true });
document.body.append(r.domElement);
scene.add(cam);
cam.rotation.order = "YXZ";
function resize() {
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
  r.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  r.setSize(innerWidth, innerHeight);
}
onresize = resize;
resize();
scene.background = new T.Color(0xffdbab);
scene.fog = new T.FogExp2(0xffcd9c, 0.026);
const sky = new T.Mesh(
  new T.SphereGeometry(120, 48, 32),
  new T.ShaderMaterial({
    side: T.BackSide,
    vertexShader:
      "varying vec3 d; void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:
      "varying vec3 d;void main(){vec3 v=normalize(d);float a=distance(v,normalize(vec3(.08,.235,-1.)));gl_FragColor=vec4(mix(vec3(1.,.79,.55),vec3(.24,.58,.76),smoothstep(.0,.52,v.y))+vec3(1.,.55,.23)*(.24*exp(-6.*a)+1.-smoothstep(.048,.05,a)),1.);}",
  }),
);
scene.add(sky);
scene.add(new T.HemisphereLight(0xfffaff, 0xe0ae91, 1.65));
let sun = new T.DirectionalLight(0xffdbad, 2.6);
sun.position.set(19, 24, -13);
scene.add(sun);
sun.castShadow = true;
r.shadowMap.enabled = true;
r.shadowMap.type = T.PCFSoftShadowMap;
Object.assign(sun.shadow.camera, {
  left: -30,
  right: 30,
  top: 30,
  bottom: -30,
  far: 85,
});
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.025;
function group(parent, x = 0, y = 0, z = 0) {
  let g = new T.Group();
  parent.add(g);
  g.position.set(x, y, z);
  return g;
}
let world = group(scene),
  cube = new T.BoxGeometry(),
  mats = {};
function box(g, x, y, z, w, h, d, c, geo = cube) {
  let m = new T.Mesh(
    geo,
    (mats[c] ??= new T.MeshStandardMaterial({ color: c, flatShading: true })),
  );
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return m;
}
function bake(g) {
  g.updateWorldMatrix(true, true);
  let inv = g.matrixWorld.clone().invert(),
    arr = [];
  g.traverse((o) => {
    if (!o.isMesh) return;
    let a = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    a.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (a.attributes.color) {
      arr.push(a);
      return;
    }
    let colors = new Float32Array(a.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3)
      o.material.color.toArray(colors, i);
    a.setAttribute("color", new T.BufferAttribute(colors, 3));
    arr.push(a);
  });
  g.clear();
  let m = new T.Mesh(
    mergeGeometries(arr),
    new T.MeshStandardMaterial({ vertexColors: true, flatShading: true }),
  );
  m.receiveShadow = m.castShadow = true;
  g.add(m);
}
const steel = 0x394958,
  orange = 0xcc5427,
  sand = 0xd7af81,
  black = 0x151e29,
  blue = 0x31738a,
  wall = 0xc9b59c;
box(world, 0, -0.1, 0, 110, 0.2, 110, sand);
let seed = 7,
  rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < 85; i++) {
  let a = i * 2.4,
    s = 32 + rand() * 24,
    h = 4 + rand() * 13;
  box(
    world,
    Math.sin(a) * s,
    h / 2 - 1,
    Math.cos(a) * s,
    5 + rand() * 6,
    h,
    7,
    i % 2 ? 0xac6241 : 0xbf7950,
    new T.CylinderGeometry(0.66, 1, 1, 7),
  );
}
for (let i = 0; i < 650; i++)
  box(
    world,
    rand() * 40 - 20,
    0.003,
    rand() * 40 - 20,
    0.05 + rand() * 0.32,
    0.008,
    rand() * 0.12,
    i % 2 ? 0xc19b74 : 0xe5bc90,
  );
import terrain from "./terrain.json";
const blocks = terrain.map((b) => new T.Box3(new V(...b.Min), new V(...b.Max)));
let obstacleIndex = 0;
function block(x, z, w, h, d, c = wall) {
  const obstacle = blocks[obstacleIndex++];
  if (
    !obstacle.min.equals(new V(x - w / 2, 0, z - d / 2)) ||
    !obstacle.max.equals(new V(x + w / 2, h, z + d / 2))
  )
    throw Error("地图与碰撞数据不一致");
  box(world, x, h / 2, z, w, h, d, c);
}
for (let sign of [-1, 1]) {
  block(0, sign * 20, 41, 3, 1);
  block(sign * 20, 0, 1, 3, 40);
  for (let j = -18; j <= 18; j += 4) {
    box(world, j, 1.6, sign * 20, 0.35, 3.2, 1.3, steel);
    box(world, sign * 20, 1.6, j, 1.3, 3.2, 0.35, steel);
  }
  for (let j of [-5, 5]) box(world, j, 0.009, 0, 0.1, 0.01, 39, 0xffda82);
}
function cargo(x, z, turn, c) {
  block(x, z, turn ? 3 : 7, 2.9, turn ? 7 : 3, c);
  let g = group(world, x, 0, z);
  if (turn) g.rotation.y = Math.PI / 2;
  for (let k of [-1, 1]) {
    for (let j = -3.3; j < 3.5; j += 0.33)
      box(g, j, 1.45, k * 1.51, 0.11, 2.75, 0.08, c);
    for (let y of [0.12, 2.78]) box(g, 0, y, k * 1.52, 7.1, 0.2, 0.1, steel);
    for (let j of [-1.27, -0.22, 0.22, 1.27])
      box(g, k * 3.52, 1.45, j, 0.09, 2.8, 0.07, steel);
    box(g, -2.6, 2, k * 1.57, 1, 0.45, 0.04, wall);
  }
}
for (let k of [-1, 1]) {
  cargo(10 * k, 9 * k, true, blue);
  cargo(-12 * k, 10 * k, false, orange);
  cargo(6 * k, -4 * k, false, k > 0 ? orange : blue);
  block(-4 * k, 12 * k, 4, 1.12, 1.2);
  block(15 * k, -2 * k, 2, 2.3, 5);
  for (let [x, z, h] of [
    [2, 8, 2],
    [1, 1, 1.25],
    [14, 5, 1.3],
    [17, 14, 2],
    [7, 15, 1.25],
    [-6, 1, 1.2],
  ]) {
    block(k * x, k * z, 2, h, 2, 0x99633d);
    for (let a of [-0.87, 0.87]) {
      box(world, x * k + a, h / 2, z * k, 0.16, h + 0.04, 2.06, steel);
      box(world, x * k, h / 2, z * k + a, 2.06, h + 0.05, 0.16, steel);
    }
  }
}
function label(txt, x, y, z) {
  let el = document.createElement("canvas");
  el.width = 512;
  el.height = 256;
  let ctx = el.getContext("2d");
  ctx.fillStyle = "#fff3cf";
  ctx.font = "1000 238px Arial";
  ctx.fillText(txt, 86, 214);
  let tex = new T.CanvasTexture(el);
  tex.colorSpace = T.SRGBColorSpace;
  let m = new T.Mesh(
    new T.PlaneGeometry(5, 2.5),
    new T.MeshBasicMaterial({ map: tex, transparent: true }),
  );
  scene.add(m);
  m.position.set(x, y, z);
}
function tower(x, z) {
  let g = group(world, x, 0, z);
  for (let [y, w, h, c] of [
    [4, 4, 8, wall],
    [6, 4.05, 3, orange],
    [8, 6, 0.45, steel],
    [9, 5, 2, 0x284050],
    [10, 5.8, 0.45, wall],
    [10.35, 5.4, 0.3, orange],
  ])
    box(g, 0, y, 0, w, h, w, c);
  for (let a = -2.5; a <= 2.5; a += 1.25)
    for (let b of [-2.5, 2.5]) {
      box(g, a, 9, b, 0.13, 2, 0.13, steel);
      box(g, b, 9, a, 0.13, 2, 0.13, steel);
    }
  box(g, 1, 12, 0, 0.12, 6, 0.12, steel);
  box(g, 1.7, 14, 0, 1.4, 0.75, 0.05, orange);
  label("07", x + 0.25, 6, z + 2.04);
}
tower(-5, -23);
tower(23, 5);
for (let x of [-18, 5, 18]) {
  box(world, x, 4, -19, 0.2, 8, 0.2, steel);
  box(world, x, 7.5, -19, 2, 0.16, 0.2, steel);
  if (x < 18)
    for (let j of [0, 0.65]) {
      let end = x < 0 ? 5 : 18;
      let path = new T.QuadraticBezierCurve3(
        new V(x, 7.5 - j, -19),
        new V((x + end) / 2, 4 - j, -19),
        new V(end, 7.5 - j, -19),
      );
      box(
        world,
        0,
        0,
        0,
        1,
        1,
        1,
        black,
        new T.TubeGeometry(path, 24, 0.026, 4),
      );
    }
}
bake(world);
function gun(type) {
  let g = new T.Group(),
    b = (...args) => box(g, ...args);
  if (type === 2) {
    b(0, 0, 0, 0.05, 0.05, 0.27, black);
    b(0, 0, -0.13, 0.07, 0.14, 0.03, orange);
    b(0, 0, -0.3, 0.025, 0.085, 0.32, 0xb9c9d5);
    b(0, 0.013, -0.47, 0.024, 0.058, 0.09, steel).rotation.x = -0.45;
  } else {
    b(0, -0.08, 0, 0.068, 0.19, 0.09, black).rotation.x = -0.25;
    b(0, 0.03, -0.09, 0.09, 0.1, 0.32, steel);
    b(0, 0.061, -0.09, 0.095, 0.055, 0.33, black);
    b(0, 0.03, -0.26, 0.06, 0.06, 0.06, black);
    if (!type) {
      b(0, 0, 0.19, 0.08, 0.13, 0.29, black);
      b(0, 0.03, -0.39, 0.085, 0.11, 0.31, 0x775c43);
      b(0, -0.12, -0.18, 0.071, 0.22, 0.105, black).rotation.x = 0.27;
      b(0, -0.17, -0.195, 0.073, 0.035, 0.11, orange);
      b(0, 0.04, -0.6, 0.04, 0.04, 0.2, black);
      b(0, 0.04, -0.735, 0.065, 0.065, 0.14, steel);
      for (let j = 0; j < 14; j++)
        b(0, 0.099, -j * 0.04, 0.097, 0.019, 0.019, black);
      for (let j = 0; j < 6; j++)
        b(0, 0.04, -0.3 - j * 0.037, 0.09, 0.033, 0.018, black);
      for (let k of [-1, 1]) b(0.052 * k, 0.15, -0.1, 0.018, 0.1, 0.09, black);
      b(0, 0.21, -0.1, 0.12, 0.02, 0.09, steel);
      b(0, 0.135, -0.51, 0.02, 0.08, 0.025, black);
    }
  }
  bake(g);
  return g;
}
function soldier(team) {
  let g = new T.Group(),
    cloth = 0x46515a,
    armor = 0x293542,
    trim = team ? 0x30cfef : 0xff5025;
  let b = (...args) => box(g, ...args);
  for (let k of [-1, 1]) {
    b(k * 0.155, 0.45, 0, 0.26, 0.82, 0.28, cloth).rotation.z = k * 0.09;
    b(k * 0.17, 0.44, -0.15, 0.21, 0.22, 0.09, armor);
    b(k * 0.19, 0.11, -0.04, 0.27, 0.22, 0.4, black);
    b(k * 0.27, 0.72, 0, 0.11, 0.26, 0.24, armor);
  }
  b(0, 1.1, 0, 0.54, 0.61, 0.35, cloth);
  b(0, 1.17, -0.06, 0.58, 0.48, 0.38, armor);
  b(0, 1.17, 0.23, 0.48, 0.61, 0.23, armor);
  b(0, 1.28, 0.35, 0.46, 0.068, 0.02, trim);
  b(0, 0.88, 0, 0.59, 0.115, 0.42, black);
  for (let j = -2; j <= 2; j++) {
    b(0.104 * j, 1.06, -0.27, 0.093, 0.24, 0.11, steel);
    b(0.104 * j, 1.12, -0.33, 0.096, 0.055, 0.025, black);
  }
  b(0, 1.32, -0.26, 0.28, 0.07, 0.025, trim);
  let head = group(g, 0, 1.63, -0.06);
  head.rotation.y = 0.38;
  let h = (...args) => box(head, ...args);
  h(0, -0.025, 0, 0.38, 0.41, 0.37, black);
  h(0, 0.135, 0, 0.46, 0.19, 0.46, armor);
  h(0, 0.235, 0, 0.37, 0.06, 0.37, steel);
  h(0, 0.085, -0.21, 0.47, 0.055, 0.15, black);
  h(0, 0.005, -0.2, 0.391, 0.122, 0.072, 0x9a3512);
  h(0, 0.032, -0.238, 0.37, 0.04, 0.01, 0xff9c24);
  h(0, -0.124, -0.176, 0.31, 0.14, 0.093, armor);
  for (let k of [-1, 1]) {
    h(0.222 * k, -0.025, 0, 0.068, 0.21, 0.16, steel);
    h(0.24 * k, 0.137, 0, 0.04, 0.068, 0.29, black);
    b(k * 0.36, 1.23, -0.09, 0.2, 0.35, 0.23, cloth).rotation.x = 0.36;
    b(k * 0.36, 1.32, -0.07, 0.226, 0.19, 0.255, armor).rotation.x = 0.36;
    b(k * 0.36, 1.23, -0.105, 0.23, 0.063, 0.266, trim).rotation.x = 0.36;
  }
  let weapon = gun(0);
  g.add(weapon);
  weapon.position.set(0.19, 1.32, -0.38);
  weapon.rotation.y = 0.42;
  weapon.rotation.x = -0.22;
  function arm(a, bp) {
    let v = new V(...a),
      u = new V(...bp),
      m = b(
        ...v.clone().lerp(u, 0.5).toArray(),
        0.168,
        0.17,
        v.distanceTo(u),
        cloth,
      );
    m.lookAt(u);
    b(...bp, 0.17, 0.18, 0.17, black);
  }
  arm([0.36, 1.08, -0.15], [0.19, 1.24, -0.38]);
  arm([-0.36, 1.08, -0.15], [-0.005, 1.15, -0.75]);
  bake(g);
  return g;
}
let hero = soldier(false);
cam.add(hero);
hero.rotation.y = 1.83;
const hands = [0, 1, 2].map((i) => {
  let g = gun(i);
  cam.add(g);
  box(g, 0, -0.131, 0.02, 0.12, 0.15, 0.17, black);
  box(g, 0.035, -0.19, 0.21, 0.15, 0.16, 0.35, steel);
  if (!i) box(g, 0, -0.055, -0.39, 0.127, 0.14, 0.15, black);
  return g;
});
let state = "menu",
  level = 1,
  slot = 0,
  bots = [],
  me,
  keys = {},
  firing = false,
  aim = false,
  cd = 0,
  reload = 0,
  ammo,
  kick = 0,
  hit = 0,
  hurt = 0,
  sound = true,
  audio;
const menu = $("main"),
  hud = $("#hud"),
  dialog = $("dialog"),
  stats = document.querySelectorAll("strong"),
  names = ["AR-07 步枪", "P12 手枪", "战术刀"],
  caps = [30, 12, Infinity];
stats.forEach((s, i) => {
  let v = +s.textContent,
    l = s.previousElementSibling,
    u = s.nextElementSibling;
  function count(d) {
    v += d;
    s.textContent = v;
    l.disabled = v === (i ? 0 : 1);
    u.disabled = v === (i ? 6 : 12);
  }
  l.onclick = () => count(-1);
  u.onclick = () => count(1);
  count(0);
});
document.querySelectorAll("#levels button").forEach(
  (b, i) =>
    (b.onclick = () => {
      $(".active").className = "";
      b.className = "active";
      level = i;
    }),
);
$("#sound").onclick = (e) => {
  sound = !sound;
  e.target.textContent = "声音　" + (sound ? "开" : "关");
};
function noise(freq, t = 0.12) {
  if (!sound || !audio) return;
  let o = audio.createOscillator(),
    g = audio.createGain();
  o.type = "sawtooth";
  o.frequency.value = freq;
  o.frequency.exponentialRampToValueAtTime(36, audio.currentTime + t);
  g.gain.value = 0.07;
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + t);
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + t);
}
function show(title, body, button) {
  $("h3").textContent = title;
  $("p").textContent = body;
  $("#resume").textContent = button;
  $("#back").hidden = state === "menu";
  dialog.showModal();
}
$("#help").onclick = () =>
  show(
    "操作说明",
    "单人清除全部敌人，多人先取得 10 次击败。\nW A S D　移动　 Shift　疾跑\n鼠标移动　瞄准　 左键　攻击\n右键　精确瞄准　 R　换弹\n1 / 2 / 3　步枪 / 手枪 / 战术刀\n滚轮　切换武器　 Esc　暂停\n蓝色标记为队友，橙红色为敌人。",
    "知道了",
  );
function disposeModel(b) {
  scene.remove(b.model);
  b.model.children[0].geometry.dispose();
  b.model.children[0].material.dispose();
}
function clear() {
  bots.forEach(disposeModel);
  bots = [];
}
let ws,
  multi = false,
  joined = false,
  life = 0,
  lastSend = 0,
  connected = false,
  lastFrame = 0;
const statusText = $("#status"),
  online = $("#online"),
  room = $("#room");
function mode(on) {
  multi = on;
  $("#soloOptions").hidden = on;
  $("#network").hidden = !on;
  $("#solo").setAttribute("aria-pressed", !on);
  $("#multi").setAttribute("aria-pressed", on);
  $("section small").textContent = on
    ? "///　多人联机　 /　 自由对战"
    : "///　战术射击　 /　 小队歼灭";
  $("#start").innerHTML = (on ? "加入战场" : "开始行动") + " <span>⟩⟩</span>";
  $("#start").disabled = on && !connected;
  statusText.textContent = connected ? "" : "联机服务未连接，仍可单人游戏";
}
$("#multi").onclick = () => mode(true);
$("#solo").onclick = () => mode(false);
room.oninput = () =>
  (room.value = room.value.toUpperCase().replace(/[^A-Z0-9]/g, ""));
function send(data) {
  if (ws?.readyState === 1) ws.send(JSON.stringify(data));
}
function sync(op) {
  if (!life || !me.hp) return;
  lastSend = performance.now();
  send({
    op,
    life,
    x: me.p.x,
    z: me.p.z,
    yaw: cam.rotation.y,
    pitch: cam.rotation.x,
    slot,
  });
}
function exitMatch(message) {
  dialog.close();
  lobby();
  document.exitPointerLock();
  if (message) show("联机对战", message, "知道了");
}
function receive(f) {
  lastFrame = Date.now();
  if (!connected) {
    connected = true;
    mode(multi);
  }
  online.textContent = "在线 " + f.Online + " 人";
  online.className = "live";
  if (!joined) return;
  if (f.Error || f.Winner) {
    exitMatch(
      f.Error ||
        (f.Winner === f.ID
          ? "你率先完成 10 次击败，获得胜利！"
          : "玩家 " + f.Winner + " 获胜，本局结束。"),
    );
    return;
  }
  if (!f.Room) return;
  const self = f.Players.find((p) => p.ID === f.ID);
  if (self.Life !== life) {
    life = self.Life;
    me.p.set(self.X, 1.6, self.Z);
    cam.rotation.set(0, self.Yaw, 0);
    ammo = caps.slice();
    reload = cd = kick = 0;
    me.hits = self.Hits;
  }
  if (Math.hypot(self.X - me.p.x, self.Z - me.p.z) > 2)
    me.p.set(self.X, 1.6, self.Z);
  if (self.HP < me.hp) hurt = 0.45;
  if (self.Hits > me.hits) hit = 0.16;
  me.hits = self.Hits;
  me.hp = self.HP;
  for (let b of bots)
    if (!f.Players.some((p) => p.ID === b.id)) disposeModel(b);
  bots = bots.filter((b) => f.Players.some((p) => p.ID === b.id));
  for (let p of f.Players) {
    if (p === self) continue;
    let b = bots.find((b) => b.id === p.ID);
    if (!b) {
      b = { id: p.ID, model: soldier(false), p: new V(), shots: p.Shots };
      bots.push(b);
      scene.add(b.model);
    }
    b.p.set(p.X, 1.6, p.Z);
    b.hp = p.HP;
    b.model.visible = !!p.HP;
    b.model.rotation.y = p.Yaw;
    if (b.life !== p.Life) b.model.position.set(p.X, 0, p.Z);
    b.life = p.Life;
    if (b.shots !== p.Shots) {
      let dir = new V(0, 0, -1).applyEuler(
        new T.Euler(p.Pitch, p.Yaw, 0, "YXZ"),
      );
      trace(
        b.p.clone().setY(1.3),
        b.p.clone().addScaledVector(dir, limit(b.p, dir)),
      );
      noise(90, 0.07);
      b.shots = p.Shots;
    }
  }
  $("#score").textContent =
    f.Room +
    "　" +
    (!self.HP
      ? "阵亡 · 即将重生"
      : bots.length
        ? "共 " +
          f.Players.length +
          " 人　击败 " +
          self.Score +
          "/10　领先 " +
          Math.max(...f.Players.map((p) => p.Score))
        : "等待其他玩家加入");
}
function connect() {
  ws = new WebSocket(
    (location.protocol === "https:" ? "wss://" : "ws://") +
      location.host +
      "/ws",
  );
  ws.onmessage = (e) => receive(JSON.parse(e.data));
  ws.onclose = () => {
    connected = false;
    online.className = "";
    online.textContent = "联机离线";
    mode(multi);
    if (joined) exitMatch("与服务器的连接已断开，请重新加入。");
    setTimeout(connect, 3000);
  };
}
connect();
setInterval(() => {
  if (connected && Date.now() - lastFrame > 12000) ws.close();
}, 3000);

function lobby() {
  if (joined) send({ op: "leave" });
  joined = false;
  life = 0;

  clear();
  state = "menu";
  menu.hidden = false;
  hero.visible = true;
  hud.hidden = true;
  hands.forEach((g) => (g.visible = false));
  cam.position.set(0, 2.5, 16);
  cam.rotation.set(0.065, 0, 0);
  cam.fov = 45;
  cam.updateProjectionMatrix();
}
lobby();
function play() {
  state = "play";
  keys = {};
  aim = firing = false;
  audio ??= new AudioContext();
  audio.resume();
  r.domElement.requestPointerLock()?.catch(() => {});
}
function start() {
  clear();
  hero.visible = hud.hidden = false;
  menu.hidden = true;
  me = { p: new V(0, 1.6, 17), hp: 100, team: true };
  cam.rotation.set(0, 0, 0);
  slot = cd = reload = kick = hit = hurt = 0;
  ammo = caps.slice();
  if (multi) {
    if (!connected) return lobby();
    joined = true;
    life = 0;
    send({ op: "join", room: room.value });
    $("#score").textContent = "正在加入…";
    play();
    return;
  }
  stats.forEach((s, i) => {
    for (let j = 0; j < +s.textContent; j++) {
      let team = !!i,
        model = soldier(team);
      scene.add(model);
      let p = new V(
        (2 + (j % 6) * 2.6) * (j % 2 ? 1 : -1),
        1.6,
        team ? 17 : -18 + Math.floor(j / 6) * 2,
      );
      model.position.set(p.x, 0, p.z);
      bots.push({ p, hp: 100, team, model, delay: 1, path: [], plan: 0 });
    }
  });
  play();
}
$("#start").onclick = start;
$("#resume").onclick = () => {
  dialog.close();
  if (state === "pause") play();
  else if (state === "end") start();
};
$("#back").onclick = () => {
  dialog.close();
  lobby();
};
dialog.oncancel = (e) => {
  if (state !== "menu") e.preventDefault();
};
function pause() {
  if (state !== "play") return;
  state = "pause";
  document.exitPointerLock();
  if (joined)
    return show("联机对战", "对局仍在继续，返回菜单将退出房间。", "继续行动");
  show("行动暂停", "点击继续，返回战场。", "继续行动");
}
document.onpointerlockchange = () => {
  if (!document.pointerLockElement) pause();
};
onblur = pause;
function switchTo(i) {
  slot = i;
  reload = 0;
  cd = 0.18;
  kick = 0.06;
  noise(440, 0.05);
}
function refill() {
  if (slot < 2 && !reload && ammo[slot] < caps[slot]) {
    reload = slot ? 1 : 1.55;
    noise(360);
  }
}
onkeydown = (e) => {
  if (state !== "play") return;
  keys[e.code] = true;
  if (e.repeat) return;
  if (e.key === "Escape") pause();
  if ("123".includes(e.key) && +e.key) switchTo(+e.key - 1);
  if (e.code === "KeyR") refill();
};
onkeyup = (e) => (keys[e.code] = false);
onwheel = (e) => {
  if (state === "play") switchTo((slot + (e.deltaY > 0 ? 1 : 2)) % 3);
};
oncontextmenu = (e) => e.preventDefault();
onmousedown = (e) => {
  if (state === "play") {
    if (!e.button) firing = true;
    if (e.button === 2) aim = true;
  }
};
onmouseup = (e) => {
  if (!e.button) firing = false;
  if (e.button === 2) aim = false;
};
onmousemove = (e) => {
  if (state === "play") {
    let s = aim ? 0.0013 : 0.0024;
    cam.rotation.y -= e.movementX * s;
    cam.rotation.x = T.MathUtils.clamp(
      cam.rotation.x - e.movementY * s,
      -1.48,
      1.48,
    );
  }
};
const ray = new T.Ray(),
  tmp = new V();
function limit(p, d) {
  ray.set(p, d);
  let dist = 100;
  for (let b of blocks)
    if (ray.intersectBox(b, tmp)) dist = Math.min(dist, p.distanceTo(tmp));
  return dist;
}
function free(x, z) {
  return !blocks.some(
    (b) =>
      x > b.min.x - 0.39 &&
      x < b.max.x + 0.39 &&
      z > b.min.z - 0.39 &&
      z < b.max.z + 0.39,
  );
}
function move(p, d) {
  if (free(p.x + d.x, p.z)) p.x += d.x;
  if (free(p.x, p.z + d.z)) p.z += d.z;
}
const grid = new Map();
for (let x = -19; x <= 19; x++)
  for (let z = -19; z <= 19; z++)
    if (free(x, z)) grid.set(x * 100 + z, new V(x, 1.6, z));
function path(a, b) {
  let key = (v) => Math.round(v.x) * 100 + Math.round(v.z),
    q = [key(a)],
    prev = new Map([[q[0], null]]),
    best = q[0],
    min = Infinity;
  for (let k = 0; k < q.length; k++) {
    let n = q[k],
      d = grid.get(n)?.distanceToSquared(b) ?? Infinity;
    if (d < min) {
      best = n;
      min = d;
      if (d < 1) break;
    }
    for (let j of [n + 1, n - 1, n + 100, n - 100])
      if (grid.has(j) && !prev.has(j)) {
        prev.set(j, n);
        q.push(j);
      }
  }
  let out = [];
  while (prev.get(best) != null) {
    out.push(grid.get(best));
    best = prev.get(best);
  }
  return out;
}
function damage(b, n) {
  b.hp = Math.max(0, b.hp - n);
  if (b === me) hurt = 0.45;
  else if (!b.hp) b.model.visible = false;
}
function shoot() {
  if (!ammo[slot]) return refill();
  ammo[slot]--;
  cd = [0.11, 0.255, 0.48][slot];
  kick = 0.1;
  noise([145, 240, 600][slot]);
  if (joined) return sync("fire");
  let dir = cam.getWorldDirection(new V()),
    dist = Math.min(limit(me.p, dir), slot === 2 ? 2.45 : 100),
    victim,
    head;
  for (let b of bots)
    if (!b.team && b.hp) {
      let box = new T.Box3(
        b.p.clone().add(new V(-0.41, -1.6, -0.41)),
        b.p.clone().add(new V(0.41, 0.3, 0.41)),
      );
      if (ray.intersectBox(box, tmp) && tmp.distanceTo(me.p) < dist) {
        dist = tmp.distanceTo(me.p);
        victim = b;
        head = tmp.y > 1.48;
      }
    }
  if (victim) {
    damage(victim, [35, 48, 110][slot] * (head ? 2 : 1));
    hit = 0.16;
  }
}
const traces = [];
function trace(a, b) {
  let line = new T.Line(
    new T.BufferGeometry().setFromPoints([a, b]),
    new T.LineBasicMaterial({ color: 0xffdd79 }),
  );
  scene.add(line);
  traces.push({ line, t: 0.065 });
}
function think(b, dt, all) {
  let closest,
    seen,
    min = Infinity,
    near = Infinity;
  for (let t of all)
    if (t.hp && b.team !== t.team) {
      let v = t.p.clone().sub(b.p),
        d = v.length();
      if (d < near) {
        closest = t;
        near = d;
      }
      if (d < min && limit(b.p, v.normalize()) > d) {
        seen = t;
        min = d;
      }
    }
  if (!closest) return;
  b.delay -= dt;
  b.plan -= dt;
  let goal = (seen || closest).p;
  if (seen) {
    b.path = [];
    b.plan = 0;
    if (b.delay <= 0) {
      b.delay =
        (b.team ? 0.57 : [0.92, 0.64, 0.43][level]) + Math.random() * 0.25;
      let success =
        Math.random() <
        (b.team ? 0.48 : [0.27, 0.44, 0.65][level]) * Math.min(1, 18 / min);
      if (success) damage(seen, b.team ? 20 : [8, 12, 17][level]);
      trace(
        b.p.clone().setY(1.3),
        goal.clone().add(new V(success ? 0 : 1.1, -0.27, 0)),
      );
      noise(90, 0.07);
    }
    if (min > 11)
      move(
        b.p,
        goal
          .clone()
          .sub(b.p)
          .setLength(dt * 2),
      );
  } else {
    b.delay = Math.max(0.38, b.delay);
    if (b.plan <= 0) {
      b.path = path(b.p, goal);
      b.plan = 0.8 + Math.random() * 0.6;
    }
    let next = b.path.at(-1);
    if (next) {
      if (next.distanceTo(b.p) < 0.14) b.path.pop();
      else
        move(
          b.p,
          next
            .clone()
            .sub(b.p)
            .setLength(dt * 3),
        );
    }
  }
  b.model.position.set(b.p.x, 0, b.p.z);
  b.model.rotation.y = Math.atan2(b.p.x - goal.x, b.p.z - goal.z);
}
function tick(dt, t) {
  let d = new V(
    +!!keys.KeyD - !!keys.KeyA,
    0,
    +!!keys.KeyS - !!keys.KeyW,
  ).applyAxisAngle(new V(0, 1, 0), cam.rotation.y);
  if (!joined || (life && me.hp))
    move(
      me.p,
      d.normalize().multiplyScalar(dt * (aim ? 3 : keys.ShiftLeft ? 8 : 5)),
    );
  cam.position.copy(me.p);
  cd -= dt;
  hit -= dt;
  hurt -= dt;
  kick = Math.max(0, kick - dt);
  if (reload) {
    reload = Math.max(0, reload - dt);
    if (!reload) ammo[slot] = caps[slot];
  }
  if (firing && (!joined || (life && me.hp)) && cd <= 0 && !reload) shoot();
  let all = [me, ...bots];
  if (joined) {
    if (performance.now() - lastSend >= 45) sync("move");
    for (let b of bots)
      b.model.position.lerp(new V(b.p.x, 0, b.p.z), 1 - Math.exp(-dt * 21));
  } else for (let b of bots) if (b.hp) think(b, dt, all);
  let ads = aim && slot !== 2 && !reload;
  cam.fov = ads ? 46 : 74;
  cam.updateProjectionMatrix();
  hands.forEach((g, i) => (g.visible = i === slot));
  let g = hands[slot],
    swing = slot === 2 ? Math.sin((Math.max(cd, 0) * Math.PI) / 0.48) : 0;
  g.position.set(
    (ads ? 0 : 0.22) - swing * 0.3,
    (ads ? (slot ? -0.1 : -0.155) : -0.196) +
      (d.length() && !ads ? 0.009 * Math.sin(t * 12) : 0) -
      (reload ? 0.18 : 0),
    -0.43 + kick * 0.55 - swing * 0.24,
  );
  g.rotation.set(
    kick * 0.6 - (reload ? 0.7 : 0),
    swing,
    slot === 2 ? -0.45 : 0,
  );
  let enemies = bots.filter((b) => !b.team && b.hp).length;
  $("#hp").textContent = "✚  " + me.hp;
  $("#ammo").textContent =
    slot +
    1 +
    "　" +
    names[slot] +
    "　" +
    (reload ? "换弹中" : slot === 2 ? "∞" : ammo[slot] + " / " + caps[slot]);
  if (!joined)
    $("#score").textContent =
      "我方 " +
      all.filter((b) => b.team && b.hp).length +
      "　 /　敌方 " +
      enemies;
  $("#cross").textContent = hit > 0 ? "×" : "+";
  $("#cross").style.color = hit > 0 ? "orange" : "white";
  hud.style.boxShadow =
    hurt > 0 ? "inset 0 0 100px rgba(255,30,0," + hurt * 2 + ")" : "none";
  if (!joined && (!me.hp || !enemies)) {
    state = "end";
    document.exitPointerLock();
    show(
      me.hp ? "行动成功" : "行动失败",
      me.hp ? "敌方已全部清除。" : "你已阵亡，敌方剩余 " + enemies + " 人。",
      "再来一局",
    );
  }
}
let last = 0;
r.setAnimationLoop((ms) => {
  let dt = Math.min(0.06, (ms - last) / 1000);
  last = ms;
  if (state === "menu")
    hero.position.set(
      cam.aspect * 0.48,
      -1.46 + Math.sin(ms * 0.002) * 0.006,
      -2.42,
    );
  if (state === "play") tick(dt, ms / 1000);
  for (let i = traces.length - 1; i >= 0; i--)
    if ((traces[i].t -= dt) < 0) {
      let { line } = traces.splice(i, 1)[0];
      scene.remove(line);
      line.geometry.dispose();
      line.material.dispose();
    }
  r.render(scene, cam);
});
