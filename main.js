import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  prefs,
  setup,
  popup,
  closePanel,
  modes,
  titles,
  escapeHtml,
  api,
} from "./interface.js";
import guns from "./weapons.json";
import maps from "./maps.json";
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
  r.setPixelRatio(Math.min(devicePixelRatio, [0.75, 1, 1.5][prefs.quality]));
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
let blocks = maps[0].map((b) => new T.Box3(new V(...b.Min), new V(...b.Max)));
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
  m.userData.label = true;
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
const shapes = new Map();
function bevel(g, ...args) {
  let [x, y, z, w, h, d, c] = args,
    key = [w, h, d].join();
  if (!shapes.has(key))
    shapes.set(
      key,
      new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.23),
    );
  return box(g, x, y, z, 1, 1, 1, c, shapes.get(key));
}
function soldier(team) {
  let g = new T.Group(),
    cloth = 0x46515a,
    armor = 0x293542,
    trim = team ? 0x30cfef : 0xff5025;
  let b = (...args) => bevel(g, ...args);
  const legs = [];
  for (let k of [-1, 1]) {
    let leg = new T.Group();
    leg.position.set(k * 0.155, 0.84, 0);
    legs.push(leg);
    bevel(leg, 0, -0.39, 0, 0.25, 0.82, 0.28, cloth).rotation.z = k * 0.09;
    bevel(leg, k * 0.015, -0.4, -0.15, 0.21, 0.22, 0.09, armor);
    bevel(leg, k * 0.035, -0.73, -0.04, 0.27, 0.22, 0.4, black);
    bake(leg);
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
  let h = (...args) => bevel(head, ...args);
  h(0, -0.025, 0, 0.38, 0.41, 0.37, black);
  h(0, 0.135, 0, 0.46, 0.19, 0.46, armor);
  h(0, 0.218, 0, 0.393, 0.12, 0.398, steel);
  for (let k of [-1, 1]) {
    h(0.197 * k, 0.16, -0.04, 0.052, 0.056, 0.31, black);
    h(0.187 * k, 0.02, 0.012, 0.08, 0.23, 0.136, armor);
    for (let i = 0; i < 4; i++)
      h(k * 0.12, -0.07 - 0.02 * i, -0.224, 0.05, 0.009, 0.01, black);
    b(k * 0.205, 1.315, -0.237, 0.067, 0.264, 0.072, black);
    for (let j = 0; j < 4; j++)
      b(k * 0.185, 1.04 + j * 0.06, 0.343, 0.227, 0.022, 0.048, steel);
  }
  h(0, 0.143, -0.246, 0.115, 0.124, 0.05, black);
  h(0, 0.143, -0.275, 0.078, 0.086, 0.025, steel);
  h(-0.237, 0.08, 0.06, 0.018, 0.46, 0.018, black);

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
  g.add(...legs);
  g.userData = { legs, previous: new V(), stride: 0, alive: true };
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
  if (!prefs.volume) return;
  g.gain.value = 0.09 * prefs.volume;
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
    "人机歼灭或多人对战，规则见模式选择。\nW A S D　移动　 Shift　疾跑\n鼠标移动　瞄准　 左键　攻击\n右键　精确瞄准　 R　换弹\n1 / 2 / 3　步枪 / 手枪 / 战术刀\n滚轮　切换武器　 Esc　暂停\n空格跳跃　C 蹲伏 / 疾跑时滑铲\nG 投掷　E 互动　B 购买\nTab 战绩　Enter 聊天　蓝色为队友。",
    "知道了",
  );
function disposeModel(b) {
  scene.remove(b.model);
  b.model.traverse((o) => {
    if (o.isMesh) {
      o.geometry.dispose();
      o.material.dispose();
    }
  });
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
let info = null,
  local = null,
  rooms = [],
  activeMap = 0,
  load = [0, 12, 13],
  range = false,
  used = false,
  jump = 0,
  vertical = 0,
  slide = 0,
  streak = 0,
  session = null,
  rt = 0,
  ping = 0,
  pingAt = 0,
  returnKick = 0;
const touch = navigator.maxTouchPoints > 0;
const worlds = [world],
  symbols = group(scene);
function elevation(x, z) {
  if (activeMap !== 2) return 0;
  for (let k of [-1, 1]) {
    if (k * x >= 5 && k * x <= 7 && k * z >= -5 && k * z <= 2)
      return Math.floor((k * z + 5) * 2) * 0.16;
    if (k * x >= 4.5 && k * x <= 11.5 && k * z > 2 && k * z < 7.5) return 2.24;
  }
  return 0;
}
const crates = [1, -1].map((k) => {
  let g = group(scene, k * 3, 0, k * 14);
  box(g, 0, 0.91, 0, 1.2, 1.82, 1.2, 0xa46c42);
  for (let a of [-1, 1]) {
    box(g, a * 0.48, 0.91, 0, 0.095, 1.86, 1.21, steel);
    box(g, 0, 0.91, a * 0.61, 1.12, 0.08, 0.04, 0xecc790).rotation.z = a * 0.61;
  }
  bake(g);
  return {
    g,
    hp: 100,
    bounds: new T.Box3(
      new V(k * 3 - 0.6, 0, k * 14 - 0.6),
      new V(k * 3 + 0.6, 1.82, k * 14 + 0.6),
    ),
  };
});
function crateHealth(values) {
  crates.forEach((c, i) => {
    if (c.hp && !values[i])
      for (let n = 0; n < 10; n++)
        fragment(
          c.g.position.clone().setY(0.8),
          new V(
            Math.random() * 4 - 2,
            Math.random() * 5,
            Math.random() * 4 - 2,
          ),
          0.8,
          0xb47e51,
          cube,
          0.14,
        );
    c.hp = values[i];
    c.g.visible = !!c.hp;
  });
}

function mapTo(index) {
  if (index === activeMap) return;
  worlds[activeMap].visible = false;
  activeMap = index;
  blocks = maps[index].map((b) => new T.Box3(new V(...b.Min), new V(...b.Max)));
  grid.clear();
  buildGrid();
  if (!worlds[index]) {
    let g = (worlds[index] = group(scene));
    const palette = [
      [],
      [0x657783, 0x236587, 0xc75231],
      [0xcfa57f, 0xc79063, 0x93765c],
      [0xe4eff6, 0x788ea7, 0x9cbed1],
      [0x333e49, 0x63707b, 0x405162],
      [0x596374, 0x8793a4, 0x384a5b],
    ][index];
    box(g, 0, -0.1, 0, 41, 0.2, 41, palette[0]);
    for (let i = -19; i <= 19; i += 3)
      box(g, i, 0.005, 0, 0.025, 0.01, 40, palette[1]);
    blocks.forEach((b, i) => {
      const c = b.getCenter(new V()),
        s = b.getSize(new V());
      box(g, ...c, ...s, palette[1 + (i % 2)]);
      box(
        g,
        c.x,
        s.y,
        c.z,
        s.x + 0.02,
        0.1,
        s.z + 0.02,
        index === 3 ? 0xffffff : steel,
      );
      if (i >= 4) {
        for (let k of [-1, 1]) {
          box(
            g,
            c.x,
            s.y * 0.68,
            c.z + (k * s.z) / 2,
            s.x,
            0.12,
            0.025,
            index === 4 ? 0xffb32d : wall,
          );
          box(g, c.x + (k * s.x) / 2, s.y * 0.68, c.z, 0.025, 0.12, s.z, wall);
        }
        if (index === 1)
          for (let x = b.min.x + 0.1; x < b.max.x; x += 0.42)
            box(g, x, c.y, c.z, 0.07, s.y, s.z + 0.06, steel);
      }
    });
    for (let j = 0; j < 38; j++) {
      let x = Math.sin(j * 1.7) * 32,
        z = Math.cos(j * 1.7) * 32,
        h = 3 + ((j * 13) % 12);
      if (index === 3)
        box(g, x, h / 2, z, 10, h, 10, 0xe2f4ff, new T.ConeGeometry(0.8, 1, 6));
      else {
        box(g, x, h / 2, z, 5, h, 6, palette[1]);
        for (let y = 3; y < h; y += 2)
          box(g, x, y, z, 5.05, 0.48, 6.05, index === 5 ? 0xecd998 : steel);
      }
    }
    if (index === 2)
      for (let k of [1, -1]) {
        for (let i = 1; i <= 14; i++)
          box(
            g,
            6 * k,
            0.08 * i,
            (-5 + 0.5 * i - 0.25) * k,
            2,
            0.16 * i,
            0.5,
            steel,
          );
        box(g, 8 * k, 2.11, 4.75 * k, 7, 0.26, 5.5, 0x945b3b);
        for (let x of [5, 8, 11])
          box(g, x * k, 3.33, 7 * k, 0.2, 2.25, 0.2, steel);
        box(g, 8 * k, 4.47, 5 * k, 9, 0.16, 6, 0x7d4531);
      }
    if (index === 4) {
      box(g, 0, 6, 0, 42, 0.2, 42, steel);
      for (let i = -16; i <= 16; i += 8)
        box(g, i, 5.8, 0, 0.35, 0.1, 40, 0xffda95);
    }
    if (index === 1)
      for (let k of [-1, 1]) {
        box(g, 18 * k, 7, 21 * k, 1, 14, 1, orange);
        box(g, 12 * k, 14, 21 * k, 16, 1, 1, orange);
      }
    bake(g);
  }
  worlds[index].visible = true;
  scene.fog.color.set(
    [0xffcd9c, 0xadcddc, 0xffdbb8, 0xd8efff, 0x29313a, 0xa6b7d6][index],
  );
  sky.visible = !index;
  scene.background.copy(scene.fog.color);
}
function equip(ids) {
  load = ids.slice();
  ids.forEach((n, i) => {
    names[i] = guns[n][0];
    caps[i] = guns[n][1] || Infinity;
    let g = hands[i];
    g.scale.z = [
      1, 0.93, 1.09, 0.76, 0.68, 0.81, 1.34, 1.25, 1.15, 1.09, 1.25, 0.92, 1, 1,
      1.12,
    ][n];
    g.children[0].material.color.set(prefs.skin ? 0xffb842 : 0xffffff);
    for (let o of [...g.children]) if (o.userData.part) g.remove(o);
    function part(...args) {
      box(g, ...args).userData.part = true;
    }
    if (n === 14) part(0, 0, -0.39, 0.045, 0.25, 0.14, steel);
    if (n === 6 || n === 7 || (prefs.mod === 2 && !i))
      part(0, 0.19, -0.19, 0.12, 0.1, 0.34, black);
    if (n === 4 || n === 9) part(0, -0.05, -0.18, 0.18, 0.18, 0.18, steel);
    if (prefs.mod === 1 && !i) part(0, -0.14, -0.4, 0.07, 0.2, 0.06, black);
  });
  ammo = caps.slice();
}
function waiting(f) {
  let a = f.Info;
  if (state !== "waiting") {
    state = "waiting";
    document.exitPointerLock();
    hud.hidden = true;
    popup(
      "准备室 · " + f.Room,
      '<div id="roster"></div><button id="ready">准备 / 取消</button><button id="swap">换队</button><button id="launch">开始比赛</button><button id="invite">复制邀请</button><button id="depart">离开</button><pre id="log"></pre><input id="msg" maxlength="50" placeholder="房间消息"><button id="send">发送</button>',
    );
    $("#ready").onclick = () => send({ op: "ready" });
    $("#swap").onclick = () => send({ op: "team" });
    $("#launch").onclick = () => send({ op: "start" });
    $("#depart").onclick = () => exitMatch();
    $("#invite").onclick = async () => {
      let link = location.origin + "/?room=" + f.Room;
      try {
        await navigator.clipboard.writeText(link);
        $("output").textContent = "邀请链接已复制";
      } catch {
        $("output").textContent = link;
      }
    };
    $("#send").onclick = () => {
      send({ op: "chat", text: $("#msg").value });
      $("#msg").value = "";
    };
  }
  $("#log").textContent = a.Chat.join("\n");
  $("#launch").hidden = f.ID !== a.Host;
  $("#ready").hidden = f.ID === a.Host;
  $("#swap").hidden = !["team", "bomb"].includes(a.Mode);
  let html =
    modes[a.Mode] +
    "　" +
    titles[a.Map] +
    "　" +
    a.Count +
    "/" +
    a.Limit +
    f.Players.slice()
      .sort((a, b) => a.ID - b.ID)
      .map(
        (p) =>
          '<div class="line">' +
          escapeHtml(p.Name) +
          "　" +
          ["", "蓝", "红"][p.Team] +
          "　" +
          (p.ID === a.Host ? "房主" : p.Ready ? "就绪" : "等待") +
          (a.Host === f.ID && !p.Bot && p.ID !== f.ID
            ? '<button data-kick="' + p.ID + '">移出</button>'
            : "") +
          "</div>",
      )
      .join("");
  if ($("#roster").innerHTML !== html) $("#roster").innerHTML = html;
  $("#roster").onclick = (e) => {
    if (e.target.dataset.kick)
      send({ op: "kick", target: +e.target.dataset.kick });
  };
}
function chat() {
  if (!joined || state !== "play") return;
  pause();
  dialog.close();
  popup(
    "战场通讯",
    "<pre>" +
      escapeHtml(info?.Chat.join("\n") || "") +
      '</pre><input id="msg" maxlength="50"><button id="send">发送并返回</button>',
  );
  $("#msg").focus();
  $("#send").onclick = () => {
    send({ op: "chat", text: $("#msg").value });
    closePanel();
    play();
  };
  $("#msg").onkeydown = (e) => {
    if (e.key === "Enter") $("#send").click();
  };
}
function interact() {
  if (
    info?.Mode === "bomb" &&
    local?.Cash >= 800 &&
    load[0] === 11 &&
    Math.hypot(me.p.x, me.p.z) > 3
  )
    send({ op: "buy", target: prefs.load[0] });
  else send({ op: "use" });
}
let effectKey = "",
  localEffect = [];
function effects(list) {
  const key = JSON.stringify([list, info?.Loot, info?.Mode]);
  if (effectKey === key) return;
  effectKey = key;
  symbols.clear();
  if (info?.Mode === "bomb") box(symbols, 0, 0.025, 0, 4, 0.05, 4, orange);
  if (info?.Mode === "survival")
    for (let [x, z] of info.Loot)
      box(symbols, x, 0.4, z, 0.8, 0.8, 0.8, 0x48e899);
  for (let fx of list) {
    if (fx.Kind === "smoke")
      for (let k = 0; k < 9; k++)
        box(
          symbols,
          fx.X + Math.sin(k) * 1.3,
          1 + Math.cos(k * 3) * 0.6,
          fx.Z + Math.cos(k) * 1.3,
          1.6,
          1.9,
          1.6,
          0x899195,
          smokeShape,
        );
    if (fx.Kind === "frag")
      box(symbols, fx.X, 0.5, fx.Z, 1.1, 1.2, 1.1, orange, smokeShape);
    if (fx.Kind === "flash" && Math.hypot(fx.X - me.p.x, fx.Z - me.p.z) < 9)
      $("#flash").animate(
        [{ background: "white" }, { background: "transparent" }],
        1800,
      );
  }
}
const smokeShape = new T.IcosahedronGeometry(1, 1);
function toss() {
  if (used || !me.hp || ["knife", "sniper"].includes(info?.Mode)) return;
  used = true;
  noise(120, 0.3);
  if (joined) return sync("throw");
  let d = cam.getWorldDirection(new V()).setY(0).normalize(),
    p = me.p.clone().addScaledVector(d, Math.min(limit(me.p, d) - 0.1, 12));
  let kind = ["frag", "smoke", "flash"][prefs.utility];
  localEffect = [
    {
      Kind: kind,
      X: p.x,
      Z: p.z,
      Until: Date.now() + (kind === "smoke" ? 7500 : 1000),
    },
  ];
  for (let b of bots)
    if (b.hp && !b.team && b.p.distanceTo(p) < 6) {
      if (kind === "frag") damage(b, 125);
      if (kind === "flash") b.delay += 4;
    }
}
function radar() {
  let ctx = $("#radar").getContext("2d");
  ctx.fillStyle = "#0b1b27";
  ctx.fillRect(0, 0, 160, 160);
  ctx.fillStyle = "#526375";
  for (let b of blocks)
    ctx.fillRect(
      80 + b.min.x * 3.7,
      80 + b.min.z * 3.7,
      (b.max.x - b.min.x) * 3.7,
      (b.max.z - b.min.z) * 3.7,
    );
  if (info?.Mode === "survival") {
    ctx.strokeStyle = "white";
    ctx.beginPath();
    ctx.arc(80, 80, info.Radius * 3.7, 0, 7);
    ctx.stroke();
    ctx.fillStyle = "#58fb94";
    for (let [x, z] of info.Loot)
      ctx.fillRect(78 + x * 3.7, 78 + z * 3.7, 4, 4);
  }
  for (let b of bots)
    if (b.hp && (b.team || !joined || b.reveal > performance.now())) {
      ctx.fillStyle = b.team ? "cyan" : "#ff623d";
      ctx.fillRect(77 + b.p.x * 3.7, 77 + b.p.z * 3.7, 6, 6);
    }
  ctx.save();
  ctx.translate(80 + me.p.x * 3.7, 80 + me.p.z * 3.7);
  ctx.rotate(-cam.rotation.y);
  ctx.fillStyle = "white";
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5, 5);
  ctx.lineTo(-5, 5);
  ctx.fill();
  ctx.restore();
}
function jumpNow() {
  if (jump <= 0) vertical = 5;
}
function duck() {
  if (keys.ShiftLeft) slide = 0.45;
  keys.KeyC = !keys.KeyC;
}
function touchControls() {
  let pad = $("#pad"),
    look = null,
    x,
    y;
  pad.onpointerdown = (e) => {
    pad.setPointerCapture(e.pointerId);
  };
  pad.onpointermove = (e) => {
    if (!pad.hasPointerCapture(e.pointerId)) return;
    let a = pad.getBoundingClientRect(),
      dx = e.clientX - a.left - 55,
      dy = e.clientY - a.top - 55;
    Object.assign(keys, {
      KeyA: dx < -14,
      KeyD: dx > 14,
      KeyW: dy < -14,
      KeyS: dy > 14,
      ShiftLeft: Math.hypot(dx, dy) > 40,
    });
  };
  pad.onlostpointercapture = () => {
    keys = {};
  };
  let el = r.domElement;
  el.style.touchAction = "none";
  el.onpointerdown = (e) => {
    if (state !== "play" || e.pointerType !== "touch") return;
    look = e.pointerId;
    x = e.clientX;
    y = e.clientY;
    el.setPointerCapture(look);
  };
  el.onpointermove = (e) => {
    if (e.pointerId === look && state === "play") {
      let s = (aim ? 0.003 : 0.006) * prefs.sense;
      cam.rotation.y -= (e.clientX - x) * s;
      cam.rotation.x = T.MathUtils.clamp(
        cam.rotation.x - (e.clientY - y) * s,
        -1.48,
        1.48,
      );
      x = e.clientX;
      y = e.clientY;
    }
  };
  el.onlostpointercapture = () => (look = null);
  for (let b of document.querySelectorAll("[data-touch]")) {
    b.onpointerdown = (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      ({
        pause,
        shoot: () => (firing = true),
        aim: () => (aim = !aim),
        gun: () => switchTo((slot + 1) % 3),
        reload: refill,
        jump: jumpNow,
        duck,
        use: interact,
        throw: toss,
        chat,
      })[b.dataset.touch]();
    };
    b.onlostpointercapture = () => {
      if (b.dataset.touch === "shoot") firing = false;
    };
  }
}

function mode(on) {
  $("#mode").hidden = !on;
  $("#training").hidden = on;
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
    y: me.p.y - elevation(me.p.x, me.p.z),
    target: prefs.utility,
  });
}
function exitMatch(message) {
  closePanel();
  dialog.close();
  lobby();
  document.exitPointerLock();
  if (message) show("联机对战", message, "知道了");
}
function receive(f) {
  lastFrame = Date.now();
  if (f.Pong) {
    ping = Math.round(performance.now() - pingAt);
    return;
  }
  if (!connected) {
    connected = true;
    mode(multi);
    if (
      session > Date.now() &&
      multi &&
      state === "menu" &&
      !dialog.open &&
      !$("#panel").open
    ) {
      session = null;
      start();
      pause();
    }
  }
  if (!f.Room) rooms = f.Rooms || [];
  online.textContent = "在线 " + f.Online + " 人";
  online.className = "live";
  if (!joined) return;
  if (f.Result) {
    exitMatch(f.Result);
    return;
  }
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
  if (local && self.Score > local.Score) {
    streak++;
    noise(550 + Math.min(10, streak) * 55, 0.18);
    if (streak >= 2)
      $("#cross").animate(
        [
          { transform: "translate(-50%,-50%) scale(2)" },
          { transform: "translate(-50%,-50%) scale(1)" },
        ],
        350,
      );
  }
  if (!self.HP) streak = 0;
  capture(f, self);
  local = self;
  info = f.Info;
  crateHealth(info.Crates);
  mapTo(info.Map);
  if (info.Waiting) {
    waiting(f);
    return;
  }
  if (state === "waiting") {
    closePanel();
    hud.hidden = false;
    state = "pause";
    show("行动开始", modes[info.Mode] + " · " + titles[info.Map], "进入战场");
  }
  const ids = [...self.Load];
  if (self.Life !== life || ids.join() != load.join()) equip(ids);
  if (self.Life !== life) {
    keys = {};
    returnKick = 0;
    used = false;
    jump = vertical = 0;
    slot =
      info.Mode === "knife" || (info.Mode === "infection" && self.Team === 2)
        ? 2
        : 0;
  }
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
  if (self.HP < me.hp) {
    hurt = 0.45;
    let a = f.Players.find((q) => q.ID === self.Attacker);
    if (a) bearing = Math.atan2(a.X - me.p.x, me.p.z - a.Z);
  }
  if (!reload) for (let i = 0; i < 2; i++) if (cd <= 0) ammo[i] = self.Ammo[i];
  if (self.Hits > me.hits) hit = 0.16;
  me.hits = self.Hits;
  me.hp = self.HP;
  for (let b of bots)
    if (!f.Players.some((p) => p.ID === b.id)) disposeModel(b);
  bots = bots.filter((b) => f.Players.some((p) => p.ID === b.id));
  for (let p of f.Players) {
    if (p === self) continue;
    let b = bots.find((b) => b.id === p.ID);
    let friend = !!self.Team && self.Team === p.Team;
    if (b && friend !== b.team) {
      disposeModel(b);
      bots.splice(bots.indexOf(b), 1);
      b = null;
    }
    if (!b) {
      b = {
        team: friend,
        id: p.ID,
        model: soldier(friend),
        p: new V(),
        shots: p.Shots,
      };
      bots.push(b);
      scene.add(b.model);
    }
    b.p.set(p.X, p.Y, p.Z);
    b.model.scale.y = p.Y < 1.4 ? 0.62 : 1;
    b.hp = p.HP;
    b.model.visible = !!p.HP;
    b.model.rotation.y = p.Yaw;
    if (b.life !== p.Life) b.model.position.set(p.X, 0, p.Z);
    b.life = p.Life;
    if (b.shots !== p.Shots) {
      b.reveal = performance.now() + 900;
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
  let wait = info.Mode === "survival" || info.Mode === "bomb";
  $("#score").textContent =
    f.Room +
    "　" +
    modes[info.Mode] +
    "　" +
    Math.floor(info.Left / 60) +
    ":" +
    String(info.Left % 60).padStart(2, "0") +
    "　" +
    (!self.HP
      ? wait
        ? "观战中"
        : "即将重生"
      : !bots.length
        ? "等待加入"
        : self.Team
          ? ["", "蓝", "红"][self.Team] + "　" + info.Blue + " : " + info.Red
          : "共 " +
            f.Players.length +
            " 人　击败 " +
            self.Score +
            (info.Mode === "survival" ? "" : "/10"));
  $("#feed").textContent =
    info.Chat.slice(-3).join("\n") +
    (streak > 1 ? "\n连续击败 × " + streak : "");
  $("#board").textContent =
    ping +
    " ms　昵称　/　击败　/　阵亡\n" +
    f.Players.slice()
      .sort((a, b) => b.Score - a.Score)
      .map((p) => p.Name + "　" + p.Score + "　" + p.Deaths)
      .join("\n");
  $("#prompt").textContent =
    info.Mode === "bomb"
      ? "第 " +
        info.Round +
        " 回合 · $" +
        self.Cash +
        "　" +
        (info.Plant ? "引爆 " + info.Plant + "s" : "B 购买 · 中央 E 安拆")
      : info.Mode === "survival"
        ? "安全区 " + info.Radius.toFixed(0) + "m　E 拾取"
        : info.Mode === "infection"
          ? self.Team === 2
            ? "近战感染人类"
            : "存活到时间结束"
          : "";
  effects(info.Effects || []);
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
    if (!f.Room) rooms = f.Rooms || [];
    online.textContent = "联机离线";
    mode(multi);
    if (joined) {
      const retry = info?.Room;
      exitMatch();
      if (retry) {
        room.value = retry;
        session = Date.now() + 20000;
        $("#status").textContent = "正在重连…";
      }
    }
    setTimeout(connect, 3000);
  };
}
connect();
setInterval(() => {
  if (connected) {
    pingAt = performance.now();
    send({ op: "ping" });
  }
}, 3000);
setInterval(() => {
  if (connected && Date.now() - lastFrame > 12000) ws.close();
}, 3000);

function lobby() {
  if (joined) {
    send({ op: "leave" });
    api("profile").then((data) => {
      if (data)
        window.dispatchEvent(
          new CustomEvent("profileupdate", { detail: data }),
        );
    });
  }
  joined = false;
  life = 0;
  info = local = null;
  used = false;
  localEffect = [];
  effects([]);
  mapTo(0);
  $("#touch").hidden = true;
  $("#board").hidden = true;
  $("#feed").textContent = $("#prompt").textContent = "";
  $("#scope").className = "";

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
  $("#touch").hidden = !touch;
  if (!touch) r.domElement.requestPointerLock()?.catch(() => {});
}
function start(opts = {}) {
  crateHealth([100, 100]);
  session = null;
  used = false;
  streak = jump = vertical = slide = 0;
  range = !multi && $("#training").selectedIndex === 1;
  mapTo(+$("#map").value);
  equip(prefs.load);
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
    send({
      op: "join",
      room: room.value,
      pass: $("#pass").value,
      mode: $("#mode").value,
      map: activeMap,
      name: prefs.nick,
      load: prefs.load,
      ...opts,
    });
    $("#score").textContent = "正在加入…";
    play();
    return;
  }
  if (range) $("#prompt").textContent = "训练靶场 · 击中目标后自动刷新";
  stats.forEach((s, i) => {
    if (range && i) return;
    for (let j = 0; j < +s.textContent; j++) {
      let team = !!i,
        model = soldier(team);
      scene.add(model);
      let p = new V(
        (2 + (j % 6) * 2.6) * (j % 2 ? 1 : -1),
        1.6,
        team ? 17 : -18 + Math.floor(j / 6) * 2,
      );
      if (range) p.set(((j % 5) - 2) * 2.6, 1.6, 5 - Math.floor(j / 5) * 6);
      if (!free(p.x, p.z)) {
        let startZ = p.z;
        for (let n = 1; n <= 38; n++) {
          p.z = startZ + (startZ > 0 ? -n : n);
          if (free(p.x, p.z)) break;
        }
      }
      model.position.set(p.x, 0, p.z);
      bots.push({ p, hp: 100, team, model, delay: 1, path: [], plan: 0 });
    }
  });
  play();
}
$("#start").onclick = () => start();
setup({ start, rooms: () => rooms, mode, resize });
touchControls();
$("#panel").onclose = () => {
  if (state === "waiting") exitMatch();
  else if (state === "pause" && !dialog.open)
    show("行动暂停", "返回战场", "继续行动");
};
$("#resume").onclick = () => {
  dialog.close();
  if (state === "pause") play();
  else if (state === "end") start();
};
$("#back").onclick = () => {
  closePanel();
  dialog.close();
  lobby();
};
dialog.oncancel = (e) => {
  if (state !== "menu") e.preventDefault();
};
function pause() {
  if (state !== "play") return;
  state = "pause";
  $("#touch").hidden = true;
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
  if (
    reload ||
    info?.Mode === "knife" ||
    info?.Mode === "sniper" ||
    (info?.Mode === "infection" && local?.Team === 2)
  )
    return;
  slot = i;
  reload = 0;
  cd = 0.18;
  kick = 0.06;
  noise(440, 0.05);
}
function refill() {
  if (slot < 2 && !reload && ammo[slot] < caps[slot]) {
    if (joined) sync("reload");
    reload = slot ? 1 : 1.55;
    noise(360);
  }
}
onkeydown = (e) => {
  if (state !== "play") return;
  keys[e.code] = true;
  if (e.key === "Tab") {
    e.preventDefault();
    $("#board").hidden = false;
  }
  if (e.repeat) return;
  if (e.code === "KeyG") toss();
  if (e.code === "Space") jumpNow();
  if (e.code === "KeyC") duck();
  if (e.code === "KeyE") send({ op: "use" });
  if (e.code === "KeyB") send({ op: "buy", target: prefs.load[0] });
  if (e.code === "Enter") chat();
  if (e.key === "Escape") pause();
  if ("123".includes(e.key) && +e.key) switchTo(+e.key - 1);
  if (e.code === "KeyR") refill();
};
onkeyup = (e) => {
  keys[e.code] = false;
  if (e.key === "Tab") $("#board").hidden = true;
};
onwheel = (e) => {
  if (state === "play") switchTo((slot + (e.deltaY > 0 ? 1 : 2)) % 3);
};
oncontextmenu = (e) => e.preventDefault();
onmousedown = (e) => {
  if (touch) return;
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
  if (touch) return;
  if (state === "play") {
    let s = (aim ? 0.0013 : 0.0024) * prefs.sense;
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
function limit(p, d, cover = true) {
  ray.set(p, d);
  let dist = 100;
  for (let b of blocks)
    if (ray.intersectBox(b, tmp)) dist = Math.min(dist, p.distanceTo(tmp));
  if (cover)
    for (let c of crates)
      if (c.hp && ray.intersectBox(c.bounds, tmp))
        dist = Math.min(dist, p.distanceTo(tmp));
  return dist;
}
function free(x, z) {
  return (
    !crates.some(
      ({ hp, bounds: b }) =>
        hp &&
        x > b.min.x - 0.39 &&
        x < b.max.x + 0.39 &&
        z > b.min.z - 0.39 &&
        z < b.max.z + 0.39,
    ) &&
    !blocks.some(
      (b) =>
        x > b.min.x - 0.39 &&
        x < b.max.x + 0.39 &&
        z > b.min.z - 0.39 &&
        z < b.max.z + 0.39,
    )
  );
}
function move(p, d) {
  if (free(p.x + d.x, p.z)) p.x += d.x;
  if (free(p.x, p.z + d.z)) p.z += d.z;
}
const grid = new Map();
buildGrid();
function buildGrid() {
  for (let x = -19; x <= 19; x++)
    for (let z = -19; z <= 19; z++)
      if (free(x, z)) grid.set(x * 100 + z, new V(x, 1.6, z));
}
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
  else if (!b.hp) {
    b.model.visible = false;
    b.revive = performance.now() + 1200;
  }
}
function shoot() {
  if (!ammo[slot]) return refill();
  ammo[slot]--;
  let spec = guns[load[slot]];
  cd = spec[2] / 1000;
  recoil = spec[4] * (prefs.mod === 1 ? 0.7 : 1);
  kick = 0.1;
  noise(slot === 2 ? 600 : 115 + load[slot] * 12, Math.min(0.3, cd));
  fireFx();
  if (joined) return sync("fire");
  let dir = cam
      .getWorldDirection(new V())
      .applyAxisAngle(
        new V(0, 1, 0),
        aim || slot !== 0 ? 0 : (Math.random() - 0.5) * 0.005,
      ),
    dist = Math.min(limit(me.p, dir, false), spec[5]),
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
  let factor = 1;
  for (let c of crates)
    if (
      c.hp &&
      ray.intersectBox(c.bounds, tmp) &&
      tmp.distanceTo(me.p) < dist
    ) {
      crateHealth(
        crates.map((o) => (o === c ? Math.max(0, o.hp - spec[3]) : o.hp)),
      );
      if (![6, 7].includes(load[slot])) return;
      factor = 0.66;
    }
  if (victim) {
    damage(
      victim,
      Math.round(
        factor *
          spec[3] *
          (head ? 2 : 1) *
          ([8, 9].includes(load[slot]) ? Math.max(0.35, 1 - dist / 24) : 1),
      ),
    );
    if (!victim.hp) {
      streak++;
      $("#feed").textContent = "击败 × " + streak;
      noise(880, 0.16);
    }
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
      if (
        d < min &&
        !localEffect.some(
          (f) =>
            f.Kind === "smoke" &&
            new T.Line3(b.p, t.p)
              .closestPointToPoint(new V(f.X, 1.6, f.Z), true, new V())
              .distanceTo(new V(f.X, 1.6, f.Z)) < 3,
        ) &&
        limit(b.p, v.normalize()) > d
      ) {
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
      if (success && seen === me)
        bearing = Math.atan2(b.p.x - me.p.x, me.p.z - b.p.z);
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
  b.p.y = 1.6 + elevation(b.p.x, b.p.z);
  b.model.position.set(b.p.x, b.p.y - 1.6, b.p.z);
  b.model.rotation.y = Math.atan2(b.p.x - goal.x, b.p.z - goal.z);
}
let recoil = 0,
  bearing = 0,
  foot = 0;
const muzzle = new T.PointLight(0xff9933, 0, 2);
cam.add(muzzle);
muzzle.position.set(0.15, 0, -0.8);
const particles = [];
const brass = new T.CylinderGeometry(0.011, 0.011, 0.045, 6);
function fragment(pos, v, lifetime, c, shape = cube, size = 0.025) {
  let m = box(scene, ...pos, size, size, size, c, shape);
  m.castShadow = false;
  particles.push({ m, v, t: lifetime });
}
function fireFx() {
  if (slot === 2) return;
  const v = cam.getWorldDirection(new V()),
    dist = limit(me.p, v);
  const tip = hands[slot].localToWorld(new V(0, 0.04, slot ? -0.31 : -0.83));
  fragment(tip, null, 0.047, 0xffca36, smokeShape, 0.065);
  const ejection = hands[slot].localToWorld(new V(0.065, 0.06, -0.04));
  fragment(
    ejection,
    new V(1.5, 1, -0.45).applyQuaternion(cam.quaternion),
    0.85,
    0xffbb4f,
    brass,
    1,
  );
  if (dist < guns[load[slot]][5]) {
    const end = me.p.clone().addScaledVector(v, dist - 0.012);
    fragment(end, null, 6, 0x322c25, smokeShape, 0.045);
    for (let j = 0; j < 4; j++)
      fragment(
        end,
        new V(Math.random() - 0.5, Math.random(), Math.random() - 0.5).sub(v),
        0.24,
        0xffb04c,
      );
  }
}
function animateWorld(t, dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    let f = particles[i];
    f.t -= dt;
    if (f.t < 0 || state === "menu") {
      scene.remove(f.m);
      particles.splice(i, 1);
      continue;
    }
    if (f.v) {
      f.v.y -= 9.8 * dt;
      f.m.position.addScaledVector(f.v, dt);
      f.m.rotation.z = t * 13;
      if (f.m.position.y < 0.02) f.v = null;
    }
  }
  for (let b of bots) {
    let g = b.model,
      legs = g.userData.legs;
    let velocity = g.position.distanceTo(g.userData.previous);
    g.userData.previous.copy(g.position);
    g.userData.stride = T.MathUtils.lerp(
      g.userData.stride,
      velocity > 0.005 ? 1 : 0,
      0.25,
    );
    legs.forEach(
      (l, i) =>
        (l.rotation.x =
          (i ? 1 : -1) * Math.sin(12 * t) * 0.55 * g.userData.stride),
    );
    if (!b.hp && g.userData.alive) g.userData.fall = t;
    g.userData.alive = !!b.hp;
    let fall = b.hp ? 0 : Math.min(1, (t - (g.userData.fall ?? 0)) / 0.42);
    g.rotation.z = fall * 1.53;
    g.visible = fall < 1;
  }
}
let recentFrames = [],
  replay = null;
function capture(f, self) {
  if (self.HP) {
    replay = null;
    if (self.Life !== life) recentFrames = [];
    recentFrames.push(f.Players);
    if (recentFrames.length > 38) recentFrames.shift();
  } else if (!replay && recentFrames.length) {
    replay = { t: performance.now(), frames: recentFrames, id: self.Killer };
    recentFrames = [];
  }
}
function spectate() {
  const i = replay ? Math.floor((performance.now() - replay.t) / 50) : Infinity;
  const frame = replay?.frames[i],
    killer = frame?.find((q) => q.ID === replay.id);
  if (killer) {
    $("#prompt").textContent = "击杀回放 · " + killer.Name;
    cam.position.set(killer.X, killer.Y, killer.Z);
    cam.rotation.set(killer.Pitch, killer.Yaw, 0);
    for (let b of bots) {
      let q = frame.find((q) => q.ID === b.id);
      if (q) {
        b.model.position.set(q.X, Math.max(0, q.Y - 1.6), q.Z);
        b.model.rotation.y = q.Yaw;
        b.model.visible = q !== killer && q.HP > 0;
      }
    }
    const past = frame.find((q) => q.ID === local.ID);
    if (past) {
      ghost.visible = true;
      ghost.position.set(past.X, 0, past.Z);
      ghost.rotation.y = past.Yaw;
    }
  } else {
    let follow = bots.find((b) => b.hp && b.team) || bots.find((b) => b.hp);
    if (follow) {
      cam.position.copy(follow.p);
      cam.rotation.set(0, follow.model.rotation.y, 0);
      cam.translateZ(-0.65);
      follow.model.visible = false;
    }
  }
}
const ghost = soldier(true);
scene.add(ghost);
ghost.visible = false;

function tick(dt, t) {
  if (!joined) {
    localEffect = localEffect.filter((e) => e.Until > Date.now());
    effects(localEffect);
  }
  if (range)
    for (let b of bots)
      if (!b.hp && b.revive < performance.now()) {
        b.hp = 100;
        b.model.visible = true;
      }
  slide -= dt;
  vertical -= dt * 12;
  jump = Math.max(0, jump + vertical * dt);
  if (!jump) vertical = 0;
  me.p.y =
    elevation(me.p.x, me.p.z) + (slide > 0 || keys.KeyC ? 0.96 : 1.6) + jump;
  if (recoil) {
    let change = Math.min(1.48 - cam.rotation.x, recoil);
    cam.rotation.x += change;
    returnKick += change;
    recoil = 0;
  }
  if (returnKick > 0) {
    let ease = returnKick * (1 - Math.exp(-dt * (firing ? 5 : 15)));
    cam.rotation.x = Math.max(-1.48, cam.rotation.x - ease);
    returnKick -= ease;
  }

  let d = new V(
    +!!keys.KeyD - !!keys.KeyA,
    0,
    +!!keys.KeyS - !!keys.KeyW,
  ).applyAxisAngle(new V(0, 1, 0), cam.rotation.y);
  if (!joined || (life && me.hp))
    move(
      me.p,
      d
        .normalize()
        .multiplyScalar(
          dt *
            (slide > 0 ? 8 : keys.KeyC ? 2 : aim ? 3 : keys.ShiftLeft ? 8 : 5),
        ),
    );
  cam.position.copy(me.p);
  if (d.length() && me.hp && !jump && t > foot) {
    noise(65, 0.04);
    foot = t + (keys.ShiftLeft ? 0.29 : 0.44);
  }
  if (joined && !me.hp) {
    let follow = bots.find((b) => b.hp && b.team) || bots.find((b) => b.hp);
    if (follow) {
      cam.position.copy(follow.p);
      cam.rotation.set(0, follow.model.rotation.y, 0);
      cam.translateZ(-0.5);
    }
  }
  radar();
  muzzle.intensity = kick > 0.065 && slot !== 2 ? 1.2 : 0;
  $("#damage").style.borderTopColor = hurt > 0 ? "#ff512a" : "transparent";
  $("#damage").style.transform =
    "rotate(" + (bearing + cam.rotation.y) + "rad)";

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
      b.model.position.lerp(
        new V(b.p.x, Math.max(0, b.p.y - 1.6), b.p.z),
        1 - Math.exp(-dt * 21),
      );
  } else if (!range) for (let b of bots) if (b.hp) think(b, dt, all);
  let ads = aim && slot !== 2 && !reload;
  let scope = ads && [6, 7].includes(load[slot]);
  $("#scope").className = scope ? "zoom" : "";
  cam.fov = scope ? 18 : ads ? (prefs.mod === 2 ? 32 : 46) : 74;
  cam.updateProjectionMatrix();
  hands.forEach((g, i) => (g.visible = i === slot && !scope && !!me.hp));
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
    reload ? -0.55 : slot === 2 ? -0.45 : 0,
  );
  let enemies = bots.filter((b) => !b.team && b.hp).length;
  $("#hp").textContent =
    "✚  " + me.hp + (local?.Armor ? "　盾 " + local.Armor : "");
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
  $("#cross").style.color = hit > 0 ? "orange" : prefs.color;
  hud.style.boxShadow =
    hurt > 0 ? "inset 0 0 100px rgba(255,30,0," + hurt * 2 + ")" : "none";
  if (!joined && !range && (!me.hp || !enemies)) {
    state = "end";
    $("#touch").hidden = true;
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
  ghost.visible = false;
  if (state === "play") {
    tick(dt, ms / 1000);
    animateWorld(ms / 1000, dt);
    if (joined && !me.hp) spectate();
  } else if (state === "menu" && particles.length) animateWorld(ms / 1000, dt);
  for (let i = traces.length - 1; i >= 0; i--)
    if ((traces[i].t -= dt) < 0) {
      let { line } = traces.splice(i, 1)[0];
      scene.remove(line);
      line.geometry.dispose();
      line.material.dispose();
    }
  for (let m of scene.children) if (m.userData.label) m.visible = !activeMap;
  r.render(scene, cam);
});
