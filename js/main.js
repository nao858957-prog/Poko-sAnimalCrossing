import { BELL_GOAL, drawOmikuji, omikuji, fireworks } from './newyear.js';
import * as THREE from 'three';
import { makeAnimal, makeAvatar, animate, faceDir, makeLabel, spawnFx, updateFx, AVATAR_OPTS, addSantaGear, setSanta, addWinterScarf } from './models.js';
import { STAGES, STYLES, STYLE_BY_ID, FURN, FURN_BY_ID, HomeRoom, HOME_LINES } from './home.js';
import { buildWorld, buildInterior, ISLAND_R, HOMES, LAND, HOME_PLOT, FARM, landDepth, clampLand, shoreNormal } from './world.js';
import { CHARS, ORDER, openLine, reply, level, chipsFor, story, giftLine, lvupLine, CHIPS, timePart, TIERS, MAX_PTS, toNext, fillFor, giftReaction } from './dialogue.js';
import { Theater, SCENES } from './theater.js';
import { bellSfx, cookSfx, initAudio, setBgm, setBgmMode, setVoice, sfx, speak, stopSpeak, duck, setSound, isAudioRunning } from './audio.js';
import { FOODS, CLOTHES } from './shop.js';
import { QUESTS, DAILY, ITEMS, PLACES } from './missions.js';
import { fanOf, fanLine, fanGreeting, fanTopic } from './fans.js';
import { VIDEOS, VIDEO_BY_ID, CHANNEL_URL, videoUrl, thumbUrl, VIDEO_RX, VIDEO_CHIP, VIDEO_TALK, pickVideo } from './videos.js';
import { playCookAct } from './cookact.js';
import { INGR, RECIPES, RECIPE_BY_ID, TOOLS, NEED_LABEL, COOK_LV, cookLevel, cookNext, ensureCook, freshCook, homeTools, toolOk, missingIng, cookDish, teachStatus, ingName, ingCount } from './cook.js';
import { MEALS, MEAL_BY_ID, mealAt, whereIs, hhmm, MEAL_LINES, MEAL_BONUS } from './schedule.js';
import { initAnalytics, track, trackDays, setAnalyticsEnabled, analyticsAvailable } from './analytics.js';
import { makeCode, readCode } from './transfer.js';
import { CROPS, CROP_IDS, PLOT_N, newPlot, plotInfo, harvestYield } from './farm.js';
import { RODS, FISH, FISH_BY_ID, SPOTS, rollCatch, slipChance, fishIcon } from './fish.js';

const $ = id => document.getElementById(id);
const SAVE_KEY = 'poko-island-save-v1';
const DEFAULT_AVATAR = { name: '', skin: AVATAR_OPTS.skin[1], hair: 'short', hairColor: AVATAR_OPTS.hairColor[1], outfit: AVATAR_OPTS.outfit[0] };

// ---------- セーブ ----------
let S = null;
function freshState() {
  return { v: 1, avatar: { ...DEFAULT_AVATAR }, pos: { x: 0, z: 6, ry: Math.PI }, friend: {}, flowers: 0, seen: [], logs: {}, storyIdx: {}, firstDone: {}, settings: { size: 1, bgm: true, voice: false, time: 'auto', event: 'auto', sound: true, stats: true }, playSec: 0, created: false, owned: [], inv: {}, quests: {}, food: {}, dyn: {}, daily: { date: '', made: {} }, diary: [], chatPts: { date: '' }, giftsToday: { date: '' }, lastDay: '', days: 0, rod: 0, fish: {}, dex: {}, fishTotal: 0, cook: freshCook(), home: { stage: 0, style: 'log', styles: ['log'], have: {}, items: [], guests: [], visit: {} }, farm: { plots: Array(PLOT_N).fill(null), seeds: {}, harvested: 0, bugs: 0 } };
}
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    return s && s.v === 1 && s.created ? Object.assign(freshState(), s, { settings: { ...freshState().settings, ...s.settings } }) : null;
  } catch (e) { return null; }
}
function save() {
  if (!S || !S.created) return;
  try {
    S.pos = place === 'in' ? (inKind === 'home' ? { x: world.homeDoorPos(S.home.stage).x, z: world.homeDoorPos(S.home.stage).z + 1.8, ry: 0 } : { x: 0, z: -11.4, ry: 0 }) : { x: player.root.position.x, z: player.root.position.z, ry: player.root.rotation.y };
    localStorage.setItem(SAVE_KEY, JSON.stringify(S));
  } catch (e) { /* 保存できない環境でも遊べる */ }
}

// ---------- three.js 基本 ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#9bdcff', 75, 190);
const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 400);
const hemi = new THREE.HemisphereLight(0xffffff, 0x8fbf70, 1.4);
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(20, 30, 15);
scene.add(hemi, sun);

const world = buildWorld();
scene.add(world.group);
const theater = new Theater(scene, camera);
const OFF = 600; // 室内は島のはるか東に置く
const interior = buildInterior();
interior.group.position.set(OFF, 0, 0);
interior.group.visible = false;
world.group.add(interior.group);
let place = 'out'; // 'out' | 'in'
let inKind = 'sei'; // 'in' のとき: 'sei' (セイママの いえ) | 'home' (わたしの おうち)
const inObstacles = interior.obstacles.map(o => ({ x: o.x + OFF, z: o.z, r: o.r }));
const OFF2 = 1000; // わたしの おうちの なかは さらに とおくに おく
const room = new HomeRoom();
room.group.position.set(OFF2, 0, 0); room.group.visible = false; world.group.add(room.group);
let homeObs = [];
const curObs = () => place === 'in' ? (inKind === 'home' ? homeObs : inObstacles) : world.obstacles;
function applyHome() {
  const h = S.home;
  h.items = (h.items || []).filter(it => FURN_BY_ID[it.id]);
  world.setHome(h.stage);
  if (h.stage > 0) { room.buildShell(h.stage, h.style); room.setItems(h.items); homeObs = room.obstacles().map(o => ({ x: o.x + OFF2, z: o.z, r: o.r })); }
  else homeObs = [];
}
function refreshRoom() { room.setItems(S.home.items); homeObs = room.obstacles().map(o => ({ x: o.x + OFF2, z: o.z, r: o.r })); }
const doorLabel = makeLabel('🏠 おうちに はいる', '#4f86c6');
doorLabel.position.set(0, 4.4, -12.4);
world.group.add(doorLabel);
const exitLabel = makeLabel('でぐち ▼', '#e8455a');
exitLabel.position.set(OFF, 1.4, 4.0); interior.group.add(exitLabel); exitLabel.position.set(0, 1.0, 3.9); exitLabel.scale.multiplyScalar(0.7);

// プレビュー用 (アバター作成)
const prevScene = new THREE.Scene();
prevScene.background = new THREE.Color('#cdeeff');
prevScene.add(new THREE.HemisphereLight(0xffffff, 0xcfe8b0, 1.7));
const pl = new THREE.DirectionalLight(0xffffff, 1.2); pl.position.set(3, 5, 6); prevScene.add(pl);
const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, 0.3, 32), new THREE.MeshLambertMaterial({ color: '#8fd36e' }));
ped.position.y = -0.15; prevScene.add(ped);
let prevAvatar = null;

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------- キャラクター ----------
let player = null;
const npcs = {};
const WINTER_SCARF = { poko: '#8fd8c0', mei: '#e0a82e', sei: '#c96a8a' };   // どうがの マフラー (ポコ=ミント, メイ=からし, ママ=メイの てづくり)
function spawnNpcs() {
  for (const id of ORDER) {
    const P = makeAnimal(id);
    const h = HOMES[id];
    P.root.position.set(h[0], 0, h[1]);
    P.root.rotation.y = Math.random() * 6;
    P.home = new THREE.Vector2(h[0], h[1]);
    P.target = null; P.wait = Math.random() * 3; P.id = id;
    P.radius = id === 'sei' ? 1.2 : 0.8;
    const lab = makeLabel(CHARS[id].name, CHARS[id].color);
    lab.position.set(0, (P.headY + P.hr) * P.scale + 0.8, 0);
    P.root.add(lab);
    addSantaGear(P);
    if (WINTER_SCARF[id]) addWinterScarf(P, WINTER_SCARF[id]);
    P.root.traverse(o => { o.userData.npc = id; });
    world.group.add(P.root);
    npcs[id] = P;
  }
  npcs.haru.state = 'present';
}
spawnNpcs();

function buildPlayer() {
  if (player) world.group.remove(player.root);
  player = makeAvatar(S.avatar);
  const p = S.pos || { x: 0, z: 6, ry: Math.PI };
  player.root.position.set(p.x, 0, p.z);
  player.root.rotation.y = p.ry;
  world.group.add(player.root);
}

// ポートレート (チャット/ノート用)
const portraits = {};
function makePortraits() {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
  r.setSize(160, 160);
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xffffff, 0xdddddd, 2.0));
  const dl = new THREE.DirectionalLight(0xffffff, 1.2); dl.position.set(1, 2, 3); sc.add(dl);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  for (const id of ORDER) {
    const P = makeAnimal(id);
    P.root.position.set(0, 0, 0);
    sc.add(P.root);
    P.root.updateMatrixWorld(true);
    const hp = new THREE.Vector3(); P.head.getWorldPosition(hp);
    const d = P.hr * P.scale * 4.4;
    cam.position.set(hp.x, hp.y + P.hr * P.scale * 0.1, hp.z + d);
    cam.lookAt(hp.x, hp.y - P.hr * P.scale * 0.05, hp.z);
    r.setClearColor(0xdff4ff, 1);
    r.render(sc, cam);
    portraits[id] = r.domElement.toDataURL('image/png');
    sc.remove(P.root);
  }
  r.dispose();
  r.forceContextLoss();
}
makePortraits();

// ---------- 時間 ----------
function gameHour() {
  const t = S && S.settings.time;
  if (t && t !== 'auto') return parseFloat(t);
  const q = new URLSearchParams(location.search).get('hour');
  if (q) return parseFloat(q);
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
}
let appliedHour = -1;
function applySky(h) {
  if (place === 'in') {
    scene.background = new THREE.Color('#1a1008'); scene.fog.color.set('#1a1008');
    hemi.intensity = 1.35; sun.intensity = 0.3; hemi.color.set('#ffe6bf'); sun.color.set('#ffd6a0');
    appliedHour = -2; return;
  }
  if (appliedHour === -2) { hemi.color.set(0xffffff); }
  if (Math.abs(h - appliedHour) < 0.01) return;
  appliedHour = h;
  world.applyTime(h, scene, hemi, sun);
}
function clockText(h) {
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  const icon = h < 5 || h >= 19.5 ? '🌙' : h < 7 ? '🌅' : h >= 17 ? '🌇' : '☀';
  return `${icon} ${hh}:${String(mm).padStart(2, '0')}`;
}

// ---------- 入力 ----------
const keys = {};
window.addEventListener('keydown', e => {
  touchIdle();
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
  keys[e.key.toLowerCase()] = true;
  if (e.key === 'Enter' || e.key === ' ') { if (mode === 'play' && nearNpc) openChat(nearNpc); }
  if (mode === 'deco') { const m = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[e.key.toLowerCase()]; if (m) { moveSel(m[0], m[1]); e.preventDefault(); } }
});
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

const joy = { active: false, x: 0, y: 0, id: null };
const joyEl = $('joy'), knob = $('joyKnob');
function joyMove(e) {
  const r = joyEl.getBoundingClientRect();
  let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  const max = r.width / 2 - 10;
  const len = Math.hypot(dx, dy);
  if (len > max) { dx = dx / len * max; dy = dy / len * max; }
  joy.x = dx / max; joy.y = dy / max;
  knob.style.transform = `translate(${dx}px,${dy}px)`;
}
joyEl.addEventListener('pointerdown', e => { touchIdle(); joy.active = true; joy.id = e.pointerId; joyEl.setPointerCapture(e.pointerId); joyMove(e); moveTarget = null; initAudio(); e.preventDefault(); });
joyEl.addEventListener('pointermove', e => { if (joy.active && e.pointerId === joy.id) joyMove(e); });
const joyEnd = e => { if (e.pointerId !== joy.id) return; joy.active = false; joy.x = joy.y = 0; knob.style.transform = ''; };
joyEl.addEventListener('pointerup', joyEnd);
joyEl.addEventListener('pointercancel', joyEnd);

let idle = 0, sleeping = false, sleepT = 0, sleepFx = 0;
function touchIdle() { idle = 0; if (sleeping) wakeUp(); }
let yaw = 0;
const rot = { l: false, r: false };
for (const [id, k] of [['rotL', 'l'], ['rotR', 'r']]) {
  const b = $(id);
  b.addEventListener('pointerdown', e => { touchIdle(); rot[k] = true; b.setPointerCapture(e.pointerId); e.preventDefault(); });
  b.addEventListener('pointerup', () => { rot[k] = false; });
  b.addEventListener('pointercancel', () => { rot[k] = false; });
}

// タップで移動 / ドラッグでカメラ回転
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let moveTarget = null, talkOnArrive = null;
const marker = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.55, 24), new THREE.MeshBasicMaterial({ color: 0xff8fa3, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
marker.rotation.x = -Math.PI / 2; marker.position.y = 0.06; marker.visible = false; world.group.add(marker);
let ptr = null;
canvas.addEventListener('pointerdown', e => { touchIdle(); initAudio(); ptr = { x: e.clientX, y: e.clientY, lx: e.clientX, moved: 0, id: e.pointerId }; });
canvas.addEventListener('pointermove', e => {
  if (!ptr || e.pointerId !== ptr.id) return;
  ptr.moved += Math.abs(e.clientX - ptr.lx);
  if (ptr.moved > 14 && mode === 'play') yaw -= (e.clientX - ptr.lx) * 0.006;
  ptr.lx = e.clientX;
});
canvas.addEventListener('pointerup', e => {
  if (!ptr) return;
  const moved = ptr.moved + Math.abs(e.clientY - ptr.y);
  const p = ptr; ptr = null;
  if (mode === 'deco') { if (moved <= 14) pickFurn(p.x, p.y); return; }
  if (moved > 14 || mode !== 'play') return;
  ndc.set((p.x / innerWidth) * 2 - 1, -(p.y / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  // きゃら
  const hits = ray.intersectObjects(Object.values(npcs).map(n => n.root), true);
  for (const h of hits) {
    const id = h.object.userData.npc;
    if (id && npcs[id].root.visible) {
      const P = npcs[id];
      if (dist2(player, P) < 4.2) { openChat(id); return; }
      talkOnArrive = id; moveTarget = new THREE.Vector2(P.root.position.x, P.root.position.z); showMarker(moveTarget); sfx('tap'); return;
    }
  }
  const pt = new THREE.Vector3();
  if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), pt)) {
    clampLand(pt);
    moveTarget = new THREE.Vector2(pt.x, pt.z); talkOnArrive = null; showMarker(moveTarget); sfx('tap');
  }
});
function showMarker(v) { marker.position.set(v.x, 0.06, v.y); marker.visible = true; }
function dist2(a, b) { return Math.hypot(a.root.position.x - b.root.position.x, a.root.position.z - b.root.position.z); }

// ---------- 移動と衝突 ----------
function collide(pos, rad, hop = false) {
  if (pos.x > OFF / 2) {
    const home = pos.x > OFF2 - 200, off = home ? OFF2 : OFF;
    for (const o of (home ? homeObs : inObstacles)) {
      const dx = pos.x - o.x, dz = pos.z - o.z, d = Math.hypot(dx, dz), m = o.r + rad;
      if (d < m && d > 0.0001) { pos.x = o.x + dx / d * m; pos.z = o.z + dz / d * m; }
    }
    const b = home ? room.bounds : interior.bounds;
    pos.x = Math.min(off + b.x1, Math.max(off + b.x0, pos.x));
    pos.z = Math.min(b.z1, Math.max(b.z0, pos.z));
    return;
  }
  for (const o of world.obstacles) {
    if (hop && o.r < 0.4) continue; // チャオは さくを ひょいっと とびこえる
    const dx = pos.x - o.x, dz = pos.z - o.z;
    const d = Math.hypot(dx, dz), m = o.r + rad;
    if (d < m && d > 0.0001) { pos.x = o.x + dx / d * m; pos.z = o.z + dz / d * m; }
  }
  clampLand(pos);
}
function separate(P, others, rad) {
  for (const O of others) {
    if (O === P || !O.root.visible) continue;
    const dx = P.root.position.x - O.root.position.x, dz = P.root.position.z - O.root.position.z;
    const d = Math.hypot(dx, dz), m = rad + (O.radius || 0.6);
    if (d < m && d > 0.0001) {
      const push = (m - d) * 0.5;
      P.root.position.x += dx / d * push; P.root.position.z += dz / d * push;
    }
  }
}

// ---------- おうちに はいる / でる ----------
let doorCool = 0;
const HOUSE_NPC = ['sei', 'poko', 'mei'];
function enterHouse() {
  if (place === 'in') return;
  place = 'in'; inKind = 'sei'; doorCool = 1.2;
  interior.group.visible = true;
  doorLabel.visible = false;
  player.root.position.set(OFF + interior.spawn.x, 0, interior.spawn.z);
  player.root.rotation.y = Math.PI;
  moveTarget = null; talkOnArrive = null; marker.visible = false;
  syncNpcs(true);
  yaw = 0; appliedHour = -1; applySky(gameHour());
  camPos.set(OFF, 9, 15); camLook.set(OFF, 1, 4);
  sfx('open');
  setTimeout(checkMeal, 900);
  if (!S.seenHouse) { S.seenHouse = true; toast('セイママの おうちだよ 🏠<br>だんろが ぽかぽか あったかいね', 4200); }
}
function exitHouse() {
  if (place === 'out') return;
  place = 'out'; doorCool = 1.2;
  interior.group.visible = false;
  doorLabel.visible = true;
  player.root.position.set(world.door.x, 0, world.door.z + 1.6);
  player.root.rotation.y = 0;
  moveTarget = null; marker.visible = false;
  syncNpcs(true);
  appliedHour = -1; applySky(gameHour());
  camPos.set(player.root.position.x, 8, player.root.position.z + 12); camLook.copy(player.root.position);
  sfx('open');
}


// ---------- ポコたちの 1日 (そと / おうち / ごはん / ねんね) ----------
const DOOR_OUT = () => ({ x: world.door.x, z: world.door.z + 2.4 });
function hideNpc(P) { P.root.visible = false; P.leaving = false; P.leaveT = 0; P.target = null; P.schedPose = null; P.still = false; P.root.position.y = 0; }
function syncNpcs(instant = false) {
  if (!S) return;
  const h = gameHour(), loc = place === 'out' ? 'out' : inKind;
  for (const id of HOUSE_NPC) {
    const P = npcs[id];
    if (chatNpc === id || nyParty) continue;
    if (sleeping && (id === 'poko' || id === 'mei') && P.root.visible) continue; // ねている あいだは ともだちが そばに きて いるので そのまま
    const w = whereIs(id, h), key = loc + ':' + w;
    if (P.skey === key && !instant) continue;
    P.skey = key; P.still = false; P.leaving = false; P.leaveT = 0; P.schedPose = null; P.root.position.y = 0;
    if (loc === 'home') { if (!S.home.guests.includes(id)) hideNpc(P); continue; }
    if (loc === 'out') {
      if (w === 'out') {
        if (!P.root.visible) {
          const d = DOOR_OUT();
          P.root.position.set(d.x + (Math.random() - 0.5) * 1.6, 0, d.z); P.root.visible = true; P.home.set(HOMES[id][0], HOMES[id][1]); P.target = new THREE.Vector2(P.home.x, P.home.y); P.wait = 0;
        } else P.home.set(HOMES[id][0], HOMES[id][1]);
      } else if (P.root.visible) {
        const pp = player.root.position;
        if (instant || Math.hypot(pp.x - P.root.position.x, pp.z - P.root.position.z) > 28) hideNpc(P); else { P.leaving = true; P.target = null; }
      }
      continue;
    }
    // セイママの おうちの なか
    if (w === 'out') { hideNpc(P); continue; }
    P.root.visible = true; P.target = null; P.wait = 1 + Math.random() * 2;
    if (w === 'sleep') {
      const b = interior.bed[id];
      P.root.position.set(OFF + b[0], 0.42, b[1]); P.root.rotation.y = -Math.PI / 2; P.schedPose = 'sleep'; P.lieDir = 1; P.still = true; P.home.set(OFF + b[0], b[1]);
    } else if (w === 'meal') {
      const m = interior.meal[id];
      P.root.position.set(OFF + m[0], 0, m[1]); P.root.rotation.y = m[2]; P.home.set(OFF + m[0], m[1]); P.still = true;
    } else {
      const m = interior.homes[id];
      P.root.position.set(OFF + m[0], 0, m[1]); P.home.set(OFF + m[0], m[1]);
    }
  }
  if (loc === 'sei') interior.setMeal(!!mealAt(h));
}
let schedT = 0, schedInit = false;
function checkMeal() {
  if (!S || !S.created || place !== 'in' || inKind !== 'sei' || mode !== 'play') return;
  const m = mealAt(gameHour()), t = todayKey();
  if (!m) return;
  if (!S.meals || S.meals.date !== t) S.meals = { date: t };
  if (S.meals[m.id]) return;
  S.meals[m.id] = true;
  const b = MEAL_BONUS[m.id];
  for (const id of HOUSE_NPC) { S.friend[id] = Math.min(MAX_PTS, (S.friend[id] || 0) + b); const p = npcs[id].root.position; tmp.set(p.x, 2.2, p.z); spawnFx(world.group, 'heart', tmp, 0.9); }
  sfx('heart'); track('meal-' + m.id);
  toast(`${m.emoji} ${m.id === 'tea' ? m.name : m.name + 'の じかん'}だよ！<br><small>${MEAL_LINES[m.id].poko}</small><br>みんなと なかよし ♥ +${b}`, 5200);
  questEvent('meal', m.id);
  save();
}

const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
function enterHome() {
  if (place === 'in' || S.home.stage < 1) return;
  place = 'in'; inKind = 'home'; doorCool = 1.2;
  room.group.visible = true;
  world.homeLabelBuild.visible = world.homeLabelMine.visible = false;
  player.root.position.set(OFF2 + room.spawn.x, 0, room.spawn.z);
  player.root.rotation.y = Math.PI;
  moveTarget = null; talkOnArrive = null; marker.visible = false;
  syncNpcs(true); placeGuests();
  yaw = 0; appliedHour = -1; applySky(gameHour());
  camPos.set(OFF2, 9, room.spawn.z + 12); camLook.set(OFF2, 1, 0);
  sfx('open');
  track('home-enter');
  if (!S.seenHome) { S.seenHome = true; toast('わたしの おうちだよ 🏠<br>「おへやを かざる」で かぐを ならべられるよ', 5200); }
  updateQuestHud();
}
function exitHome() {
  if (place === 'out') return;
  place = 'out'; doorCool = 1.2;
  room.group.visible = false;
  const d = world.homeDoorPos(S.home.stage);
  player.root.position.set(d.x, 0, d.z + 1.8);
  player.root.rotation.y = 0;
  moveTarget = null; marker.visible = false;
  for (const id of ORDER) { const P = npcs[id]; if (P.root.position.x > 300) { const h = HOMES[id]; P.home.set(h[0], h[1]); P.root.position.set(h[0], 0, h[1]); P.target = null; P.pose = 'stand'; P.skey = ''; } }
  syncNpcs(true);
  appliedHour = -1; applySky(gameHour());
  camPos.set(player.root.position.x, 8, player.root.position.z + 12); camLook.copy(player.root.position);
  sfx('open');
  updateQuestHud();
}
function exitAny() { if (inKind === 'home') exitHome(); else exitHouse(); }
// しょうたいした ともだちを おうちの なかに ならべる
function placeGuests() {
  const ids = S.home.guests.filter(id => npcs[id]), b = room.bounds, today = todayKey();
  ids.forEach((id, k) => {
    const P = npcs[id];
    let x = (k - (ids.length - 1) / 2) * 2.4, z = b.z0 + (b.z1 - b.z0) * 0.38;
    for (let t = 0; t < 30 && homeObs.some(o => Math.hypot(o.x - OFF2 - x, o.z - z) < o.r + 0.9); t++) { x = b.x0 + 1 + Math.random() * (b.x1 - b.x0 - 2); z = b.z0 + 1 + Math.random() * (b.z1 - b.z0 - 3); }
    P.home.set(OFF2 + x, z); P.root.position.set(OFF2 + x, 0, z); P.root.rotation.y = 0; P.target = null; P.wait = 1 + Math.random() * 2; P.pose = 'stand'; P.schedPose = null; P.still = false; P.leaving = false; P.root.visible = true;
    if (S.home.visit[id] !== today) {
      S.home.visit[id] = today; S.friend[id] = Math.min(MAX_PTS, (S.friend[id] || 0) + 3);
      setTimeout(() => { if (place === 'in' && inKind === 'home') { tmp.set(OFF2 + x, 1.8, z); spawnFx(world.group, 'heart', tmp, 0.9); toast(`${CHARS[id].name}が あそびに きているよ 💕<br>なかよし ♥ +3`, 3200); sfx('heart'); } }, 700 + k * 500);
    }
  });
}

// ---------- きせつ ----------
function autoEvent() {
  const d = new Date(), m = d.getMonth() + 1, day = d.getDate();
  if (m === 1 && day <= 7) return 'newyear';
  if (m === 7 && day <= 10) return 'tanabata';
  if (m === 8 && day >= 12 && day <= 16) return 'obon';
  if ((m === 11 && day >= 20) || (m === 12 && day <= 25)) return 'xmas';
  if (m === 12) return 'nenmatsu';   // クリスマスの あと 〜 おおみそか
  if (m === 1 || m === 2) return 'snow';
  if ((m === 9 && day >= 20) || m === 10 || m === 11) return 'autumn';
  return 'none';
}
// とくべつな ひ (11/29 いい にくきゅうの ひ・12/22 とうじ・12/24-25 イブ・12/28-31 おおみそか)。せっていで ためせる
function autoSpecial() {
  const d = new Date(), m = d.getMonth() + 1, day = d.getDate();
  if (m === 11 && day === 29) return 'nikukyu';
  if (m === 12 && day === 22) return 'toji';
  if (m === 12 && (day === 24 || day === 25)) return 'eve';
  if (m === 12 && day === 31) return 'omisoka';
  if (m === 12 && day >= 28) return 'yearend';
  if (m === 1 && day <= 3) return 'ganjitsu';
  if (m === 1 && day === 7) return 'nanakusa';
  return 'none';
}
function specialDay() {
  const e = (S && S.settings.special) || 'auto';
  return e === 'auto' ? autoSpecial() : e === 'none' ? 'none' : e;
}
const SPECIAL_NAMES = { nikukyu: '🐾 いい にくきゅうの ひ', toji: '🍊 とうじ', eve: '🎄 クリスマス イブ', yearend: '🔔 としの せ', omisoka: '🔔 おおみそか', ganjitsu: '🎍 あけまして おめでとう', nanakusa: '🌿 ななくさの ひ' };
function currentEvent() {
  const e = S.settings.event || 'auto';
  return e === 'auto' ? autoEvent() : e;
}
const EVENT_NAMES = { none: '', tanabata: '七夕', obon: 'お盆', snow: '初雪', newyear: 'お正月', nenmatsu: 'ねんまつ', autumn: 'もみじの きせつ', xmas: 'クリスマス' };
function applyEvent() {
  world.setSeason(currentEvent());
  for (const id of ORDER) if (npcs[id]) setSanta(npcs[id], currentEvent() === 'xmas');   // サンタの かっこう
  const winter = ['nenmatsu', 'newyear', 'snow'].includes(currentEvent());
  for (const id of Object.keys(WINTER_SCARF)) if (npcs[id]) npcs[id].winterScarf.visible = winter;   // ふゆの マフラー
  if (S && S.created) syncTree();
}

// ---------- ねる（ポコが となりに きて いっしょに ごろん）----------
function startSleep() {
  if (mode !== 'play' || sleeping) return;
  sleeping = true; sleepT = 0; sleepFx = 0; moveTarget = null; marker.visible = false; talkOnArrive = null;
  const hNow = gameHour(), awake = [];
  for (const id of ['poko', 'mei']) {
    const P = npcs[id]; P.joined = false; P.target = null;
    if (whereIs(id, hNow) !== 'sleep') { awake.push(id); if (place === 'out' && !P.root.visible) { P.root.position.set(HOMES[id][0], 0, HOMES[id][1]); P.root.visible = true; P.leaving = false; } }
  }
  toast(awake.length ? 'ぐっすり… 💤<br>ポコが きてくれるかな？' : 'ぐっすり… 💤<br><small>ポコと メイは もう ねているよ</small>', 3000);
  $('btnWake').classList.remove('hidden');
}
function wakeUp() {
  if (!sleeping) return;
  const joined = ['poko', 'mei'].filter(id => npcs[id].joined);
  sleeping = false; idle = 0;
  $('btnWake').classList.add('hidden');
  player.lie = 0;
  for (const id of ['poko', 'mei']) { npcs[id].pose = 'stand'; npcs[id].joined = false; }
  if (sleepT > 4) {
    for (const id of joined) S.friend[id] = Math.min(MAX_PTS, (S.friend[id] || 0) + 2);
    if (joined.includes('poko')) questEvent('nap');
    if (joined.length) {
      sfx('heart');
      const line = joined.includes('poko') ? 'ポコ「ふわぁ…おはようなの…」' : 'メイ「…ね、ねてないわよ！」';
      toast(line + '<br>' + joined.map(id => CHARS[id].name).join('と') + 'と なかよし ♥ +2', 3600);
      for (const id of joined) { tmp.copy(npcs[id].root.position); tmp.y += 1.6; spawnFx(world.group, 'heart', tmp, 0.9); }
    } else toast('おはよう！ ☀', 1600);
  }
  save();
}
$('btnWake').onclick = () => { touchIdle(); };
function refreshSoundBtn() { $('btnSound').textContent = S.settings.sound === false ? '🔇' : '🔊'; }
$('btnSound').onclick = () => {
  initAudio();
  S.settings.sound = S.settings.sound === false;
  setSound(S.settings.sound); refreshSoundBtn(); save();
  if (S.settings.sound) setTimeout(() => sfx('heart'), 150);
  toast(S.settings.sound ? '🔊 おとを だすよ<br><small>きこえない ときは スマホの マナーモードや おんりょうを かくにんしてね</small>' : '🔇 おとを けしたよ', 3600);
};

// ---------- おみせ ----------
let shopTab = 'food', shopBusy = false, enterKind = null;
$('btnEnter').onclick = () => { if (enterKind === 'shop') openShop(); else if (enterKind === 'house') enterHouse(); else if (enterKind === 'home') enterHome(); else if (enterKind === 'out') exitAny(); sfx('tap'); };
function refreshPlayerModel() {
  const p = player.root.position.clone(), ry = player.root.rotation.y;
  world.group.remove(player.root);
  player = makeAvatar(S.avatar);
  player.root.position.copy(p); player.root.rotation.y = ry;
  world.group.add(player.root);
}
function openShop() {
  if (mode !== 'play') return;
  track('shop');
  if (sleeping) wakeUp();
  mode = 'shop'; shopTab = 'food';
  moveTarget = null; marker.visible = false; talkOnArrive = null;
  $('hud').classList.add('hidden'); $('btnTalk').classList.add('hidden');
  $('shop').classList.remove('hidden');
  $('shopFace').src = portraits.pon;
  $('shopMsg').textContent = 'いらっしゃいませぽん！ おはなで おかいもの できるぽん 🌼';
  sfx('open'); rebuildPreview(); renderShop();
}
function closeShop() {
  if (mode !== 'shop') return;
  mode = 'play'; doorCool = 1.5;
  $('shop').classList.add('hidden'); $('hud').classList.remove('hidden');
  refreshPlayerModel();
  player.root.position.set(world.shopDoor.x + 0.6, 0, world.shopDoor.z + 1.8);
  player.root.rotation.y = Math.PI;
  $('flowerCount').textContent = '🌼 ' + S.flowers;
  camera.clearViewOffset(); shift.x = shift.y = 0;
  save();
}
const SLOT_KEY = { hat: 'hat', neck: 'neck', body: 'body' };
function renderShop() {
  $('shopFlowers').textContent = '🌼 ' + S.flowers;
  for (const b of document.querySelectorAll('#shop .tabs button')) b.classList.toggle('on', b.dataset.tab === shopTab);
  const box = $('shopList'); box.innerHTML = '';
  if (shopTab === 'food') {
    for (const f of FOODS) {
      const d = document.createElement('div'); d.className = 'item';
      const can = S.flowers >= f.price;
      d.innerHTML = `<span class="e">${f.emoji}</span><div class="n">${f.name}<small>🌼 ${f.price}</small></div>`;
      const wrap = document.createElement('div'); wrap.className = 'btns';
      const b = document.createElement('button'); b.textContent = 'たべる'; if (!can) b.classList.add('dis');
      b.onclick = () => eatFood(f, false);
      const b2 = document.createElement('button'); b2.textContent = 'もちかえる'; b2.className = 'alt'; if (!can) b2.classList.add('dis');
      b2.onclick = () => eatFood(f, true);
      wrap.append(b, b2); d.appendChild(wrap); box.appendChild(d);
    }
  } else if (shopTab === 'ingr') {
    shopHead(box, '🥚 しょくざい（おりょうりの ざいりょう）');
    const pan = ensureCook(S).pantry;
    for (const [id, g] of Object.entries(INGR)) shopRow(box, g.emoji, g.name, `🌼 ${g.price}${pan[id] ? `　もっている ×${pan[id]}` : ''}${g.note ? '<br>' + g.note : ''}`, 'かう', () => buyIngr(id), S.flowers < g.price);
    const tip = document.createElement('p'); tip.className = 'fine2'; tip.textContent = 'おうちに どうぐ（バーナーなど）を ならべて「りょうりする」で つくれるよ。やさいは はたけで そだてたものも つかえるぽん！'; box.appendChild(tip);
  } else if (shopTab === 'tool') {
    for (const r of RODS) {
      const d = document.createElement('div'); d.className = 'item';
      const have = S.rod >= r.id;
      d.innerHTML = `<span class="e">${r.emoji}</span><div class="n">${r.name}<small>${have ? (S.rod === r.id ? 'いま つかっている' : 'もっている') : '🌼 ' + r.price}　${r.desc}</small></div>`;
      const b = document.createElement('button');
      if (have) { b.textContent = S.rod === r.id ? 'つかってる' : 'もっている'; b.classList.add('on'); }
      else { b.textContent = 'かう'; if (S.flowers < r.price) b.classList.add('dis'); b.onclick = () => buyRod(r); }
      d.appendChild(b); box.appendChild(d);
    }
    shopHead(box, '🌱 たね（にしの はたけで そだてよう）');
    for (const id of CROP_IDS) {
      const c = CROPS[id], have = S.farm.seeds[id] || 0;
      if (c.season && !c.season.includes(currentEvent()) && !have) continue;
      shopRow(box, c.emoji, `${c.name}の たね`, `🌼 ${c.seed}　${c.note}${have ? `　もっている ×${have}` : ''}`, 'かう', () => buySeed(c), S.flowers < c.seed);
    }
    const tip = document.createElement('p'); tip.className = 'fine2'; tip.textContent = 'つりざおを かうと、ため池・みずうみ・うみの そばで「つり」が できるよ。さかなは ここで うれるよ。'; box.appendChild(tip);
  } else if (shopTab === 'home') {
    renderHomeShop(box);
  } else if (shopTab === 'sell') {
    const rows = [
      ...Object.entries(S.fish).filter(([, n]) => n > 0).map(([id, n]) => ({ kind: 'fish', id, n, f: FISH_BY_ID[id], price: FISH_BY_ID[id].price })),
      ...CROP_IDS.filter(id => (S.inv[id] || 0) > 0).map(id => ({ kind: 'crop', id, n: S.inv[id], f: CROPS[id], price: CROPS[id].price })),
    ];
    if (!rows.length) { const e = document.createElement('p'); e.className = 'fine2'; e.textContent = 'うれる ものが ないよ。つりや はたけで あつめてこよう！'; box.appendChild(e); }
    else {
      const total = rows.reduce((a2, r) => a2 + r.price * r.n, 0);
      const all = document.createElement('div'); all.className = 'item';
      all.innerHTML = `<span class="e">💰</span><div class="n">ぜんぶ うる<small>🌼 ${total}</small></div>`;
      const ab = document.createElement('button'); ab.textContent = 'ぜんぶ うる'; ab.onclick = () => sellItem(null);
      all.appendChild(ab); box.appendChild(all);
      for (const r of rows) {
        const d = document.createElement('div'); d.className = 'item';
        d.innerHTML = `<span class="e">${r.kind === 'fish' ? fishIcon(r.f) : r.f.emoji}</span><div class="n">${r.f.name} ×${r.n}<small>1こ 🌼 ${r.price}</small></div>`;
        const b = document.createElement('button'); b.textContent = 'うる'; b.onclick = () => sellItem(r);
        d.appendChild(b); box.appendChild(d);
      }
    }
  } else {
    const evNow = currentEvent(), seasonOn = SEASON_FIRE.includes(evNow), xmasOn = evNow === 'xmas';
    let seasonHead = false, xmasHead = false;
    for (const c of [...CLOTHES.filter(x => !x.season), ...CLOTHES.filter(x => x.season === true), ...CLOTHES.filter(x => x.season === 'xmas')]) {
      if (c.quest && !S.owned.includes(c.id)) continue;
      if (c.season && !(c.season === 'xmas' ? xmasOn : seasonOn) && !S.owned.includes(c.id)) continue;
      if (c.season === 'xmas') { if (!xmasHead) { xmasHead = true; shopHead(box, '🎄 クリスマスの コーデ'); } }
      else if (c.season && !seasonHead) { seasonHead = true; shopHead(box, '🍁 あき・ふゆの コーデ'); }
      const d = document.createElement('div'); d.className = 'item';
      const own = S.owned.includes(c.id), worn = S.avatar[SLOT_KEY[c.slot]] === c.id;
      d.innerHTML = `<span class="e">${c.emoji}</span><div class="n">${c.name}<small>${own ? 'もっている' : '🌼 ' + c.price}</small></div>`;
      const b = document.createElement('button');
      if (!own) { b.textContent = 'かう'; if (S.flowers < c.price) b.classList.add('dis'); }
      else if (worn) { b.textContent = 'ぬぐ'; b.classList.add('on'); }
      else b.textContent = 'きる';
      b.onclick = () => clothesAction(c);
      d.appendChild(b); box.appendChild(d);
    }
    const none = document.createElement('div'); none.className = 'item';
    none.innerHTML = '<span class="e">✨</span><div class="n">ぜんぶ ぬぐ</div>';
    const nb = document.createElement('button'); nb.textContent = 'ぬぐ';
    nb.onclick = () => { S.avatar.hat = S.avatar.neck = S.avatar.body = null; sfx('tap'); rebuildPreview(); renderShop(); };
    none.appendChild(nb); box.appendChild(none);
  }
}
function shopHead(box, t) { const h = document.createElement('div'); h.className = 'shop-h'; h.textContent = t; box.appendChild(h); }
function shopRow(box, emoji, name, sub, btnText, onClick, dis, on) {
  const d = document.createElement('div'); d.className = 'item';
  d.innerHTML = `<span class="e">${emoji}</span><div class="n">${name}<small>${sub}</small></div>`;
  const b = document.createElement('button'); b.textContent = btnText;
  if (dis) b.classList.add('dis'); if (on) b.classList.add('on');
  if (onClick) b.onclick = onClick;
  d.appendChild(b); box.appendChild(d);
}
function renderHomeShop(box) {
  const h = S.home, next = STAGES[h.stage + 1];
  shopHead(box, '🏠 おうちを たてる');
  if (next) shopRow(box, next.emoji, next.name, `🌼 ${next.price}　${next.desc}`, 'たてる', () => buildStage(next), S.flowers < next.price);
  else shopRow(box, '🏡', 'いちばん おおきな おうち', 'ありがとうぽん！ かぐで かざってね', 'たてた', null, false, true);
  if (h.stage === 0) { const n = document.createElement('p'); n.className = 'fine2'; n.textContent = 'しまの にしの「くらしの はま」に たつよ。たてると かぐも ならべられるぽん'; box.appendChild(n); }
  shopHead(box, '🛋 かぐ');
  for (const f of FURN) {
    const have = h.have[f.id] || 0;
    const lock = furnLocked(f);
    shopRow(box, f.emoji, f.name, lock ? `${STAGES[f.minStage].name}から つかえるよ` : `🌼 ${f.price}${have ? `　もっている ×${have}` : ''}`, 'かう', () => buyFurn(f), lock || S.flowers < f.price);
  }
  shopHead(box, '🎨 かべがみ・ゆか');
  for (const st of STYLES) {
    if (!st.price) continue;
    const own = h.styles.includes(st.id);
    shopRow(box, '🎨', st.name, own ? 'もっている' : `🌼 ${st.price}`, own ? 'もっている' : 'かう', own ? null : () => buyStyle(st), !own && S.flowers < st.price, own);
  }
}
function buildStage(st) {
  const h = S.home;
  if (h.stage + 1 !== st.id) return;
  if (S.flowers < st.price) { $('shopMsg').textContent = 'おはなが たりないぽん… ためてから また きてほしいぽん'; sfx('tap'); return; }
  S.flowers -= st.price; h.stage = st.id;
  for (const [id, n] of Object.entries(st.give)) h.have[id] = (h.have[id] || 0) + n;
  applyHome(); sfx('heart'); track('home-build-' + st.id); questEvent('build', st.id);
  addDiary(`${st.name}を たてた。にしの くらしの はまが わたしの おうちに なった。`);
  const names = Object.entries(st.give).map(([id, n]) => `${FURN_BY_ID[id].name}×${n}`).join('、');
  $('shopMsg').textContent = `${st.emoji} ${st.name}、できあがりぽん！ ${names} は おまけぽん。にしの はまで まってるぽん！`;
  $('flowerCount').textContent = '🌼 ' + S.flowers;
  save(); renderShop();
}
function buyIngr(id) {
  const g = INGR[id];
  if (S.flowers < g.price) { $('shopMsg').textContent = 'おはなが たりないぽん…'; sfx('tap'); return; }
  S.flowers -= g.price; const pan = ensureCook(S).pantry; pan[id] = (pan[id] || 0) + 1; sfx('pick');
  $('shopMsg').textContent = id === 'cupnoodle' ? `${g.emoji} ポコキン笹味、まいどありぽん！ ポンの じまんの ラーメンだぽん。おゆを そそげば できあがりぽん！` : `${g.emoji} ${g.name}、まいどありぽん！`;
  $('flowerCount').textContent = '🌼 ' + S.flowers; save(); renderShop();
}
function furnLocked(f) { return f.minStage && S.home.stage < f.minStage; }
function buyFurn(f) {
  if (furnLocked(f)) { $('shopMsg').textContent = `${f.name}は ${STAGES[f.minStage].name}から ならべられるぽん。おうちを おおきく してからだぽん`; sfx('tap'); return; }
  if (S.flowers < f.price) { $('shopMsg').textContent = 'おはなが たりないぽん…'; sfx('tap'); return; }
  S.flowers -= f.price; S.home.have[f.id] = (S.home.have[f.id] || 0) + 1; sfx('pick');
  $('shopMsg').textContent = `${f.emoji} ${f.name}、まいどありぽん！ ${S.home.stage ? 'おうちで「かざる」から ならべるぽん' : 'おうちを たてたら ならべられるぽん'}`;
  save(); renderShop();
}
function buyStyle(st) {
  if (S.flowers < st.price) { $('shopMsg').textContent = 'おはなが たりないぽん…'; sfx('tap'); return; }
  S.flowers -= st.price; S.home.styles.push(st.id); sfx('pick');
  $('shopMsg').textContent = `🎨 ${st.name}、まいどありぽん！ おうちの「かざる」から はりかえられるぽん`;
  save(); renderShop();
}
function buyRod(r) {
  if (S.flowers < r.price) { $('shopMsg').textContent = 'おはなが たりないぽん… 🌼を あつめてきてほしいぽん'; sfx('tap'); return; }
  S.flowers -= r.price; S.rod = Math.max(S.rod, r.id); sfx('heart'); questEvent('buyrod');
  $('shopMsg').textContent = `${r.emoji} ${r.name}、まいどありぽん！ みずべに 立って「つりを する」を おすぽん！`;
  addDiary(`${r.name}を かった。`);
  save(); renderShop();
}
function buySeed(c) {
  if (S.flowers < c.seed) { $('shopMsg').textContent = 'おはなが たりないぽん…'; sfx('tap'); return; }
  S.flowers -= c.seed; S.farm.seeds[c.id] = (S.farm.seeds[c.id] || 0) + 1; sfx('pick');
  $('shopMsg').textContent = `${c.emoji} ${c.name}の たね、まいどありぽん！ にしの はたけに まくぽん`;
  $('flowerCount').textContent = '🌼 ' + S.flowers; save(); renderShop();
}
// r = {kind,id} を 1こ / null = ぜんぶ
function sellItem(r) {
  let sum = 0;
  for (const [fid, n] of Object.entries(S.fish)) { if ((r && (r.kind !== 'fish' || fid !== r.id)) || n <= 0) continue; sum += FISH_BY_ID[fid].price * (r ? 1 : n); S.fish[fid] -= r ? 1 : n; }
  for (const id of CROP_IDS) { const n = S.inv[id] || 0; if ((r && (r.kind !== 'crop' || id !== r.id)) || n <= 0) continue; sum += CROPS[id].price * (r ? 1 : n); S.inv[id] -= r ? 1 : n; }
  if (!sum) return;
  S.flowers += sum; sfx('pick');
  $('shopMsg').textContent = `💰 🌼 ${sum} で かいとったぽん！ まいどありぽん！`;
  $('flowerCount').textContent = '🌼 ' + S.flowers;
  save(); renderShop();
}
function eatFood(f, takeout) {
  if (S.flowers < f.price) { $('shopMsg').textContent = 'おはなが たりないぽん… 🌼を あつめてきてほしいぽん'; sfx('tap'); return; }
  S.flowers -= f.price; sfx('pick'); questEvent('buy', f.id);
  if (takeout) {
    S.food[f.id] = (S.food[f.id] || 0) + 1;
    $('shopMsg').textContent = `${f.emoji} ${f.name}を もちかえりに したよ。ともだちへの プレゼントに できるよ！　まいどありぽん！`;
    save(); renderShop(); return;
  }
  // いっしょに たべる ともだち
  const pals = ORDER.filter(i => i !== 'haru');
  const pal = pals[Math.floor(Math.random() * pals.length)];
  S.friend[pal] = Math.min(MAX_PTS, (S.friend[pal] || 0) + 2);
  $('shopMsg').textContent = `${f.emoji} ${f.line}　${CHARS[pal].name}も ひとくち！ ♥　まいどありぽん！`;
  if (prevAvatar) { prevAvatar.cheer = 1.6; for (let i = 0; i < 3; i++) { tmp.set((Math.random() - 0.5) * 1.6, 3.4 + Math.random(), 0.5); spawnFx(prevScene, 'heart', tmp, 0.7); } }
  speak(f.line, 1.3);
  save(); renderShop();
}
function clothesAction(c) {
  const key = SLOT_KEY[c.slot];
  if (!S.owned.includes(c.id)) {
    if (S.flowers < c.price) { $('shopMsg').textContent = 'おはなが たりないよ… 🌼を あつめてきてね'; sfx('tap'); return; }
    S.flowers -= c.price; S.owned.push(c.id); S.avatar[key] = c.id; sfx('heart');
    $('shopMsg').textContent = `${c.emoji} ${c.name}、まいどありぽん！ とっても にあってるぽん！`;
  } else if (S.avatar[key] === c.id) { S.avatar[key] = null; sfx('tap'); $('shopMsg').textContent = `${c.name}を ぬいだよ`; }
  else { S.avatar[key] = c.id; sfx('pick'); $('shopMsg').textContent = `${c.emoji} ${c.name}を きたよ！`; }
  if (prevAvatar) prevAvatar.cheer = 1.2;
  if (S.avatar.hat) questEvent('wear');
  rebuildPreview(); save(); renderShop();
}
for (const b of document.querySelectorAll('#shop .tabs button')) b.onclick = () => { shopTab = b.dataset.tab; sfx('tap'); renderShop(); };
$('shopBack').onclick = () => { sfx('tap'); closeShop(); };

// ---------- ゲーム状態 ----------
let mode = 'title'; // title creator play chat menu theater
let nearNpc = null;
let chatNpc = null;
let clock = 0;
let haruTimer = 0;
const tmp = new THREE.Vector3();

function updatePlayer(dt) {
  if (sleeping) {
    sleepT += dt; sleepFx -= dt;
    animate(player, dt, { t: clock, walk: false, pose: 'sleep' });
    if (sleepFx <= 0) { sleepFx = 2.2; tmp.copy(player.root.position); tmp.y += 1.8; spawnFx(world.group, 'zzz', tmp, 0.8); }
    return;
  }
  let ix = 0, iz = 0;
  if (keys['a'] || keys['arrowleft']) ix -= 1;
  if (keys['d'] || keys['arrowright']) ix += 1;
  if (keys['w'] || keys['arrowup']) iz -= 1;
  if (keys['s'] || keys['arrowdown']) iz += 1;
  if (joy.active) { ix = joy.x; iz = joy.y; }
  const mag = Math.min(1, Math.hypot(ix, iz));
  let moving = false, speed = 6.6;
  const pos = player.root.position;
  if (mag > 0.12 && mode === 'play') {
    idle = 0;
    moveTarget = null; talkOnArrive = null; marker.visible = false;
    // カメラ向き基準
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    const dx = ix * cy + iz * sy, dz = -ix * sy + iz * cy; // camera right / back
    const len = Math.hypot(dx, dz) || 1;
    pos.x += dx / len * speed * mag * dt; pos.z += dz / len * speed * mag * dt;
    faceDir(player, dx, dz, dt, 14);
    moving = true;
  } else if (moveTarget && mode === 'play') {
    const dx = moveTarget.x - pos.x, dz = moveTarget.y - pos.z;
    const d = Math.hypot(dx, dz);
    const stop = talkOnArrive ? 2.3 : 0.2;
    if (d > stop) {
      const stepLen = Math.min(speed * dt, d - stop + 0.01);
      pos.x += dx / d * stepLen; pos.z += dz / d * stepLen;
      faceDir(player, dx, dz, dt, 14);
      moving = true;
    } else {
      moveTarget = null; marker.visible = false;
      if (talkOnArrive) { const id = talkOnArrive; talkOnArrive = null; openChat(id); }
    }
  }
  collide(pos, 0.45);
  separate(player, Object.values(npcs), 0.5);
  updateFishBtn(pos);
  doorCool = Math.max(0, doorCool - dt);
  if (mode === 'play' && doorCool <= 0) {
    const hd = S.home.stage > 0 ? world.homeDoorPos(S.home.stage) : null;
    if (place === 'out' && Math.hypot(pos.x - world.door.x, pos.z - world.door.z) < 1.25) enterHouse();
    else if (place === 'out' && hd && Math.hypot(pos.x - hd.x, pos.z - hd.z) < 1.4) enterHome();
    else if (place === 'in' && inKind === 'sei' && pos.z > interior.exit.z && Math.abs(pos.x - OFF) < 1.7) exitHouse();
    else if (place === 'in' && inKind === 'home' && pos.z > room.exit.z && Math.abs(pos.x - OFF2) < 1.7) exitHome();
  }
  if (place === 'out') {
    doorLabel.visible = Math.hypot(pos.x - world.door.x, pos.z - world.door.z) < 14;
    world.shopLabel.visible = Math.hypot(pos.x - world.shopDoor.x, pos.z - world.shopDoor.z) < 14;
    const nearHome = Math.hypot(pos.x - HOME_PLOT.x, pos.z - HOME_PLOT.z) < 16;
    world.homeLabelBuild.visible = nearHome && S.home.stage === 0; world.homeLabelMine.visible = nearHome && S.home.stage > 0;
    world.farm.label.visible = Math.hypot(pos.x - FARM.x, pos.z - FARM.z) < 14;
    if (mode === 'play' && doorCool <= 0 && Math.hypot(pos.x - world.shopDoor.x, pos.z - world.shopDoor.z) < 1.3) openShop();
  }
  if (moving) idle = 0;
  animate(player, dt, { t: clock, walk: moving, speed: 1 });
  marker.scale.setScalar(1 + Math.sin(clock * 6) * 0.1);
  // あつめもの / おねがいの ばしょ
  if (place === 'out') {
    for (const it of world.items) {
      if (it.mesh.visible && Math.hypot(pos.x - it.x, pos.z - it.z) < 1.2) {
        if (it.kind === 'xgift') { openGiftBox(it); continue; }
        it.mesh.visible = false; it.back = 150;
        S.inv[it.kind] = (S.inv[it.kind] || 0) + 1;
        sfx('pick'); tmp.set(it.x, 1.2, it.z); spawnFx(world.group, 'star', tmp, 0.7);
        const def = ITEMS[it.kind];
        toast(`${def.emoji} ${def.name}を ひろったよ！（${S.inv[it.kind]}こ）`, 1600);
        updateQuestHud();
        if (QS().some(q => qStatus(q) === 'ready' && q.type === 'collect' && q.item === it.kind)) { refreshMarkers(); }
        save();
      }
    }
    checkVisits(pos);
  }
  // おはな
  if (place === 'out') for (const f of world.flowers) {
    if (f.mesh.visible && Math.hypot(pos.x - f.x, pos.z - f.z) < 1.1) {
      f.mesh.visible = false; f.back = 150;
      S.flowers++; $('flowerCount').textContent = '🌼 ' + S.flowers;
      sfx('pick'); if (QS().some(q => q.item === 'flower')) refreshMarkers();
      tmp.set(f.x, 1.2, f.z); spawnFx(world.group, 'star', tmp, 0.7);
      if (S.flowers === 1) toast('おはなを ひろったよ！<br>ともだちに あげると よろこぶよ 🌼');
    }
  }
}

// あるきまわる はんいを ひろげて、しまの いろんな ばしょで ともだちに あえるように
const WANDER_R = { rin: 6, pa: 8, ku: 6, nami: 7, kuro: 4.5, poko: 5, mei: 5, chao: 5 };
function updateNpcs(dt) {
  const ppos = player.root.position;
  const prevNear = nearNpc;
  nearNpc = null;
  let nd = 4.2;
  for (const id of ORDER) {
    const P = npcs[id];
    if (!P.root.visible) continue;
    const pos = P.root.position;
    const talking = chatNpc === id;
    let moving = false;
    const dp = Math.hypot(ppos.x - pos.x, ppos.z - pos.z);
    const inOwnHome = place === 'in' && inKind === 'home'; // じぶんの おうちでは しょうたいした ともだちだけ いっしょに ねる
    if (P.schedPose === 'sleep') { // ベッドで ぐっすり
      P.pose = 'sleep'; P.lieDir = 1;
      P.sleepFx = (P.sleepFx || 0) - dt;
      if (P.sleepFx <= 0) { P.sleepFx = 3 + Math.random() * 2; tmp.copy(pos); tmp.y += 1.6; spawnFx(world.group, 'zzz', tmp, 0.7); }
      animate(P, dt, { t: clock, walk: false, speed: 0.9, pose: 'sleep' });
      continue;
    }
    const buddy = sleeping && (id === 'poko' || id === 'mei') && mode === 'play' && P.root.visible && !P.schedPose && (!inOwnHome || S.home.guests.includes(id));
    if (!buddy && P.pose === 'sleep' && id !== 'haru') P.pose = 'stand';
    if (buddy) {
      const side = id === 'poko' ? 1 : -1, delay = id === 'poko' ? 2.5 : 8;
      if (sleepT > delay) {
        const ry = player.root.rotation.y, off = side * (id === 'poko' ? 1.15 : 1.35);
        const tx = ppos.x + Math.sin(ry) * off, tz = ppos.z + Math.cos(ry) * off;
        let dx = tx - pos.x, dz = tz - pos.z, d = Math.hypot(dx, dz);
        if (d > 30) { pos.x = tx; pos.z = tz; dx = dz = 0; d = 0; }
        if (d > 0.25) {
          const sp = Math.min(d, 3.4 * dt); pos.x += dx / d * sp; pos.z += dz / d * sp; faceDir(P, dx, dz, dt, 10); moving = true; P.pose = 'stand';
        } else {
          P.pose = 'sleep'; P.lieDir = 1; P.root.rotation.y += (ry - P.root.rotation.y) * Math.min(1, dt * 6);
          P.sleepFx = (P.sleepFx || 0) - dt;
          if (P.sleepFx <= 0) { P.sleepFx = 2.8 + Math.random(); tmp.copy(pos); tmp.y += 1.4; spawnFx(world.group, Math.random() < 0.5 ? 'zzz' : 'heart', tmp, 0.7); }
          if (!P.joined) { P.joined = true; P.sleepFx = 0.5; toast(id === 'poko' ? 'ポコが となりに きたよ 🐼💤' : 'メイも きたよ…「べ、べつに ねむいだけよ」', 2600); sfx('recv'); }
        }
      }
      animate(P, dt, { t: clock, walk: moving, speed: 0.9, pose: P.pose || 'stand' });
      if (!P.joinedEver) P.joinedEver = false;
      continue;
    }
    if (id === 'haru') { updateHaru(dt, P); }
    else if (talking || (mode === 'play' && dp < 2.6)) {
      faceDir(P, ppos.x - pos.x, ppos.z - pos.z, dt, 8);
    } else if (P.leaving && mode === 'play') { // おうちに かえる
      const d0 = DOOR_OUT(), dx = d0.x - pos.x, dz = d0.z - pos.z, d = Math.hypot(dx, dz);
      P.leaveT = (P.leaveT || 0) + dt;
      if (d < 2.3 || P.leaveT > 9) hideNpc(P);
      else { const sp = 2.4 * dt; pos.x += dx / d * sp; pos.z += dz / d * sp; faceDir(P, dx, dz, dt, 8); moving = true; }
    } else if (mode === 'play' || mode === 'title' || mode === 'creator') {
      P.wait -= dt;
      if (!P.target && P.wait <= 0 && !P.still) {
        const a = Math.random() * 6.28, r = Math.random() * (place === 'in' && inKind === 'home' && P.root.position.x > 300 ? 2.0 : place === 'in' && inKind === 'sei' && HOUSE_NPC.includes(id) ? 1.2 : id === 'pon' ? 1.0 : id === 'sei' ? 1.5 : (WANDER_R[id] || 3.5));
        if (place === 'out' && FIRE_GUESTS.includes(id) && P.root.position.x < 300 && (xmasTime() || fireTime())) {
          const sp = xmasTime() ? world.xmasTree : world.campfire;
          const k = FIRE_GUESTS.indexOf(id), ga = k / FIRE_GUESTS.length * Math.PI * 2 + Math.random() * 0.4, gr = 2.6 + Math.random() * 0.9;
          P.target = new THREE.Vector2(sp.x + Math.cos(ga) * gr, sp.z + Math.sin(ga) * gr);
        } else P.target = new THREE.Vector2(P.home.x + Math.cos(a) * r, P.home.y + Math.sin(a) * r);
      }
      if (P.target) {
        const dx = P.target.x - pos.x, dz = P.target.y - pos.z, d = Math.hypot(dx, dz);
        if (d < 0.2) { P.target = null; P.wait = 2 + Math.random() * 5; }
        else { const sp = (id === 'chao' && chaoAI.mode === 'walk' ? 2.8 : 1.4) * dt; pos.x += dx / d * sp; pos.z += dz / d * sp; faceDir(P, dx, dz, dt, 8); moving = true; }
      }
    }
    if (id !== 'haru' && !(id === 'chao' && chaoAI.mode !== 'idle')) {
      collide(pos, P.radius * 0.6, id === 'chao');
      separate(P, [player, ...Object.values(npcs)], P.radius * 0.7);
    }
    animate(P, dt, { t: clock, walk: moving, speed: 0.6, pose: id === 'haru' ? P.pose : 'stand', hop: talking && P.hop > 0, peck: id === 'chao' && chaoAI.mode === 'act' });
    if (P.hop > 0) P.hop -= dt;
    if (P.marks) for (const s of Object.values(P.marks)) if (s.visible) s.position.y = (P.headY + P.hr) * P.scale + 1.9 + Math.sin(clock * 3) * 0.12;
    const lim = id === prevNear ? 4.9 : 4.2;
    if (dp < Math.min(nd, lim) + (id === prevNear ? 0.6 : 0) && P.root.visible && mode === 'play') { nd = dp; nearNpc = id; }
  }
}

function updateHaru(dt, P) {
  // ハルは たまに あそびに くる (パターン: 現れる→空を飛ぶ→枝にとまる)
  const pos = P.root.position;
  const hv = P.hv || (P.hv = { ph: 0, mode: 'perch' });
  hv.ph += dt;
  const ppos = player.root.position;
  if (chatNpc === 'haru') {
    P.pose = 'stand';
    faceDir(P, ppos.x - pos.x, ppos.z - pos.z, dt, 8);
    return;
  }
  if (hv.mode === 'perch') {
    P.pose = 'stand';
    const hx = HOMES.haru[0], hz = HOMES.haru[1];
    pos.x += (hx - pos.x) * Math.min(1, dt * 3); pos.z += (hz - pos.z) * Math.min(1, dt * 3);
    pos.y += (0.9 - pos.y) * Math.min(1, dt * 3);
    faceDir(P, ppos.x - pos.x, ppos.z - pos.z, dt, 4);
    if (hv.ph > 14 + (P.id.length)) { hv.mode = 'fly'; hv.ph = 0; hv.a = Math.random() * 6.28; }
  } else {
    P.pose = 'fly';
    hv.a += dt * 0.9;
    const cx = HOMES.haru[0] - 3, cz = HOMES.haru[1] + 4;
    const tx = cx + Math.cos(hv.a) * 8, tz = cz + Math.sin(hv.a) * 6, ty = 3 + Math.sin(hv.ph * 2) * 0.7;
    const dx = tx - pos.x, dz = tz - pos.z;
    pos.x += dx * Math.min(1, dt * 2.5); pos.z += dz * Math.min(1, dt * 2.5); pos.y += (ty - pos.y) * Math.min(1, dt * 2);
    faceDir(P, dx, dz, dt, 6);
    if (hv.ph > 7) { hv.mode = 'perch'; hv.ph = 0; }
  }
}

// ---------- カメラ ----------
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
let titleAngle = 0;
function updateCamera(dt) {
  const aspect = camera.aspect;
  if (mode === 'title' || mode === 'creator' || mode === 'shop') {
    if (mode === 'shop') { // パネルで かくれない ぶんの がめんに、ぼうし・かたかざり まで ぜんぶ おさまる きょりに する
      const pr = $('shop').getBoundingClientRect(), side = pr.width < innerWidth * 0.9, tf = Math.tan(camera.fov * Math.PI / 360);
      const fy = side ? 1 : Math.max(0.2, 1 - pr.height / innerHeight), fx = side ? Math.max(0.3, 1 - pr.width / innerWidth) : 1;
      const d = Math.min(46, Math.max(8, 5.2 / (2 * tf * fy), 2.8 / (tf * camera.aspect * fx)));
      camera.position.set(0, 2.1, d); camera.lookAt(0, 1.9, 0); applyViewShift(dt); return;
    }
    if (mode === 'creator') {
      const land = $('creator').getBoundingClientRect().width < innerWidth * 0.9;
      if (land) { camera.position.set(0, 2.4, camera.aspect < 0.8 ? 11.5 : 9); camera.lookAt(0, 1.2, 0); applyViewShift(dt); return; }
      // たて がめん: フォームの うえの あきスペースに ぼうしまで おさまるように
      const ft = creatorTop(), tf = Math.tan(camera.fov * Math.PI / 360), fy = Math.max(0.2, ft / innerHeight);
      $('creator').style.setProperty('--formH', Math.round(innerHeight - ft + 14) + 'px');
      const d = Math.min(46, Math.max(8, 5.2 / (2 * tf * fy), 2.8 / (tf * camera.aspect)));
      camera.position.set(0, 2.1, d); camera.lookAt(0, 1.9, 0); applyViewShift(dt); return;
    }
    titleAngle += dt * 0.12;
    const cx = Math.sin(titleAngle) * 40, cz = Math.cos(titleAngle) * 40;
    camera.position.set(cx, 26, cz); camera.lookAt(0, 0.5, 0); return;
  }
  const pp = player.root.position;
  let desired, look;
  if (mode === 'fish' && fishing) {
    const ry = player.root.rotation.y, fx = Math.sin(ry), fz = Math.cos(ry);
    const dd = fishing.sp.dist;
    const sd = fishing.side || 1;
    desired = new THREE.Vector3(pp.x - fx * 6.2 + fz * 3.0 * sd, 7.0, pp.z - fz * 6.2 - fx * 3.0 * sd);
    look = new THREE.Vector3(pp.x + fx * dd * 0.6, 0.2, pp.z + fz * dd * 0.6);
    camPos.lerp(desired, Math.min(1, dt * 3)); camLook.lerp(look, Math.min(1, dt * 3));
    camera.position.copy(camPos); camera.lookAt(camLook);
    if (window.__poko && window.__poko.debugCam) { camera.position.set(...window.__poko.debugCam.pos); camera.lookAt(...window.__poko.debugCam.look); }
    applyViewShift(dt); return;
  }
  if (mode === 'deco') {
    const st = STAGES[S.home.stage], cz = (room.bounds.z0 + room.bounds.z1) / 2, W = innerWidth, pr = $('deco').getBoundingClientRect();
    const side = pr.width < W * 0.9, fx = side ? 1 - pr.width / W : 1, fy = side ? 1 : 1 - pr.height / innerHeight;
    const need = Math.max((st.hw + 1.2) / (Math.tan(25 * Math.PI / 180) * aspect * fx), (st.d1 - st.d0 + 3.4) / (Math.tan(25 * Math.PI / 180) * fy * 1.4));
    const dist = Math.max(8, need * 0.95);
    camPos.lerp(new THREE.Vector3(OFF2, dist * 0.82, cz + dist * 0.62), Math.min(1, dt * 4)); camLook.lerp(new THREE.Vector3(OFF2, 0.4, cz), Math.min(1, dt * 4));
    camera.position.copy(camPos); camera.lookAt(camLook);
    applyViewShift(dt); return;
  }
  if (mode === 'chat' && chatNpc) {
    const n = npcs[chatNpc].root.position;
    const mx = (pp.x + n.x) / 2, mz = (pp.z + n.z) / 2;
    const ang = Math.atan2(n.x - pp.x, n.z - pp.z);
    const side = chatSide;
    const sep = Math.hypot(n.x - pp.x, n.z - pp.z);
    const pw = $('chat').getBoundingClientRect().width;
    const frac = pw < innerWidth * 0.9 ? 1 - pw / innerWidth : 1;
    const hw = Math.tan(25 * Math.PI / 180) * aspect * frac;
    const dd = Math.min(18, Math.max(6.5, (sep / 2 + 1.6) / hw));
    desired = new THREE.Vector3(mx + Math.sin(side) * dd, 4.2, mz + Math.cos(side) * dd);
    look = new THREE.Vector3(mx, 1.0, mz);
    // 画面の下をチャットが覆うので 見せたいものを上に
    camPos.lerp(desired, Math.min(1, dt * 3)); camLook.lerp(look, Math.min(1, dt * 3));
    faceDir(player, n.x - pp.x, n.z - pp.z, dt, 6);
  } else {
    const inn = place === 'in';
    if (inn) yaw = Math.max(-0.6, Math.min(0.6, yaw));
    let dist = inn ? (aspect < 0.8 ? 18 : 12.5) : aspect < 0.8 ? 15.5 : 12.5, h = inn ? (aspect < 0.8 ? 13 : 9.5) : aspect < 0.8 ? 11 : 8.4;
    if (inn && inKind === 'home') { const c = STAGES[S.home.stage].cam; dist = c[0] * (aspect < 0.8 ? 1.3 : 1); h = c[1] * (aspect < 0.8 ? 1.3 : 1); }
    desired = new THREE.Vector3(pp.x + Math.sin(yaw) * dist, h, pp.z + Math.cos(yaw) * dist);
    look = new THREE.Vector3(pp.x, 1.2, pp.z);
    camPos.lerp(desired, Math.min(1, dt * 5)); camLook.lerp(look, Math.min(1, dt * 6));
  }
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  if (window.__poko && window.__poko.debugCam) { camera.position.set(...window.__poko.debugCam.pos); camera.lookAt(...window.__poko.debugCam.look); }
  applyViewShift(dt);
}
// チャットのパネルに かくれないよう、画面の中心を ずらす
const shift = { x: 0, y: 0 };
// アバターづくりの フォームの いちばん うえ (がめんの うえから なんピクセルか)
function creatorTop() {
  let top = innerHeight;
  for (const k of $('creator').children) { const r = k.getBoundingClientRect(); if (r.height > 0 && getComputedStyle(k).display !== 'none') top = Math.min(top, r.top); }
  return Math.max(120, top);
}
function applyViewShift(dt) {
  const W = innerWidth, H = innerHeight;
  let tx = 0, ty = 0;
  if (mode === 'chat' || mode === 'shop' || mode === 'deco') {
    const r = $(mode).getBoundingClientRect();
    if (r.width < W * 0.9) tx = r.width / 2; else ty = r.height / 2;
  } else if (mode === 'creator') {
    const r = $('creator').getBoundingClientRect();
    if (r.width < W * 0.9) tx = r.width / 2; else ty = (H - creatorTop()) / 2;
  }
  shift.x += (tx - shift.x) * Math.min(1, dt * 6); shift.y += (ty - shift.y) * Math.min(1, dt * 6);
  if (Math.abs(shift.x) + Math.abs(shift.y) > 0.5) camera.setViewOffset(W, H, shift.x, shift.y, W, H);
  else if (camera.view && camera.view.enabled) camera.clearViewOffset();
}

// ---------- ひょうじ ----------
let toastTimer = 0;
function toast(html, ms = 3200) {
  const t = $('toast');
  t.innerHTML = html; t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}
const hearts = n => '♥'.repeat(n) + '♡'.repeat(5 - n);

// ---------- チャット ----------
let chatSide = 0;
function chooseChatSide(id) {
  const n = npcs[id].root.position, p = player.root.position;
  const mx = (n.x + p.x) / 2, mz = (n.z + p.z) / 2;
  const base = Math.atan2(n.x - p.x, n.z - p.z);
  const obs = curObs();
  const others = Object.values(npcs).filter(o => o.id !== id && o.root.visible).map(o => o.root.position);
  let best = base + Math.PI / 2, bestScore = 1e9;
  const H = Math.PI / 2;
  for (const off of [H, -H, H + 0.6, -H - 0.6, H - 0.6, -H + 0.6, H + 1.2, -H - 1.2, H - 1.2, -H + 1.2, Math.PI, 0]) {
    const ang = base + off;
    let score = Math.abs(Math.abs(off) - H) > 0.1 ? 0.4 + Math.abs(Math.abs(off) - H) * 0.3 : 0;
    for (let t = 0.15; t <= 1; t += 0.12) {
      const x = mx + Math.sin(ang) * 11 * t, z = mz + Math.cos(ang) * 11 * t;
      for (const o of obs) if (o.r > 0.25 && Math.hypot(o.x - x, o.z - z) < o.r + (o.r < 1.3 ? 2.4 : 1.3)) score += 1;
      for (const q of others) if (Math.hypot(q.x - x, q.z - z) < 2.4) score += 2;
      if (place === 'out' && landDepth(x, z) < -6) score += 3;
      if (place === 'in') { const b = inKind === 'home' ? room.bounds : interior.bounds, of = inKind === 'home' ? OFF2 : OFF; if (x < of + b.x0 - 1 || x > of + b.x1 + 1 || z < b.z0 - 1 || z > b.z1 + 2) score += 1.5; }
    }
    if (score < bestScore) { bestScore = score; best = ang; }
  }
  chatSide = best;
}
function ctxFor(id) {
  const pts = S.friend[id] || 0;
  const ev = currentEvent();
  return { name: S.avatar.name || 'あなた', hour: gameHour(), lv: level(pts), first: !S.firstDone[id], storyIdx: S.storyIdx[id] || 0, inside: place === 'in' && inKind === 'sei', event: ev === 'none' ? null : ev, special: specialDay() === 'none' ? null : specialDay() };
}
function addMsg(id, from, text, cls = '') {
  const d = document.createElement('div');
  d.className = 'msg ' + from + ' ' + cls;
  d.textContent = text;
  if (from === 'npc') d.style.setProperty('--c', CHARS[id].color);
  $('chatLog').appendChild(d);
  $('chatLog').scrollTop = 1e6;
  return d;
}
function logPush(id, from, text) {
  const l = S.logs[id] || (S.logs[id] = []);
  l.push([from, text]);
  if (l.length > 40) l.splice(0, l.length - 40);
}
function renderChips(id) {
  const box = $('chips');
  box.innerHTML = '';
  const chipList = chipsFor(id);
  if (hasQuestTalk(id)) chipList.unshift(['q', 'おねがい ある？']);
  if (id === 'sei' || id === 'mei') chipList.unshift(['cooktalk', COOK_CHIP]);
  if (specialDay() === 'nikukyu' && id !== 'chao') chipList.unshift(['niku', '🐾 にくきゅう さわらせて']);
  chipList.unshift(['video', VIDEO_CHIP]);   // いつも いちばん まえ (すぐ みえる ように)
  for (const [key, label] of chipList) {
    const b = document.createElement('button');
    b.textContent = label;
    if (key === 'video') b.className = 'chip-video';
    b.onclick = () => send(label);
    box.appendChild(b);
  }
}
// ---------- つり ----------
const RODS_BY = Object.fromEntries(RODS.map(r => [r.id, r]));
let fishing = null;
const fishGroup = new THREE.Group(); world.group.add(fishGroup);
const bobber = new THREE.Group();
{ const a = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#ff4d4d' })); const b = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#ffffff' })); bobber.add(a, b); }
bobber.visible = false; fishGroup.add(bobber);
const ripple = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
ripple.rotation.x = -Math.PI / 2; ripple.visible = false; fishGroup.add(ripple);
const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
const fishLine = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xffffff })); fishLine.visible = false; fishLine.frustumCulled = false; fishGroup.add(fishLine);
let rodMesh = null;
function rodObject(tier) {
  const g = new THREE.Group();
  const col = (RODS_BY[tier] || RODS[0]).color;
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 2.8, 8), new THREE.MeshLambertMaterial({ color: col })); stick.position.y = 1.4; g.add(stick);
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 10), new THREE.MeshLambertMaterial({ color: '#444' })); reel.rotation.z = Math.PI / 2; reel.position.set(0, 0.5, 0); g.add(reel);
  return g;
}
function fishSpotAt(p) {
  const sn = shoreNormal(p.x, p.z);
  if (sn.depth < 2.6) return { spot: 'sea', dx: sn.dx, dz: sn.dz, dist: 5.6 };
  const L = world.landmarks.lake, dl = Math.hypot(p.x - L.x, p.z - L.z);
  if (dl < 6.2 + 3.4) return { spot: 'lake', dx: (L.x - p.x) / dl, dz: (L.z - p.z) / dl, dist: Math.max(2.4, dl - 1.8) };
  const dp = Math.hypot(p.x - 9, p.z - 9);
  if (dp < 3.5 + 3.4) return { spot: 'pond', dx: (9 - p.x) / dp, dz: (9 - p.z) / dp, dist: Math.max(1.8, dp - 1.0) };
  return null;
}
function updateFishBtn(pos) {
  const b = $('btnFish');
  const sp = (mode === 'play' && !sleeping && place === 'out') ? fishSpotAt(pos) : null;
  b.classList.toggle('hidden', !sp);
  if (sp) b.textContent = S.rod ? `🎣 ${SPOTS[sp.spot]}で つりを する` : '🎣 ここで つりが できそう…';
}
$('btnFish').onclick = () => {
  const sp = fishSpotAt(player.root.position); if (!sp) return;
  if (!S.rod) { toast('つりざおが あれば つれそう！<br>おみせの「どうぐ」で かえるよ 🎣', 3600); sfx('tap'); return; }
  startFishing(sp);
};
function startFishing(sp) {
  if (mode !== 'play') return;
  track('fishing');
  mode = 'fish'; initAudio();
  moveTarget = null; marker.visible = false; talkOnArrive = null;
  const tier = S.rod, rod = RODS_BY[tier];
  fishing = { sp, rod, phase: 'cast', t: 0, wait: 0, win: 0, catch: null, tip: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), fx: 0 };
  const pos = player.root.position;
  fishing.to.set(pos.x + sp.dx * sp.dist, sp.spot === 'sea' ? -0.15 : 0.05, pos.z + sp.dz * sp.dist);
  player.root.rotation.y = Math.atan2(sp.dx, sp.dz);
  { // カメラは 木や いえが じゃまに ならない がわに おく
    const ry = player.root.rotation.y, fx = Math.sin(ry), fz = Math.cos(ry);
    const score = s => { const cx = pos.x - fx * 6.2 + fz * 3.0 * s, cz = pos.z - fz * 6.2 - fx * 3.0 * s; let n = 0; for (const o of world.obstacles) if (Math.hypot(o.x - cx, o.z - cz) < o.r + 2.8) n++; return n; };
    fishing.side = score(1) <= score(-1) ? 1 : -1;
  }
  if (rodMesh) player.root.remove(rodMesh);
  rodMesh = rodObject(tier); rodMesh.position.set(0.5, 1.0, 0.35); rodMesh.rotation.x = 0.95; player.root.add(rodMesh);
  $('hud').classList.add('hidden'); $('btnFish').classList.add('hidden');
  $('fishUI').classList.remove('hidden'); $('btnReel').classList.add('hidden');
  fishMsg(`${SPOTS[sp.spot]}に ${rod.name}を なげるよ…`);
  fishing.from.copy(rodTip());
  bobber.visible = true; fishLine.visible = true; ripple.visible = false;
  sfx('reel'); idle = 0;
}
function rodTip() { const v = new THREE.Vector3(0, 2.8, 0); rodMesh.localToWorld(v); return v; }
function fishMsg(t) { $('fishMsg').textContent = t; }
function endFishing() {
  if (!fishing) return;
  fishing = null; mode = 'play';
  bobber.visible = false; fishLine.visible = false; ripple.visible = false;
  if (rodMesh) { player.root.remove(rodMesh); rodMesh = null; }
  $('fishUI').classList.add('hidden'); $('catchCard').classList.add('hidden');
  $('hud').classList.remove('hidden');
  doorCool = 0.8; idle = 0; save();
}
$('btnFishQuit').onclick = () => { sfx('tap'); endFishing(); };
function nextWait() { const w = fishing.rod.wait; return w[0] + Math.random() * (w[1] - w[0]); }
function updateFishing(dt) {
  const f = fishing; if (!f) return;
  idle = 0; f.t += dt;
  animate(player, dt, { t: clock, walk: false });
  const tip = rodTip(), pos = player.root.position;
  if (f.phase === 'cast') {
    const u = Math.min(1, f.t / 0.9);
    bobber.position.lerpVectors(f.from, f.to, u); bobber.position.y += Math.sin(u * Math.PI) * 2.2;
    if (u >= 1) { f.phase = 'wait'; f.t = 0; f.wait = nextWait(); bobber.position.copy(f.to); sfx('splash'); ripple.position.set(f.to.x, f.to.y + 0.02, f.to.z); ripple.visible = true; f.rip = 0; fishMsg('うきを みていよう… 🫧'); }
  } else if (f.phase === 'wait') {
    bobber.position.y = f.to.y + Math.sin(clock * 2.2) * 0.05;
    f.rip = (f.rip || 0) + dt; ripple.scale.setScalar(1 + (f.rip % 1.8) * 0.9); ripple.material.opacity = 0.6 * (1 - (f.rip % 1.8) / 1.8);
    if (f.t >= f.wait) {
      f.phase = 'bite'; f.t = 0; f.catch = rollCatch(f.sp.spot, gameHour(), S.rod);
      sfx('bite'); try { navigator.vibrate && navigator.vibrate(120); } catch (e) { /* 無視 */ }
      tmp.copy(pos); tmp.y += 3.2; spawnFx(world.group, 'bang', tmp, 1.1);
      $('btnReel').classList.remove('hidden'); fishMsg('ひいてる！ いま！ ✨');
    }
  } else if (f.phase === 'bite') {
    bobber.position.y = f.to.y - 0.18 + Math.sin(clock * 30) * 0.06;
    ripple.scale.setScalar(1 + (f.t % 0.5) * 3); ripple.material.opacity = 0.9;
    if (f.t >= f.rod.window) {
      f.phase = 'escape'; f.t = 0; $('btnReel').classList.add('hidden'); fishMsg('あっ…にげられちゃった。ざんねん！ つぎは がんばろう');
    }
  } else if (f.phase === 'escape') {
    bobber.position.y = f.to.y + Math.sin(clock * 2.2) * 0.05;
    if (f.t > 1.8) { f.phase = 'wait'; f.t = 0; f.wait = nextWait(); fishMsg('うきを みていよう… 🫧'); }
  } else if (f.phase === 'reel') {
    const u = Math.min(1, f.t / 0.7);
    bobber.position.lerpVectors(f.to, tip, u); bobber.position.y += Math.sin(u * Math.PI) * 1.5;
    if (u >= 1) {
      if (Math.random() < slipChance(f.catch, S.rod)) { f.phase = 'escape'; f.t = 0; sfx('splash'); fishMsg(f.catch.r >= 3 ? 'あぁっ、ばれちゃった…！ おおものだったのに！' : 'ぽちゃん…！ ばれちゃった。つぎは がんばろう'); bobber.position.copy(f.to); ripple.visible = true; }
      else showCatch();
    }
  }
  if (f.phase !== 'result') {
    const p = lineGeo.attributes.position;
    p.setXYZ(0, tip.x, tip.y, tip.z); p.setXYZ(1, bobber.position.x, bobber.position.y, bobber.position.z); p.needsUpdate = true;
  }
}
$('btnReel').onclick = () => {
  const f = fishing; if (!f) return;
  if (f.phase === 'bite') { f.phase = 'reel'; f.t = 0; $('btnReel').classList.add('hidden'); ripple.visible = false; sfx('reel'); fishMsg('よいしょ…！'); }
};
// うきを みてる ときに うっかり タップしても、やさしく おしえてあげる
$('fishUI').addEventListener('pointerdown', e => { if (fishing && fishing.phase === 'wait' && e.target.id === 'fishUI') { fishMsg('まだ かな？ うきが しずむまで まとうね'); } });
function showCatch() {
  const f = fishing; f.phase = 'result';
  const c = f.catch;
  bobber.visible = false; fishLine.visible = false;
  let html;
  if (c.junk) {
    S.flowers += 1; $('flowerCount').textContent = '🌼 ' + S.flowers;
    html = `<div class="cc-e">${c.emoji}</div><h3>${c.name}</h3><p>${c.line}</p><p class="cc-s">ちゃんと もちかえって、ごみばこに すてたよ。<br>うみが きれいに なったね！ ごほうびに 🌼 +1</p>`;
    sfx('pick');
  } else {
    const isNew = !S.dex[c.id];
    S.fish[c.id] = (S.fish[c.id] || 0) + 1; S.fishTotal++;
    const d = S.dex[c.id] || (S.dex[c.id] = { n: 0, best: 0 }); d.n++; const bigger = c.cm > d.best; if (bigger) d.best = c.cm;
    const stars = '★'.repeat(c.r) + '☆'.repeat(4 - c.r);
    html = `<div class="cc-e">${fishIcon(c)}</div><h3>${isNew ? '<span class="new">NEW!</span> ' : ''}${c.name}を つった！</h3><p class="cc-s">${stars}　${c.cm}cm${bigger && !isNew ? '　<b>じこ ベスト！</b>' : ''}</p><p>${c.line}</p><p class="cc-s">うりね 🌼${c.price}　（おみせで うれるよ）</p>`;
    sfx(c.r >= 3 ? 'heart' : 'catch');
    if (isNew) addDiary(`${SPOTS[f.sp.spot]}で はじめて「${c.name}」を つった（${c.cm}cm）。`);
    else if (c.r >= 4) addDiary(`${SPOTS[f.sp.spot]}で ${c.name}（${c.cm}cm）を つりあげた！`);
    for (let i = 0; i < (c.r >= 3 ? 6 : 2); i++) setTimeout(() => { tmp.copy(player.root.position); tmp.y += 2.6 + Math.random(); tmp.x += (Math.random() - 0.5) * 2; spawnFx(world.group, c.r >= 3 ? 'star' : 'heart', tmp, 0.8); }, i * 120);
    questEvent('catch', c);
  }
  $('ccBody').innerHTML = html;
  $('catchCard').classList.remove('hidden'); $('fishUI').classList.add('hidden');
  save();
}
$('ccAgain').onclick = () => { sfx('tap'); const sp = fishing && fishing.sp; $('catchCard').classList.add('hidden'); fishing = null; mode = 'play'; if (sp) startFishing(sp); };
$('ccQuit').onclick = () => { sfx('tap'); endFishing(); };
// さかなずかん
function renderDex() {
  const box = $('dexList'); box.innerHTML = '';
  const got = Object.keys(S.dex).length;
  $('dexHead').textContent = `つった しゅるい ${got}/${FISH.length}　　つった かず ${S.fishTotal || 0}　　つりざお：${S.rod ? RODS_BY[S.rod].name : 'まだ ない'}`;
  for (const f of FISH) {
    const d = S.dex[f.id];
    const el = document.createElement('div'); el.className = 'dx' + (d ? '' : ' un');
    el.innerHTML = d ? `<span class="e">${fishIcon(f)}</span><div><b>${f.name}</b><small>${'★'.repeat(f.r)}　さいだい ${d.best}cm　×${d.n}</small><small>${SPOTS[f.loc[0]]}${f.loc.length > 1 ? 'など' : ''}${f.time === 'night' ? '・よる' : f.time === 'day' ? '・ひる' : ''}</small></div>` : `<span class="e">❓</span><div><b>？？？</b><small>${SPOTS[f.loc[0]]}${f.loc.length > 1 ? 'など' : ''}${f.time === 'night' ? '・よる' : f.time === 'day' ? '・ひる' : ''}で つれるよ</small></div>`;
    box.appendChild(el);
  }
}

// ---------- にっき / きょうの おしらせ ----------
function fmtDate(ds) { const [y, mo, d] = ds.split('-').map(Number); const w = '日月火水木金土'[new Date(y, mo - 1, d).getDay()]; return `${mo}月${d}日（${w}）`; }
function renderDiary() {
  const box = $('diaryList'); box.innerHTML = '';
  if (!S.diary.length) { box.innerHTML = '<p class="fine2">まだ なにも かいてないよ。ともだちと すごすと、できごとが ここに のこるよ。</p>'; return; }
  let lastD = '';
  for (const e of [...S.diary].reverse()) {
    if (e.d !== lastD) { const h = document.createElement('h3'); h.textContent = '📅 ' + fmtDate(e.d); box.appendChild(h); lastD = e.d; }
    const p = document.createElement('p'); p.className = 'dline'; p.textContent = '・' + e.t; box.appendChild(p);
  }
}

// ---------- いい にくきゅうの ひ: あしあと ----------
const PAW_N = 70, pawPool = [], pawLast = {};
let pawIdx = 0, pawSide = 1;
{
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d');
  g.fillStyle = '#6b4a3a'; g.beginPath(); g.ellipse(32, 41, 15, 12, 0, 0, 7); g.fill();
  for (const [x, y] of [[13, 24], [25, 14], [39, 14], [51, 24]]) { g.beginPath(); g.ellipse(x, y, 6, 8, (x - 32) * 0.02, 0, 7); g.fill(); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(0.62, 0.62); geo.rotateX(-Math.PI / 2);
  for (let i = 0; i < PAW_N; i++) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false }));
    m.visible = false; m.renderOrder = 2; m.userData.life = 0; world.group.add(m); pawPool.push(m);
  }
}
function pawStep(key, x, z, ry, moving) {
  const l = pawLast[key] || (pawLast[key] = { x, z });
  if (!moving) { l.x = x; l.z = z; return; }
  if (Math.hypot(x - l.x, z - l.z) < 1.15) return;
  l.x = x; l.z = z;
  const m = pawPool[pawIdx++ % PAW_N]; pawSide = -pawSide;
  m.position.set(x + Math.cos(ry) * 0.28 * pawSide, 0.07, z - Math.sin(ry) * 0.28 * pawSide);
  m.rotation.y = ry; m.userData.life = 14; m.visible = true;
}
function updatePaws(dt) {
  const on = specialDay() === 'nikukyu' && place === 'out';
  for (const m of pawPool) if (m.visible) { m.userData.life -= dt; const f = m.userData.life; if (f <= 0) { m.visible = false; m.material.opacity = 0; } else m.material.opacity = Math.min(0.75, f / 14 * 1.2); }
  if (!on || !S) return;
  if (player && mode === 'play') { const q = player.root.position; pawStep('me', q.x, q.z, player.root.rotation.y, true); }
  for (const id of ORDER) { const n = npcs[id]; if (!n || !n.root.visible || id === 'chao') continue; const q = n.root.position; pawStep(id, q.x, q.z, n.root.rotation.y, !!n.target && !n.still); }
}

function showDailyNotice() {
  const t = todayStr();
  if (S.lastDay === t) return;
  S.days = (S.days || 0) + 1; S.lastDay = t; trackDays(S.days);
  const ev = EVENT_NAMES[currentEvent()];
  const calling = ORDER.filter(id => questsOf(id, 'available').length || dailyPossible(id)).map(id => CHARS[id].name);
  const ready = QS().filter(q => qStatus(q) === 'ready').length;
  const tips = ['ともだちに プレゼントを すると、このみに あうと とっても よろこぶよ。', 'おしゃべりは 1にち すこしずつ。まいにち あいにくると、ゆっくり なかよくなれるよ。', 'よるの とうだいは、とくべつな ふんいき。ほしを みに いってみよう。', 'おみせで 「もちかえる」と、ともだちへの プレゼントに できるよ。', 'つかれたら 「ねる」で ひとやすみ。ポコが となりに きてくれるかも。'];
  const nowD = new Date(), xday = nowD.getMonth() === 11 && (nowD.getDate() === 24 || nowD.getDate() === 25);
  let xgift = '';
  if (xday && currentEvent() === 'xmas' && S.xmasGift !== t) { S.xmasGift = t; S.flowers += 30; $('flowerCount').textContent = '🌼 ' + S.flowers; xgift = '<p>🎁 <b>メリークリスマス！</b> ポコたちから おはなの プレゼント <b>🌼 +30</b></p>'; addDiary('クリスマス。ポコたちから おはなの プレゼントを もらった。'); }
  let ngift = '';
  const SG = { nikukyu: { f: 20, text: '🐾 <b>きょうは「いい にくきゅうの ひ」！</b> ポコたちに「にくきゅう さわらせて」と はなしかけてみよう。', diary: '11月29日、いい にくきゅうの ひ。みんなの にくきゅうを さわらせてもらった。' },
    toji: { f: 15, ing: ['pumpkin', 2], text: '🍊 <b>きょうは とうじ！</b> ポコたちから かぼちゃの おくりもの。かぼちゃを たべて ゆずゆに はいろう。', diary: '冬至。ポコたちから かぼちゃを もらった。' },
    yearend: { f: 20, ing: ['flour', 2], text: '🔔 <b>もうすぐ おおみそか。</b> ポコたちから としこしそばの ざいりょうを もらったよ。', diary: '年の瀬。ポコたちから おそばの こなを もらった。' },
    omisoka: { f: 20, ing: ['salt', 1], text: '🔔 <b>きょうは おおみそか！</b> <b>じんじゃ</b>の よこで じょやの かねを つけるよ（みぎうえの ボタンで すぐ いけるよ）。よる 12時には カウントダウン！', diary: 'おおみそか。一年の おわりの 日。' },
    nanakusa: { f: 15, ing: ['salt', 1], text: '🌿 <b>きょうは ななくさの ひ。</b> ごちそうの あとは、おなかを やすめてね。', diary: '一月七日、ななくさの ひ。' } };
  const sp = specialDay(), sg = SG[sp];
  if (sg && S.spGift !== sp + t) { S.spGift = sp + t; grantAdvent({ f: sg.f, ing: sg.ing }); ngift = `<p>${sg.text}<br>${advText({ f: sg.f, ing: sg.ing })}</p>`; addDiary(sg.diary); }
  // お年玉 と 年賀状 (1/1〜1/3、ことし 1かい)
  if (specialDay() === 'ganjitsu' && S.otoshi !== t.slice(0, 4)) {
    S.otoshi = t.slice(0, 4); grantAdvent({ f: 50 });
    const nm = (S.avatar.name || 'あなた').replace(/[<>&]/g, '');
    ngift += `<p>🧧 <b>あけまして おめでとう！</b> セイママから お年玉 <b>🌼50</b></p><div class="nenga"><b>🎍 年賀状が とどいたよ</b><p>ポコ「${nm}ちゃん、ことしも いっぱい あそぶの！」</p><p>メイ「${nm}、今年もポコのこと…わたしのことも、よろしくね。」</p><p>セイママ「${nm}さんに、あたたかい一年が訪れますように。」</p></div><p>⛩ <b>じんじゃ</b>で はつもうで できるよ（みぎうえの ボタン）。</p>`;
    addDiary('お正月。年賀状と お年玉を もらった。');
  }
  $('toast').classList.add('hidden');
  $('dailyBody').innerHTML = `<p class="dt">📅 ${fmtDate(t)}${ev ? '　<b>' + ev + '</b>' : ''}</p><p>あそび はじめて <b>${S.days}日め</b>。</p>` +
    xgift + ngift +
    (calling.length ? `<p>❗ ${calling.slice(0, 5).join('・')}${calling.length > 5 ? ' ほか' : ''} が あなたを まっているよ。</p>` : '') +
    (ready ? `<p>？ ほうこくできる おねがいが ${ready}けん あるよ。</p>` : '') +
    `<p class="tip">💡 ${tips[(S.days + new Date().getDate()) % tips.length]}</p>`;
  $('daily').classList.remove('hidden');
  mode = 'menu';
}
$('dailyOk').onclick = () => { $('daily').classList.add('hidden'); mode = 'play'; sfx('tap'); save(); };

// ---------- おねがい (ミッション) ----------
function qState(q) { return S.quests[q.id] || null; }
// ともだちは 1にちに 1かいだけ あたらしい おねがいを する (うけた日・おわらせた日に そのこの ぶんは おしまい)
function askedToday(id) { return !!(S.asked && S.asked.date === todayStr() && S.asked[id]); }
function markAsked(id) { const t = todayStr(); if (!S.asked || S.asked.date !== t) S.asked = { date: t }; S.asked[id] = true; }
function qProgress(q) {
  const st = qState(q) || {};
  if (q.type === 'catch') return { have: Math.min(q.n, st.c || 0), need: q.n };
  if (q.type === 'collect') return { have: Math.min(q.n, q.item === 'flower' ? S.flowers : (S.inv[q.item] || 0)), need: q.n };
  if (q.type === 'talk') return { have: (st.talked || []).length, need: q.who.length };
  if (q.type === 'harvest' || q.type === 'bug') return { have: Math.min(q.n, st.c || 0), need: q.n };
  if (q.type === 'build' && S.home.stage >= q.stage) return { have: 1, need: 1 };   // もう その おうちを たてていれば そのまま クリア
  if (q.type === 'invite' && S.home.guests.includes(q.who)) return { have: 1, need: 1 };
  if (q.type === 'buyrod' && S.rod > 0) return { have: 1, need: 1 };   // もう つりざおを もっている人は そのまま クリア
  if (q.type === 'wear' && qState(q) && S.avatar.hat) return { have: 1, need: 1 };   // もう ぼうしを かぶっていれば そのまま クリア
  return { have: st.p ? 1 : 0, need: 1 };
}
function qStatus(q) {
  const st = qState(q);
  if (st && st.s === 'done') return 'done';
  if (st) { const p = qProgress(q); return p.have >= p.need ? 'ready' : 'active'; }
  if (level(S.friend[q.giver] || 0) < q.lv) return 'locked';
  if (q.needs === 'rod' && !S.rod) return 'locked';
  if (q.season && !q.season.includes(currentEvent())) return 'locked';   // きせつげんてい
  if (q.needs === 'home' && !S.home.stage) return 'locked';
  if (q.after && !(S.quests[q.after] && S.quests[q.after].s === 'done')) return 'locked';
  if (askedToday(q.giver)) return 'rest'; // きょうは もう おねがい ずみ (また あした)
  if (q.hours && !(gameHour() >= q.hours[0] && gameHour() < q.hours[1])) return 'later'; // じかんたいが あうまで まって
  return 'available';
}
const QS = () => [...QUESTS, ...Object.values(S.dyn || {})];
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const isNight = () => { const h = gameHour(); return h >= 19 || h < 5; };
function addDiary(t) { S.diary.push({ d: todayStr(), t }); if (S.diary.length > 250) S.diary.shift(); }
const questsOf = (id, status) => QS().filter(q => q.giver === id && qStatus(q) === status);
function fillN(t, id) { return fillFor(id, t, ctxFor(id)); }

function makeMark(ch, bg) {
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.strokeStyle = '#fff'; g.lineWidth = 8;
  g.beginPath(); g.arc(48, 48, 36, 0, 7); g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.font = 'bold 56px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 48, 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(1.3, 1.3, 1); s.renderOrder = 12; s.visible = false;
  return s;
}
const MARKS = { avail: makeMark('!', '#ff8a3d'), ready: makeMark('？', '#3dbb6a'), target: makeMark('▼', '#4f9fe0') };
function initMarks() {
  for (const id of ORDER) {
    const P = npcs[id];
    P.marks = {};
    for (const [k, base] of Object.entries(MARKS)) {
      const s = base.clone(); s.material = base.material;
      s.position.set(0, (P.headY + P.hr) * P.scale + 1.9, 0); P.root.add(s); P.marks[k] = s;
    }
  }
  refreshMarkers();
}
function refreshMarkers() {
  if (!S) return;
  const targets = new Set();
  for (const q of QS()) { const st = qState(q); if (st && st.s !== 'done' && q.type === 'talk') for (const w of q.who) if (!(st.talked || []).includes(w)) targets.add(w); }
  for (const id of ORDER) {
    const P = npcs[id]; if (!P.marks) continue;
    const kind = questsOf(id, 'ready').length ? 'ready' : (questsOf(id, 'available').length || dailyPossible(id)) ? 'avail' : targets.has(id) ? 'target' : null;
    for (const [k, s] of Object.entries(P.marks)) s.visible = k === kind;
  }
  updateQuestHud();
}
function updateQuestHud() {
  const bar = $('questBar');
  const ready = QS().filter(q => qStatus(q) === 'ready'), active = QS().filter(q => qStatus(q) === 'active');
  const q = ready[0] || active[0];
  if (!q || (place === 'in' && inKind === 'home')) { bar.classList.add('hidden'); return; }
  bar.classList.remove('hidden');
  // ずっと ぶんしょうを だすと じゃまなので、ちいさな マークだけ (タップで おねがいノート)
  bar.classList.toggle('ready', ready.length > 0);
  bar.innerHTML = ready.length ? `✅<b>${ready.length}</b>` : `📜<b>${active.length}</b>`;
  bar.title = ready.length ? 'ほうこくできる おねがいが あるよ' : 'おねがいノート';
}
function questEvent(type, what) {
  let hit = false;
  if (type === 'catch') {
    for (const q of QS()) {
      const st = qState(q);
      if (!st || st.s === 'done' || q.type !== 'catch') continue;
      if ((q.minRarity || 0) > what.r || (q.loc && !what.loc.includes(q.loc)) || (q.night && !isNight())) continue;
      st.c = (st.c || 0) + 1;
      const p = qProgress(q);
      toast(p.have >= p.need ? `📜 ${q.title}<br>${CHARS[q.giver].name}に おはなししよう！` : `📜 ${q.title}　${p.have}/${p.need}`, 2600);
      hit = true;
    }
    if (hit) { refreshMarkers(); save(); }
    return;
  }
  if (type === 'harvest' || type === 'bug') {
    for (const q of QS()) {
      const st = qState(q);
      if (!st || st.s === 'done' || q.type !== type) continue;
      st.c = (st.c || 0) + (type === 'harvest' ? what.n : 1);
      const p = qProgress(q);
      toast(p.have >= p.need ? `📜 ${q.title}<br>${CHARS[q.giver].name}に おはなししよう！` : `📜 ${q.title}　${p.have}/${p.need}`, 2600);
      hit = true;
    }
    if (hit) { refreshMarkers(); save(); }
    return;
  }
  if (type === 'none') { refreshMarkers(); return; }
  for (const q of QS()) {
    const st = qState(q);
    if (!st || st.s === 'done' || q.type !== type) continue;
    if (type === 'buy' && q.what !== what) continue;
    if (type === 'build' && what < q.stage) continue;
    if (type === 'invite' && q.who !== what) continue;
    if (type === 'meal' && q.meal !== what) continue;
    if (type === 'cook' && q.what && q.what !== what) continue;
    if (!st.p) { st.p = 1; hit = true; toast(`📜 ${q.title}<br>${CHARS[q.giver].name}に おはなししよう！`, 3200); sfx('heart'); }
  }
  if (hit) { refreshMarkers(); save(); }
}
function checkVisits(pos) {
  let hit = false;
  for (const q of QS()) {
    const st = qState(q);
    if (!st || st.s === 'done' || q.type !== 'visit' || st.p) continue;
    const pl = PLACES[q.where];
    if (q.night && !isNight()) continue;
    if (Math.hypot(pos.x - pl.x, pos.z - pl.z) < q.r) { st.p = 1; hit = true; toast(`📍 ${pl.name}に ついたよ！<br>${CHARS[q.giver].name}に おしえてあげよう`, 3600); sfx('heart'); }
  }
  if (hit) { refreshMarkers(); save(); }
}
function addChoices(id, opts) {
  const d = document.createElement('div'); d.className = 'msg choice';
  for (const [label, fn, cls] of opts) {
    const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls;
    b.onclick = () => { for (const x of d.querySelectorAll('button')) x.disabled = true; sfx('tap'); fn(); };
    d.appendChild(b);
  }
  $('chatLog').appendChild(d); $('chatLog').scrollTop = 1e6;
}
function npcSay(id, text) { addMsg(id, 'npc', text); logPush(id, 'npc', text); speak(text, CHARS[id].voice); npcs[id].hop = 0.7; sfx('recv'); }
function completeQuest(q) {
  track('quest-done'); markAsked(q.giver);
  const st = qState(q);
  if (q.type === 'collect') { if (q.item === 'flower') { S.flowers -= q.n; } else S.inv[q.item] = Math.max(0, (S.inv[q.item] || 0) - q.n); }
  st.s = 'done';
  npcSay(q.giver, fillN(q.thanks, q.giver));
  S.flowers += q.reward.flowers; $('flowerCount').textContent = '🌼 ' + S.flowers;
  addMsg(q.giver, 'sys', `🎁 おねがい たっせい！ 🌼 +${q.reward.flowers}　なかよし ♥ +${q.reward.friend}`);
  if (q.diary) addDiary(q.diary); else addDiary(`${CHARS[q.giver].name}の「${q.title}」を おてつだいした。`);
  if (q.unlock && !S.owned.includes(q.unlock)) {
    S.owned.push(q.unlock);
    const c = CLOTHES.find(x => x.id === q.unlock);
    if (c) { setTimeout(() => { if (chatNpc === q.giver) addMsg(q.giver, 'sys', `✨ とくべつな プレゼント：${c.emoji} ${c.name}（おみせの「きせかえ」で きられるよ）`); }, 1200); addDiary(`${CHARS[q.giver].name}から とくべつな ${c.name}を もらった。`); }
  }
  if (q.daily) { S.daily.done = S.daily.done || {}; S.daily.done[q.giver] = todayStr(); }
  sfx('heart');
  gain(q.giver, q.reward.friend, q.thanks.length);
  refreshGiftBtn();
  refreshMarkers(); save();
}
function askQuest(q) {
  npcSay(q.giver, fillN(q.ask, q.giver));
  setTimeout(() => {
    if (chatNpc !== q.giver) return;
    addChoices(q.giver, [
      ['✅ ひきうける', () => {
        S.quests[q.id] = { s: 'active', p: 0, talked: [] }; markAsked(q.giver);
        addMsg(q.giver, 'sys', `📜 おねがいを ひきうけたよ：${q.title}`);
        npcSay(q.giver, q.type === 'buyrod' && S.rod > 0 ? 'あら、もう つりざおを もっているのね！ それなら おはなし してくれるだけで だいじょうぶよ。' : 'ありがとう！ ' + q.hint + ' ね。おねがいね！');
        refreshMarkers(); save();
      }, 'ok'],
      ['あとで', () => { npcSay(q.giver, 'うん、気が向いたら またおねがいね。'); }, 'later'],
    ]);
  }, 900);
}
// ともだちの「おねがい」の はなし (ひらくとき/「おねがい」ボタン)
// まいにちの「ごようきき」: しんゆう(なかよし)になると、小さな おねがいを まいにち してくれる
const DAILY_THANKS = { chao: 'ケーン！ おう、たすかったぜ。', poko: 'ありがとうなの！ たすかったの〜', mei: '…ありがとう。助かったわ。', sei: 'ありがとう、{n}さん。助かったわ。', rin: 'ありがとう！ 助かっちゃった。', pa: 'キュッ！ ありがとう！', ku: 'ありがとう…！ うれしい…。', haru: 'チュリ！ ありがとう！', nami: 'ありがとニャ！', kuro: 'ありがとう、{n}さん。助かるわ。', pon: 'まいどありがとうだぽん！' };
function dailyPossible(id) {
  if (level(S.friend[id] || 0) < 2) return false;
  const t = todayStr();
  if (S.daily.date !== t) S.daily = { date: t, made: {}, done: S.daily.done || {} };
  if (S.daily.made[id]) return false;
  if (questsOf(id, 'ready').length || questsOf(id, 'available').length || questsOf(id, 'active').length) return false;
  if (askedToday(id)) return false;
  return !!DAILY[id];
}
function makeDaily(id) {
  const t = todayStr(), tpl = DAILY[id];
  S.daily.made[id] = true;
  const lv = level(S.friend[id] || 0);
  const cnt = 1 + Math.floor(Math.random() * Math.min(3, lv));
  let def;
  if (tpl.type === 'buy') {
    const fid = tpl.foods[Math.floor(Math.random() * tpl.foods.length)], f = FOODS.find(x => x.id === fid);
    def = { id: `d_${id}_${t}`, daily: true, giver: id, lv: 0, title: `きょうの ごようきき：${f.name}`, type: 'buy', what: fid, ask: tpl.ask.replace('{item}', f.name), hint: `おみせで ${f.name}を かおう`, thanks: DAILY_THANKS[id], reward: { flowers: f.price + 4, friend: 1 } };
  } else {
    const k = tpl.items[Math.floor(Math.random() * tpl.items.length)], it = ITEMS[k];
    def = { id: `d_${id}_${t}`, daily: true, giver: id, lv: 0, title: `きょうの ごようきき：${it.name}`, type: 'collect', item: k, n: cnt, ask: tpl.ask.replace('{item}', it.name).replace('{count}', cnt), hint: `${it.name}を ${cnt}こ あつめよう`, thanks: DAILY_THANKS[id], reward: { flowers: 3 + cnt * 2, friend: 1 } };
  }
  for (const k of Object.keys(S.dyn)) if (!k.endsWith(t) && S.quests[k] && S.quests[k].s === 'done') { delete S.dyn[k]; delete S.quests[k]; }
  S.dyn[def.id] = def;
  return def;
}
function questTalk(id, manual) {
  const rd = questsOf(id, 'ready')[0];
  if (rd) { completeQuest(rd); return true; }
  const av = questsOf(id, 'available')[0];
  if (av) { askQuest(av); return true; }
  if (dailyPossible(id)) { askQuest(makeDaily(id)); return true; }
  const ac = questsOf(id, 'active')[0];
  if (ac && manual) { const p = qProgress(ac); npcSay(id, `「${ac.title}」は ${p.have}/${p.need} だよ。${ac.hint}。むりしないでね。`); return true; }
  if (manual) { npcSay(id, askedToday(id) ? 'きょうは もう おねがいを したから、また あしたに ね。ありがとう！' : 'いまは だいじょうぶ！ ありがとう。また こんど おねがいするかも。'); return true; }
  return false;
}
function hasQuestTalk(id) { return questsOf(id, 'ready').length || questsOf(id, 'available').length || questsOf(id, 'active').length || dailyPossible(id); }

// おねがいノート / マップ
const DIRS = ['きた', 'ほくとう', 'ひがし', 'なんとう', 'みなみ', 'なんせい', 'にし', 'ほくせい'];
function dirText(x, z) {
  const p = player.root.position;
  const px = place === 'in' ? 0 : p.x, pz = place === 'in' ? -12 : p.z;
  const dx = x - px, dz = z - pz;
  if (Math.hypot(dx, dz) < 6) return 'すぐ ちかく';
  const a = Math.atan2(dx, -dz); // 北=0, 東=90°
  const i = Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
  return `${DIRS[i]}の ほう（${Math.round(Math.hypot(dx, dz))}m）`;
}
function giverPos(id) { const P = npcs[id], p = P.root.position; if (HOUSE_NPC.includes(id) && !P.root.visible) return place === 'out' ? [world.door.x, world.door.z] : [0, -14]; return place === 'in' && p.x > 300 ? [0, -14] : [p.x, p.z]; }
const qFold = {};
function renderQuests() {
  const box = $('qList'); box.innerHTML = '';
  const inv = Object.entries(ITEMS).filter(([k]) => k !== 'flower').map(([k, v]) => `${v.emoji}${S.inv[k] || 0}`).join('　');
  $('qInv').textContent = 'もちもの：' + inv + `　🌼${S.flowers}`;
  const sec = (title, list, fn) => {
    if (!list.length) return;
    const h = document.createElement('h3'); h.textContent = title; box.appendChild(h);
    for (const q of list) box.appendChild(fn(q));
  };
  // ながい リストは たたんでおく (タップで ひらく)
  const fold = (key, title) => {
    const d = document.createElement('details'); d.className = 'qfold'; d.open = !!qFold[key];
    const sm = document.createElement('summary'); sm.textContent = title; d.appendChild(sm);
    d.addEventListener('toggle', () => { qFold[key] = d.open; });
    box.appendChild(d); return d;
  };
  const card = (q, body, cls = '') => {
    const d = document.createElement('div'); d.className = 'qcard ' + cls;
    d.innerHTML = `<img src="${portraits[q.giver]}" alt=""><div><b>${q.title}</b><small>${CHARS[q.giver].name}からの おねがい</small>${body}</div>`;
    return d;
  };
  sec('✅ おわらせよう', QS().filter(q => qStatus(q) === 'ready'), q => { const [gx, gz] = giverPos(q.giver); return card(q, `<p>${CHARS[q.giver].name}に おはなししよう（${dirText(gx, gz)}）</p>`, 'ready'); });
  sec('📜 すすんでいる', QS().filter(q => qStatus(q) === 'active'), q => {
    const p = qProgress(q); let where = '';
    if (q.type === 'visit') where = `<p>めざす：${PLACES[q.where].name}（${dirText(PLACES[q.where].x, PLACES[q.where].z)}）</p>`;
    return card(q, `<p>${q.hint}</p>${where}<p class="pg">${p.have}/${p.need}</p>`);
  });
  sec('❗ ともだちが よんでいるよ', QS().filter(q => qStatus(q) === 'available'), q => { const [gx, gz] = giverPos(q.giver); return card(q, `<p>${CHARS[q.giver].name}に はなしかけよう（${dirText(gx, gz)}）</p>`, 'avail'); });
  sec('⏰ じかんが あうと はじまるよ', QS().filter(q => qStatus(q) === 'later'), q => card(q, `<p>${hhmm(q.hours[0])}〜${hhmm(q.hours[1])}に ${CHARS[q.giver].name}に はなしかけよう</p>`, 'lock'));
  const locked = ORDER.map(id => { const q = QUESTS.find(x => x.giver === id && qStatus(x) === 'locked'); return q ? [id, q] : null; }).filter(Boolean);
  if (locked.length) {
    const h = fold('lock', `🔒 もっと なかよくなると…（${locked.length}）`);
    for (const [id, q] of locked) {
      const need = Math.max(q.lv, 0);
      const d = document.createElement('div'); d.className = 'qcard lock';
      d.innerHTML = `<img src="${portraits[id]}" alt=""><div><b>${CHARS[id].name}</b><small>${q.needs === 'home' && level(S.friend[id] || 0) >= q.lv ? 'おうちを たてると、あたらしい おねがいが…' : q.needs === 'rod' && level(S.friend[id] || 0) >= q.lv ? 'つりざおを かうと、あたらしい おねがいが…' : '「' + TIERS[need] + '」になると、あたらしい おはなしが…'}</small></div>`;
      h.appendChild(d);
    }
  }
  const done = QS().filter(q => qStatus(q) === 'done');
  if (done.length) { const h = fold('done', `🏅 おわった（${done.length}）`); for (const q of done) h.appendChild(card(q, '', 'done')); }
  if (!box.children.length) box.innerHTML = '<p class="fine2">まだ おねがいは ないよ。ともだちに はなしかけてみよう（！マークの こ）</p>';
}
let mapTimer = 0;
function drawMap() {
  const cv = $('mapCv'), g = cv.getContext('2d');
  const W = cv.width, MX0 = -94, MX1 = 54, k = W / (MX1 - MX0), mcx = (MX0 + MX1) / 2, cx = W / 2;
  const X = x => cx + (x - mcx) * k, Z = z => cx + z * k;
  g.clearRect(0, 0, W, W);
  g.fillStyle = '#7fc8f0'; g.fillRect(0, 0, W, W);
  g.fillStyle = '#f4e2b0'; for (const c of LAND) { g.beginPath(); g.arc(X(c.x), Z(c.z), (c.r + 2) * k, 0, 7); g.fill(); }
  g.fillStyle = '#8fd36e'; for (const c of [...LAND.map(c => ({ x: c.x, z: c.z, g: c.g })), { x: -44, z: -1, g: 10 }]) { g.beginPath(); g.arc(X(c.x), Z(c.z), c.g * k, 0, 7); g.fill(); }
  g.fillStyle = '#ead7a4'; g.fillRect(X(-1.5), Z(-12), 3 * k, 52 * k); g.fillRect(X(-70), Z(-3.2), 102 * k, 2.4 * k);
  g.fillStyle = '#c8935a'; const hp = HOME_PLOT; g.fillRect(X(hp.x) - 3 * k, Z(hp.z) - 3 * k, 6 * k, 6 * k);
  g.fillStyle = '#7ccdf2'; for (const [x, z, r] of [[9, 9, 3.5], [25, 17, 6.2]]) { g.beginPath(); g.arc(X(x), Z(z), r * k, 0, 7); g.fill(); }
  g.font = `bold ${Math.round(W * 0.034)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const lab = (x, z, e, t) => { g.fillText(e, X(x), Z(z)); g.fillStyle = '#5a4636'; g.fillText(t, X(x), Z(z) + 15); };
  g.fillStyle = '#5a4636';
  lab(0, -16, '🏠', 'セイママの いえ'); lab(-9, 9.4, '🛍', 'おみせ'); lab(24, -33, '🗼', 'とうだい'); lab(-31, 8, '⛩', 'じんじゃ');
  lab(12, 40, '🏖', 'うみの いえ'); lab(HOME_PLOT.x, HOME_PLOT.z - 5, '🏡', 'わたしの おうち'); lab(-19, -13, '🎋', 'たけやぶ'); lab(-14, -1, '🌼', 'おはなばたけ'); lab(25, 17, '', 'みずうみ'); lab(0, -30, '🍄', 'もり');
  // おねがいの もくてき地
  const t = performance.now() / 300;
  for (const q of QS()) { const st = qState(q); if (st && st.s !== 'done' && q.type === 'visit' && !st.p) { const pl = PLACES[q.where]; g.fillStyle = '#ff8a3d'; g.beginPath(); g.arc(X(pl.x), Z(pl.z), (7 + Math.sin(t) * 2), 0, 7); g.fill(); } }
  // なかま
  for (const id of ORDER) {
    const [x, z] = place === 'in' && ['sei', 'poko', 'mei'].includes(id) ? [0, -14] : [npcs[id].root.position.x, npcs[id].root.position.z];
    if (Math.abs(x) > 300) continue;
    g.fillStyle = CHARS[id].color; g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.arc(X(x), Z(z), 6, 0, 7); g.fill(); g.stroke();
    const st = questsOf(id, 'ready').length ? '？' : questsOf(id, 'available').length ? '！' : '';
    if (st) { g.fillStyle = st === '！' ? '#ff8a3d' : '#3dbb6a'; g.fillText(st, X(x), Z(z) - 14); }
  }
  // じぶん
  const p = player.root.position, px = place === 'in' ? 0 : p.x, pz = place === 'in' ? -14 : p.z;  // (いえの なかは セイママの いえの いちに ひょうじ)
  g.save(); g.translate(X(px), Z(pz)); g.rotate(-player.root.rotation.y + Math.PI);
  g.fillStyle = '#e8455a'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(-8, 8); g.closePath(); g.fill(); g.stroke(); g.restore();
}
function openMap() { $('map').classList.remove('hidden'); drawMap(); clearInterval(mapTimer); mapTimer = setInterval(() => { if ($('map').classList.contains('hidden')) clearInterval(mapTimer); else drawMap(); }, 300); }
$('questBar').onclick = () => { if (mode === 'play') { mode = 'menu'; renderQuests(); showPanel('quests'); $('menu').classList.remove('hidden'); } };
const NPC_POS_DUMMY = 0; void NPC_POS_DUMMY;

function openChat(id) {
  if (mode !== 'play') return;
  if (HOUSE_NPC.includes(id) && npcs[id].schedPose === 'sleep') {
    toast(`💤 ${CHARS[id].name}は ぐっすり ねているよ…<br><small>${hhmm(id === 'sei' ? 5.5 : 6.5)}ごろに また きてね</small>`, 2800); sfx('tap'); return;
  }
  track('chat');
  if (sleeping) wakeUp();
  chooseChatSide(id);
  mode = 'chat'; chatNpc = id;
  initAudio(); sfx('open');
  moveTarget = null; marker.visible = false; $('btnTalk').classList.add('hidden');
  $('hud').classList.add('hidden');
  const c = CHARS[id];
  $('chat').style.setProperty('--c', c.color);
  $('chatFace').src = portraits[id];
  $('chatName').textContent = c.name;
  $('chatKind').textContent = c.kind + '・' + c.tag;
  updateHearts(id);
  $('chatLog').innerHTML = '';
  // これまでの会話 (直近)
  const hist = (S.logs[id] || []).slice(-8);
  for (const [f, t] of hist) addMsg(id, f, t);
  if (hist.length) addMsg(id, 'sys', '── ここから つづき ──');
  const ctx = ctxFor(id);
  const line = openLine(id, ctx);
  S.firstDone[id] = true;
  setTimeout(() => { if (chatNpc !== id) return; addMsg(id, 'npc', line); logPush(id, 'npc', line); speak(line, c.voice); npcs[id].hop = 0.8; sfx('recv'); }, 250);
  // おねがい: とどけものの へんじ → たっせい/あたらしい おねがい
  let d = 1500 + Math.min(2400, line.length * 70);
  for (const q of QS()) {
    const st = qState(q);
    if (st && st.s === 'active' && q.type === 'talk' && q.who.includes(id) && !(st.talked || []).includes(id)) {
      st.talked = [...(st.talked || []), id];
      const dl = q.deliver && q.deliver[id];
      setTimeout(() => { if (chatNpc !== id) return; if (dl) npcSay(id, fillN(dl, id)); addMsg(id, 'sys', `📜 ${q.title}：${st.talked.length}/${q.who.length}`); refreshMarkers(); save(); }, d);
      d += 2400;
    }
  }
  if (place === 'in' && inKind === 'home' && S.home.guests.includes(id) && HOME_LINES[id]) {
    const txt = fillN(HOME_LINES[id][S.home.items.length >= 6 ? 1 : 0], id);
    if (!(S.logs[id] || []).some(l => l[1] === txt)) { setTimeout(() => { if (chatNpc === id) npcSay(id, txt); }, d); d += 2600; }
  }
  { // いつも コメントを くれる ひとの なまえなら、ひとこと (1にち 1かい / キャラごと)
    const fan = fanOf(S.avatar.name), t = todayKey();
    if (fan) {
      if (!S.fanSeen || S.fanSeen.date !== t) S.fanSeen = { date: t };
      if (!S.fanSeen[id]) {
        if (!S.fanMem) S.fanMem = {};
        const fl = fanGreeting(fan, id, S.avatar.name, S.fanMem);
        if (fl) { S.fanSeen[id] = true; save(); setTimeout(() => { if (chatNpc === id) { npcSay(id, fl.text); if (fl.vid) addVideoCard(fl.vid); } }, d); d += 2600; }
      }
    }
  }
  if (place === 'in' && inKind === 'sei' && HOUSE_NPC.includes(id) && mealAt(gameHour()) && npcs[id].still) {
    const mm = mealAt(gameHour());
    if (!(S.logs[id] || []).slice(-6).some(l => l[1] === MEAL_LINES[mm.id][id])) { setTimeout(() => { if (chatNpc === id) npcSay(id, MEAL_LINES[mm.id][id]); }, d); d += 2600; }
  }
  if (id === 'chao' && chaoAI.mode !== 'idle') {
    const raid = chaoShooed();
    if (raid) {
      setTimeout(() => { if (chatNpc === id) { npcSay(id, 'ケーン！？ …バレたか。ちぇっ、きょうは やめておくぜ。むしを たべてやってるんだからな！ ほんとだぞ！'); S.friend.chao = Math.min(MAX_PTS, (S.friend.chao || 0) + 1); updateHearts(id); save(); } }, d);
      d += 2800;
    }
  }
  setTimeout(() => { if (chatNpc === id && !waiting) questTalk(id, false); }, d);
  renderChips(id);
  refreshGiftBtn(); $('giftPick').classList.add('hidden');
  $('chat').classList.remove('hidden');
  save();
}
function updateHearts(id) {
  const p = S.friend[id] || 0, lv = level(p);
  $('chatHearts').textContent = hearts(lv) + '　' + TIERS[lv] + (lv < 5 ? `（あと ${toNext(p)}）` : '');
}
function closeChat() {
  if (mode !== 'chat') return;
  $('giftPick').classList.add('hidden');
  clearTimeout(lvTimer); lvPending = null;
  mode = 'play'; chatNpc = null;
  $('chat').classList.add('hidden');
  $('hud').classList.remove('hidden');
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  document.activeElement && document.activeElement.blur && document.activeElement.blur();
  save();
}
// なかよしレベルが上がったとき：
//  ・「レベルアップ」の表示はすぐ出す
//  ・お礼のことばは、いまの返事を読み終えるころに、別の吹き出しで届ける
//    (しゃべっている途中で会話が切れないように、新しい発言があれば次の返事のあとに回す)
let lvTimer = 0, lvPending = null;
function scheduleLvup(ms) { clearTimeout(lvTimer); if (lvPending) lvTimer = setTimeout(flushLvup, ms); }
function flushLvup() {
  if (!lvPending) return;
  if (mode !== 'chat' || chatNpc !== lvPending.id || waiting) { return; }
  const { id, ctx } = lvPending; lvPending = null;
  const t = lvupLine(id, ctx);
  addMsg(id, 'npc', t); logPush(id, 'npc', t); speak(t, CHARS[id].voice); sfx('recv');
}
function gain(id, n, readLen = 20) {
  const before = level(S.friend[id] || 0);
  S.friend[id] = Math.min(MAX_PTS, (S.friend[id] || 0) + n);
  const after = level(S.friend[id]);
  updateHearts(id);
  if (after > before) {
    sfx('heart'); track('levelup');
    addMsg(id, 'sys', `💕 ${CHARS[id].name}との なかよしが「${TIERS[after]}」に あがったよ！`);
    addDiary(`${CHARS[id].name}と「${TIERS[after]}」に なった。`);
    lvPending = { id, ctx: ctxFor(id) };
    scheduleLvup(2500 + readLen * 150);
    for (let i = 0; i < 5; i++) setTimeout(() => { tmp.copy(npcs[id].root.position); tmp.y += 3; tmp.x += (Math.random() - 0.5) * 1.5; spawnFx(world.group, 'heart', tmp, 0.9); }, i * 150);
  }
}
// 会話だけで ふえる なかよしポイントは 1日 8ポイントまで (まいにち すこしずつ なかよくなる)
const CHAT_CAP = 8;
function gainChat(id, n, readLen) {
  const t = todayStr();
  if (S.chatPts.date !== t) S.chatPts = { date: t };
  const used = S.chatPts[id] || 0, allow = Math.max(0, Math.min(n, CHAT_CAP - used));
  S.chatPts[id] = used + allow;
  if (allow > 0) gain(id, allow, readLen);
  if (used < CHAT_CAP && S.chatPts[id] >= CHAT_CAP) addMsg(id, 'sys', '💤 きょうは たくさん おしゃべり したね。つづきは また あした。（プレゼントや おねがいなら、もっと なかよくなれるよ）');
}
let waiting = false;
function send(text) {
  text = (text || '').trim();
  const id = chatNpc;
  if (!text || !id || waiting) return;
  if (text === COOK_CHIP && (id === 'sei' || id === 'mei')) { addMsg(id, 'me', text); logPush(id, 'me', text); sfx('send'); waiting = true; setTimeout(() => { waiting = false; if (chatNpc === id) { teachTalk(id); renderChips(id); } }, 600); return; }
  waiting = true; clearTimeout(lvTimer); stopSpeak();
  $('chatInput').value = '';
  addMsg(id, 'me', text); logPush(id, 'me', text);
  sfx('send');
  const typing = addMsg(id, 'npc', '…', 'typing');
  const ctx = ctxFor(id);
  let r = reply(id, text, ctx);
  { const fan = fanOf(S.avatar.name), ft = fan && fanTopic(fan, id, text, S.avatar.name); if (ft) r = { text: ft.text, key: 'fan', vid: ft.vid }; }
  if (!r.vid && VIDEO_RX.test(text) && r.key !== 'quest') { const v = pickVideo(); r = { text: fillN((v.say && v.say[id]) || VIDEO_TALK[id] || VIDEO_TALK.poko, id), key: 'video', vid: v.id }; }   // コメントを くれる ひとだけの おはなし
  if (/(おねがい|ミッション|たのみ|お願い|依頼|てつだ|手伝)/.test(text)) r = { text: '__quest__', key: 'quest' };
  let nikuBonus = false;
  if (specialDay() === 'nikukyu' && /(にくきゅう|肉球)/.test(text) && r.key !== 'quest') { const t = todayStr(); S.nikuDay = S.nikuDay && S.nikuDay.date === t ? S.nikuDay : { date: t }; if (!S.nikuDay[id]) { S.nikuDay[id] = 1; nikuBonus = true; } }
  if (r.key === 'story' || r.key === 'story-locked') {
    const rr = story(id, ctx);
    r = rr;
    if (rr.storyDone) S.storyIdx[id] = (S.storyIdx[id] || 0) + 1;
  }
  setTimeout(() => {
    typing.remove();
    if (chatNpc !== id) { waiting = false; return; }
    if (r.key === 'quest') { waiting = false; questTalk(id, true); renderChips(id); return; }
    addMsg(id, 'npc', r.text); logPush(id, 'npc', r.text);
    if (r.vid) addVideoCard(r.vid);
    speak(r.text, CHARS[id].voice); sfx('recv');
    npcs[id].hop = 0.7;
    gainChat(id, r.key === 'fb' ? 1 : r.key === 'gate' ? 0 : 2, r.text.length);
    if (nikuBonus) { gain(id, 3, r.text.length); for (let i = 0; i < 4; i++) setTimeout(() => { tmp.copy(npcs[id].root.position); tmp.y += 2.6; tmp.x += (Math.random() - 0.5) * 1.4; spawnFx(world.group, 'heart', tmp, 0.9); }, i * 180); addMsg(id, 'sys', '🐾 にくきゅう タッチ！ なかよし度 +3（1にち1かい）'); }
    if (r.key === 'shop') setTimeout(() => { if (mode === 'chat') { closeChat(); openShop(); } }, 1400);
    if (Math.random() < 0.4) renderChips(id);
    waiting = false;
    if (lvPending) scheduleLvup(2500 + r.text.length * 150);
    save();
  }, 650 + Math.min(900, r.text.length * 12));
}
$('chatSend').onclick = () => send($('chatInput').value);
$('chatInput').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) send($('chatInput').value); });
$('chatClose').onclick = closeChat;
function giftList() {
  const out = [];
  if (S.flowers > 0) out.push({ id: 'flower', emoji: '🌼', name: 'おはな', n: S.flowers, src: 'flowers' });
  for (const [k, def] of Object.entries(ITEMS)) if (k !== 'flower' && (S.inv[k] || 0) > 0) out.push({ id: k, emoji: def.emoji, name: def.name, n: S.inv[k], src: 'inv' });
  for (const f of FOODS) if ((S.food[f.id] || 0) > 0) out.push({ id: f.id, emoji: f.emoji, name: f.name, n: S.food[f.id], src: 'food' });
  for (const r of RECIPES) { const n = ensureCook(S).dishes[r.id] || 0; if (n > 0) out.push({ id: 'cook_' + r.id, emoji: r.emoji, name: r.name, n, src: 'cook', rid: r.id }); }
  for (const [fid, n] of Object.entries(S.fish)) if (n > 0) { const f = FISH_BY_ID[fid]; out.push({ id: 'fish', fid, emoji: f.emoji, icon: fishIcon(f), name: f.name, n, src: 'fish' }); }
  return out;
}
function refreshGiftBtn() { $('chatGift').disabled = giftList().length === 0; }
$('chatGift').onclick = () => {
  const id = chatNpc; if (!id) return;
  const box = $('giftPick');
  if (!box.classList.contains('hidden')) { box.classList.add('hidden'); return; }
  const list = giftList();
  if (!list.length) return;
  box.innerHTML = '<div class="gp-t">なにを あげる？（このみが あるよ）</div>';
  for (const it of list) {
    const b = document.createElement('button');
    b.innerHTML = `${it.icon || it.emoji} ${it.name} <small>×${it.n}</small>`;
    b.onclick = () => { box.classList.add('hidden'); giveGift(id, it); };
    box.appendChild(b);
  }
  box.classList.remove('hidden');
};
function giveGift(id, it) {
  if (it.src === 'flowers') { S.flowers--; $('flowerCount').textContent = '🌼 ' + S.flowers; }
  else if (it.src === 'inv') S.inv[it.id]--;
  else if (it.src === 'fish') S.fish[it.fid]--;
  else if (it.src === 'cook') S.cook.dishes[it.rid]--;
  else S.food[it.id]--;
  stopSpeak();
  addMsg(id, 'sys', `${it.emoji} ${CHARS[id].name}に ${it.name}を あげたよ！`);
  sfx('pick');
  const t = todayStr();
  if (S.giftsToday.date !== t) S.giftsToday = { date: t };
  const again = S.giftsToday[id] || 0; S.giftsToday[id] = again + 1;
  const rx = giftReaction(id, it.id, it.name, ctxFor(id));
  const pts = again >= 1 ? Math.max(1, Math.floor(rx.pts / 2)) : rx.pts;
  setTimeout(() => {
    if (chatNpc !== id) return;
    npcSay(id, rx.text); npcs[id].hop = rx.pref === 'love' ? 1.6 : 1.0;
    addMsg(id, 'sys', rx.pref === 'love' ? `💖 だいすきな ものだったみたい！ なかよし ♥ +${pts}` : rx.pref === 'like' ? `😊 よろこんでくれた！ なかよし ♥ +${pts}` : rx.pref === 'dislike' ? `😅 にがてな ものだったみたい… なかよし ♥ +${pts}` : `なかよし ♥ +${pts}`);
    if (rx.pref === 'love') addDiary(`${CHARS[id].name}に ${it.name}を おくったら、とても よろこんでくれた。`);
    gain(id, pts, rx.text.length); refreshGiftBtn(); questEvent('none'); save();
  }, 700);
}
$('btnTalk').onclick = () => { if (nearNpc) openChat(nearNpc); };

// ---------- アバター作成 ----------
function buildOptions() {
  const mk = (id, list, key, kind) => {
    const box = $(id); box.innerHTML = '';
    for (const it of list) {
      const val = Array.isArray(it) ? it[0] : it;
      const b = document.createElement('button');
      if (kind === 'sw') b.style.background = val; else b.textContent = it[1];
      b.setAttribute('aria-label', String(val));
      b.onclick = () => { S.avatar[key] = val; refreshOptions(); rebuildPreview(); sfx('tap'); };
      b.dataset.v = val;
      box.appendChild(b);
    }
  };
  mk('optHair', AVATAR_OPTS.hair, 'hair');
  mk('optHairColor', AVATAR_OPTS.hairColor, 'hairColor', 'sw');
  mk('optSkin', AVATAR_OPTS.skin, 'skin', 'sw');
  mk('optOutfit', AVATAR_OPTS.outfit, 'outfit', 'sw');
}
function refreshOptions() {
  for (const [id, key] of [['optHair', 'hair'], ['optHairColor', 'hairColor'], ['optSkin', 'skin'], ['optOutfit', 'outfit']]) {
    for (const b of $(id).children) b.classList.toggle('on', b.dataset.v === S.avatar[key]);
  }
}
function rebuildPreview() {
  if (prevAvatar) prevScene.remove(prevAvatar.root);
  prevAvatar = makeAvatar(S.avatar);
  prevAvatar.root.scale.setScalar(1.35);
  prevAvatar.root.rotation.y = 0.35;
  prevScene.add(prevAvatar.root);
}
let editingExisting = false;
function startCreator(existing) {
  editingExisting = !!existing;
  mode = 'creator';
  $('title').classList.add('hidden'); $('hud').classList.add('hidden'); $('menu').classList.add('hidden');
  $('creator').classList.remove('hidden');
  $('nameInput').value = S.avatar.name || '';
  buildOptions(); refreshOptions(); rebuildPreview();
}
$('btnCreateOk').onclick = () => {
  const name = $('nameInput').value.trim();
  if (!name) { toast('おなまえを いれてね', 1800); $('nameInput').focus(); return; }
  S.avatar.name = name.slice(0, 8);
  S.created = true;
  initAudio(); sfx('heart');
  $('creator').classList.add('hidden');
  buildPlayer();
  enterPlay();
  if (!editingExisting) {
    const fan = fanOf(S.avatar.name);
    toast(fan ? `ようこそ、${S.avatar.name}さん！<br><small>${fanLine(fan, 'poko', S.avatar.name)}</small>` : `ようこそ、${S.avatar.name}さん！<br>ポコたちに あいに いこう 🐼`, fan ? 6200 : 4200);
  }
};

// ---------- 画面遷移 ----------
function enterPlay() {
  mode = 'play';
  $('hud').classList.remove('hidden'); $('title').classList.add('hidden'); $('menu').classList.add('hidden');
  $('flowerCount').textContent = '🌼 ' + S.flowers;
  $('hint').classList.remove('fade');
  setTimeout(() => $('hint').classList.add('fade'), 9000);
  camPos.copy(camera.position); camLook.set(player.root.position.x, 1, player.root.position.z);
  refreshMarkers(); yaw = 0; idle = 0; sleeping = false; $('btnWake').classList.add('hidden');
  save();
  setTimeout(() => { if (mode === 'play') showDailyNotice(); }, 900);
}
function showTitle() {
  if (place === 'in' && player) exitAny();
  mode = 'title';
  ['hud', 'menu', 'creator', 'chat', 'notebook', 'settings', 'theaterList', 'theaterUI', 'transfer'].forEach(i => $(i).classList.add('hidden'));
  $('title').classList.remove('hidden');
  const has = !!loadSave();
  $('btnContinue').classList.toggle('hidden', !has);
  if (!S) S = freshState();
}
$('btnContinue').onclick = () => {
  const s = loadSave();
  if (!s) return;
  track('continue');
  S = s; applySettings(); buildPlayer(); initAudio(); enterPlay();
  toast(`おかえりなさい、${S.avatar.name}さん！`, 2400);
};
$('btnNew').onclick = () => {
  if (loadSave() && !confirm('いまの ぼうけんを けして、はじめからに しますか？')) return;
  track('new-game');
  S = freshState(); applySettings(); initAudio();
  startCreator(false);
};

// ひきつぎコード（きろくを文字にして コピー／はりつけで うつす）
async function makeTransferCode() {
  save();
  const raw = localStorage.getItem(SAVE_KEY);
  if (!raw) throw new Error('nosave');
  return makeCode(raw);
}
let tfFrom = 'menu';
function tfFit() { const t = $('tfBox'); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 4, Math.round(innerHeight * 0.36)) + 'px'; }
function tfReset() { $('tfBox').value = ''; $('tfMsg').textContent = ''; $('tfCopy').classList.add('hidden'); $('tfShare').classList.add('hidden'); tfFit(); }
function openTransfer() { tfReset(); tfFrom = mode === 'title' ? 'title' : 'menu'; }
$('tfBox').addEventListener('input', tfFit);
$('btnTransferT').onclick = () => { initAudio(); sfx('tap'); openTransfer(); tfFrom = 'title'; $('transfer').classList.remove('hidden'); tfFit(); };
$('tfBack').onclick = () => { sfx('tap'); if (tfFrom === 'title') $('transfer').classList.add('hidden'); else showPanel('menu'); };
// ぜんぶの もじを コピー (タップの なかで すぐに。見えている ぶんだけに ならないよう、ぜんぶを せんたくして コピーする)
function copyAllText() {
  const ta = $('tfBox'), text = ta.value;
  let ok = false;
  try { ta.focus(); ta.select(); ta.setSelectionRange(0, text.length); ok = document.execCommand('copy'); } catch (e) { /* つぎの ほうほうへ */ }
  if (ok) return Promise.resolve(true);
  if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(() => true, () => false);
  return Promise.resolve(false);
}
const tfTail = t => [...t].slice(-3).join('');
$('tfCopy').onclick = async () => {
  sfx('tap');
  const text = $('tfBox').value; if (!text) return;
  const ok = await copyAllText();
  $('tfMsg').textContent = ok ? `✅ ぜんぶ（${text.length}もじ）コピーしました。さいごの3もじは「${tfTail(text)}」。メモなどに はりつけて とっておいてね` : 'コピーできませんでした。コードを ながおしして「すべてを せんたく」→「コピー」してね';
};
$('tfShare').onclick = async () => {
  const text = $('tfBox').value; if (!text) return;
  try { await navigator.share({ title: 'ポコの ちいさなしま ひきつぎコード', text }); } catch (e) { /* とりけし */ }
};
$('tfMake').onclick = async () => {
  sfx('tap');
  if (!S || !S.created) { $('tfMsg').textContent = 'まだ ほぞんされた きろくが ありません'; return; }
  try {
    const code = await makeTransferCode();
    $('tfBox').value = code; tfFit();
    $('tfCopy').classList.remove('hidden'); if (navigator.share) $('tfShare').classList.remove('hidden');
    $('tfMsg').textContent = `コードを つくりました（${code.length}もじ）。つぎに「ぜんぶ コピーする」を おしてね`;
  } catch (e) { $('tfMsg').textContent = 'コードを つくれませんでした'; }
};
$('tfLoad').onclick = async () => {
  sfx('tap');
  const code = $('tfBox').value.trim();
  if (!code) { $('tfMsg').textContent = 'コードを はりつけてね'; return; }
  try {
    const s = await readCode(code);
    if (loadSave() && !confirm('いまの きろくは きえて、コードの きろくに かわります。いいですか？')) return;
    S = Object.assign(freshState(), s, { settings: { ...freshState().settings, ...s.settings } }); ensureCook(S);
    localStorage.setItem(SAVE_KEY, JSON.stringify(S));
    track('transfer-in');
    $('transfer').classList.add('hidden'); $('menu').classList.add('hidden');
    applySettings(); showTitle();
    toast(`ふっこう しました！「つづきから」で ${S.avatar.name}さんに あえるよ`, 3600);
  } catch (e) { $('tfMsg').textContent = 'コードが うまく よめません。「POKO」から さいごまで ぜんぶ コピーできているか みてね（とちゅうで きれていると よめません）'; }
};

// メニュー
function openMenu() {
  if (mode !== 'play') return;
  mode = 'menu'; save();
  $('menu').classList.remove('hidden');
}
$('btnMenu').onclick = () => { initAudio(); sfx('tap'); openMenu(); };
// どうがの カード (サムネイル + タイトル)。タップで YouTube が ひらく
function videoCard(v, big) {
  const a = document.createElement('a');
  a.className = 'vcard' + (big ? ' big' : ''); a.href = videoUrl(v.id); a.target = '_blank'; a.rel = 'noopener noreferrer';
  a.innerHTML = `<img src="${thumbUrl(v.id)}" alt="" loading="lazy" referrerpolicy="no-referrer"><div class="vc-t"><b>${v.title.replace(/[<>&]/g, '')}</b><small>${v.date.replace(/-/g, '/')}${v.note ? '　' + v.note : ''}</small><span class="vc-go">▶ YouTubeで みる</span></div>`;
  a.addEventListener('click', () => { sfx('tap'); track('video-click'); track('video-' + v.id); });
  return a;
}
function addVideoCard(vid) {
  const v = VIDEO_BY_ID[vid]; if (!v) return;
  const d = document.createElement('div'); d.className = 'msg vid'; d.appendChild(videoCard(v, false));
  $('chatLog').appendChild(d); $('chatLog').scrollTop = 1e6;
}
function renderVideos() {
  const box = $('vidList'); box.innerHTML = '';
  for (const v of VIDEOS) box.appendChild(videoCard(v, true));
  const ch = document.createElement('a'); ch.className = 'big vch'; ch.href = CHANNEL_URL; ch.target = '_blank'; ch.rel = 'noopener noreferrer';
  ch.textContent = '📺 ほかの どうがも みる・チャンネルとうろく';
  ch.addEventListener('click', () => { sfx('tap'); track('video-channel'); });
  box.appendChild(ch);
}
function showPanel(id) { ['menu', 'notebook', 'settings', 'theaterList', 'quests', 'map', 'diary', 'dex', 'transfer', 'invite', 'videos', 'advent'].forEach(p => $(p).classList.toggle('hidden', p !== id)); }
document.body.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  sfx('tap');
  const act = b.dataset.act;
  if (act === 'resume') { $('menu').classList.add('hidden'); mode = 'play'; }
  else if (act === 'back') showPanel('menu');
  else if (act === 'quests') { renderQuests(); showPanel('quests'); }
  else if (act === 'map') { showPanel('map'); openMap(); }
  else if (act === 'dex') { renderDex(); showPanel('dex'); }
  else if (act === 'diary') { renderDiary(); showPanel('diary'); }
  else if (act === 'notebook') { renderNotebook(); showPanel('notebook'); }
  else if (act === 'advent') { renderAdvent(); showPanel('advent'); track('advent-open'); }
  else if (act === 'videos') { renderVideos(); showPanel('videos'); track('video-menu'); }
  else if (act === 'settings') { renderSettings(); showPanel('settings'); }
  else if (act === 'transfer') { openTransfer(); showPanel('transfer'); }
  else if (act === 'invite') { renderInvite(); showPanel('invite'); }
  else if (act === 'deco') { $('menu').classList.add('hidden'); mode = 'play'; openDeco(); }
  else if (act === 'theater') { renderTheaterList(); showPanel('theaterList'); }
  else if (act === 'sleep') { $('menu').classList.add('hidden'); mode = 'play'; startSleep(); }
  else if (act === 'avatar') { $('menu').classList.add('hidden'); startCreator(true); }
  else if (act === 'save') { save(); $('menu').classList.add('hidden'); showTitle(); toast('ほぞん したよ！ また あそんでね 🐼', 2800); }
  else if (act === 'reset') { if (confirm('ほんとうに はじめから やりなおしますか？\n（いままでの きろくは きえます）')) { localStorage.removeItem(SAVE_KEY); S = freshState(); applySettings(); $('menu').classList.add('hidden'); startCreator(false); } }
});

const GUEST_LV = 2;
function renderInvite() {
  const h = S.home, st = STAGES[h.stage], box = $('invList'); box.innerHTML = '';
  $('invNote').textContent = !st ? 'おうちを たてると ともだちを しょうたいできるよ（ポンの おみせ →「おうち」）' : `${st.name}には ${st.guests}にんまで しょうたいできるよ（いま ${h.guests.length}にん）。おうちに はいると あそびに きているよ`;
  for (const id of ORDER) {
    if (id === 'haru') continue;
    const lv = level(S.friend[id] || 0), inv = h.guests.includes(id), ok = !!st && lv >= GUEST_LV;
    const d = document.createElement('div'); d.className = 'inv';
    d.innerHTML = `<img src="${portraits[id]}" alt=""><div><b>${CHARS[id].name}</b><small>${lv < GUEST_LV ? 'もう すこし なかよくなると よべるよ' : inv ? 'おうちで まっているよ' : 'しょうたい できるよ'}</small></div>`;
    const b = document.createElement('button');
    b.textContent = inv ? 'かえってもらう' : 'しょうたい'; if (inv) b.classList.add('on');
    b.disabled = !inv && (!ok || h.guests.length >= (st ? st.guests : 0));
    b.onclick = () => {
      sfx('tap');
      if (inv) h.guests = h.guests.filter(x => x !== id);
      else { h.guests.push(id); toast(`${CHARS[id].name}を しょうたいしたよ！<br>おうちに はいると あそびに きているよ`, 3200); questEvent('invite', id); track('home-invite'); addDiary(`${CHARS[id].name}を おうちに しょうたいした。`); }
      save(); renderInvite();
    };
    d.appendChild(b); box.appendChild(d);
  }
}
function renderNotebook() {
  const box = $('nbList'); box.innerHTML = '';
  for (const id of ORDER) {
    const c = CHARS[id];
    const d = document.createElement('div'); d.className = 'nb';
    const lv = level(S.friend[id] || 0);
    d.innerHTML = `<img src="${portraits[id]}" alt=""><div><b>${c.name}</b><small>${c.kind}</small><small>${c.tag}</small></div><span class="h">${hearts(lv)}<br><small>${TIERS[lv]}</small></span>`;
    box.appendChild(d);
  }
}
function renderTheaterList() {
  const box = $('thList'); box.innerHTML = '';
  for (const sc of SCENES) {
    const b = document.createElement('button'); b.className = 'th';
    const isNew = !S.seen.includes(sc.id);
    b.innerHTML = `<span class="e">${sc.emoji}</span><div><b>${sc.title}</b>${isNew ? '<span class="new">NEW</span>' : ''}<small>${sc.desc}</small></div>`;
    b.onclick = () => playScene(sc);
    box.appendChild(b);
  }
}
function seg(id, cur, onPick) {
  const box = $(id);
  for (const b of box.children) {
    b.classList.toggle('on', b.dataset.v === String(cur));
    b.onclick = () => { onPick(b.dataset.v); for (const x of box.children) x.classList.toggle('on', x === b); sfx('tap'); };
  }
}
$('btnZoomReset').onclick = () => { if (window.__resetZoom) window.__resetZoom(); toast('🔍 がめんの おおきさを もどしたよ'); };
$('btnSoundTest').onclick = () => { initAudio(); setTimeout(() => { sfx('heart'); toast(isAudioRunning() ? '🔊 きこえたかな？ きこえない ときは マナーモードを オフにしてね' : '🔇 おとの じゅんびが まだ… もういちど タップしてね', 3600); }, 200); };
function renderSettings() {
  seg('setSize', S.settings.size, v => { S.settings.size = parseFloat(v); applySettings(); save(); });
  seg('setBgm', !S.settings.bgm ? 0 : S.settings.bgmMode === 'chip' ? 2 : 1, v => { S.settings.bgm = v !== '0'; if (v !== '0') S.settings.bgmMode = v === '2' ? 'chip' : 'orig'; applySettings(); save(); });
  seg('setSound', S.settings.sound === false ? 0 : 1, v => { S.settings.sound = v === '1'; setSound(S.settings.sound); refreshSoundBtn(); save(); if (S.settings.sound) setTimeout(() => sfx('heart'), 150); });
  seg('setVoice', S.settings.voice ? 1 : 0, v => { S.settings.voice = v === '1'; applySettings(); save(); if (S.settings.voice) speak('こんにちは、なの！', 1.7); });
  seg('setTime', S.settings.time, v => { S.settings.time = v; save(); });
  seg('setStats', S.settings.stats === false ? 0 : 1, v => { S.settings.stats = v === '1'; setAnalyticsEnabled(S.settings.stats); save(); });
  seg('setEvent', S.settings.event || 'auto', v => { S.settings.event = v; applyEvent(); save(); });
  seg('setSpecial', S.settings.special || 'auto', v => { S.settings.special = v; save(); });
}
function applySettings() {
  document.documentElement.style.setProperty('--fs', S.settings.size);
  setAnalyticsEnabled(S.settings.stats !== false); setSound(S.settings.sound !== false); setBgmMode(S.settings.bgmMode); setBgm(S.settings.bgm); setVoice(S.settings.voice); applyEvent(); if ($('btnSound')) refreshSoundBtn();
  applyHome();
}

// ---------- はたけ ----------
function farmNearIdx() {
  if (place !== 'out' || !player) return -1;
  const pp = player.root.position; let best = -1, bd = 2.6;
  world.farm.plots.forEach((pl, i) => { const d = Math.hypot(pp.x - pl.x, pp.z - pl.z); if (d < bd) { bd = d; best = i; } });
  return best;
}
function farmActionAt(i) {
  const inf = plotInfo(S.farm.plots[i]);
  if (inf.empty) return { text: '🌱 たねを まく', fn: () => openSeedPick(i) };
  if (inf.ripe) return { text: `🧺 ${inf.crop.name}を しゅうかく`, fn: () => harvestPlot(i) };
  if (inf.bug) return { text: '🪲 むしを とる', fn: () => removeBug(i) };
  if (inf.dry) return { text: '💧 みずを やる', fn: () => waterPlot(i) };
  return { text: `${inf.crop.emoji} そだってるよ（あと ${Math.max(1, Math.ceil(inf.leftMs / 60000))}ふん）`, fn: null };
}
let farmSig = '', farmT = 0, farmAct = null;
function refreshFarm(force) {
  for (let i = 0; i < PLOT_N; i++) { const inf = plotInfo(S.farm.plots[i]); world.farm.setPlot(i, inf.empty ? null : inf.crop.id, inf.stage, !inf.empty && !inf.dry, !inf.empty && inf.bug); }
}
function updateFarmBtn(dt) {
  farmT -= dt;
  if (farmT <= 0) { farmT = 0.6; refreshFarm(); }
  const idx = mode === 'play' && !sleeping ? farmNearIdx() : -1;
  const act = idx >= 0 ? farmActionAt(idx) : null;
  farmAct = act && act.fn ? act.fn : null;
  const b = $('btnFarm');
  b.classList.toggle('hidden', !act);
  if (act) { b.textContent = act.text; b.classList.toggle('stat', !act.fn); }
}
$('btnFarm').onclick = () => { if (farmAct) { initAudio(); farmAct(); } };
function openSeedPick(i) {
  const box = $('seedList'); box.innerHTML = '';
  const have = CROP_IDS.filter(id => (S.farm.seeds[id] || 0) > 0);
  if (!have.length) { toast('たねが ないよ。ポンの おみせ「どうぐ」で かえるよ 🌱', 3000); return; }
  for (const id of have) {
    const c = CROPS[id], b = document.createElement('button');
    b.innerHTML = `<span>${c.emoji}</span><span>${c.name}の たね ×${S.farm.seeds[id]}</span><small>${c.note}</small>`;
    b.onclick = () => { $('seedPick').classList.add('hidden'); mode = 'play'; sowPlot(i, id); };
    box.appendChild(b);
  }
  mode = 'menu'; $('seedPick').classList.remove('hidden'); sfx('open');
}
$('seedCancel').onclick = () => { $('seedPick').classList.add('hidden'); mode = 'play'; sfx('tap'); };
function farmFx(i, kind) { const q = world.farm.plots[i]; tmp.set(q.x, 1.0, q.z); spawnFx(world.group, kind, tmp, 0.8); }
function sowPlot(i, id) {
  if ((S.farm.seeds[id] || 0) <= 0 || S.farm.plots[i]) return;
  S.farm.seeds[id]--; S.farm.plots[i] = newPlot(id);
  sfx('pick'); farmFx(i, 'star'); track('farm-plant'); questEvent('plant');
  toast(`${CROPS[id].emoji} ${CROPS[id].name}の たねを まいたよ。つぎは「みずを やる」！`, 2600);
  refreshFarm(); save();
}
function waterPlot(i) {
  const p = S.farm.plots[i]; if (!p || p.w) return;
  p.w = Date.now(); sfx('splash'); farmFx(i, 'note');
  toast('💧 みずを やったよ！ のんびり まっていれば そだつよ', 2400);
  refreshFarm(); save();
}
function removeBug(i) {
  const p = S.farm.plots[i]; if (!p) return;
  p.bg = true; S.farm.bugs++; sfx('pick'); farmFx(i, 'sweat');
  toast('🪲 むしを とったよ！', 1800); questEvent('bug');
  refreshFarm(); save();
}
function harvestPlot(i) {
  const p = S.farm.plots[i], inf = plotInfo(p); if (!inf.ripe) return;
  const y = harvestYield(p, inf);
  S.inv[p.c] = (S.inv[p.c] || 0) + y; S.farm.harvested += y; S.farm.plots[i] = null;
  sfx('heart'); farmFx(i, 'heart'); track('farm-harvest');
  toast(`${inf.crop.emoji} ${inf.crop.name}を ${y}こ しゅうかく！${inf.bug ? '<br><small>（むしに すこし かじられていた…）</small>' : p.pk ? '<br><small>（チャオに すこし つつかれた…）</small>' : ''}`, 3000);
  questEvent('harvest', { id: p.c, n: y });
  if (S.farm.harvested === y) addDiary('はたけで はじめての しゅうかく。');
  refreshFarm(); updateQuestHud(); save();
}
// チャオの いたずら (じつは むしも たべている)
const chaoAI = { mode: 'idle', kind: '', plot: -1, t: 0, cd: 80 + Math.random() * 80, bugcd: 40 };
function startChao(kind, i) {
  const A = chaoAI; A.mode = 'walk'; A.kind = kind; A.plot = i; A.t = 0;
  const pp = player.root.position;
  if (kind === 'raid' && Math.hypot(pp.x - FARM.x, pp.z - FARM.z) < 40) { toast('ケーン！ チャオが はたけに むかっているよ 🐦<br><small>はなしかけて とめよう！</small>', 4200); sfx('bite'); }
}
function updateChao(dt) {
  const P = npcs.chao, A = chaoAI;
  if (!P || !player || !S || !S.created) return;
  const active = place === 'out' && (mode === 'play' || mode === 'chat' || mode === 'fish');
  if (!active) return;
  const pp = player.root.position, near = Math.hypot(pp.x - FARM.x, pp.z - FARM.z);
  if (A.mode === 'idle') {
    A.cd -= dt; A.bugcd -= dt;
    if (chatNpc === 'chao' || near > 55) return;
    const infos = S.farm.plots.map((p, i) => ({ i, p, inf: plotInfo(p) }));
    if (A.bugcd <= 0) { A.bugcd = 50 + Math.random() * 50; const t = infos.find(x => x.inf.bug); if (t) { startChao('eatbug', t.i); return; } }
    if (A.cd <= 0) { A.cd = 110 + Math.random() * 140; const t = infos.filter(x => !x.inf.empty && x.inf.stage >= 2 && (x.p.pk || 0) < 2); if (t.length) startChao('raid', t[Math.floor(Math.random() * t.length)].i); }
    return;
  }
  const q = world.farm.plots[A.plot], pos = P.root.position;
  A.t += dt;
  if (A.mode === 'walk') {
    P.target = new THREE.Vector2(q.x + 0.9, q.z + 0.9); P.wait = 0;
    if (Math.hypot(pos.x - q.x, pos.z - q.z) < 1.7 || A.t > 30) { A.mode = 'act'; A.t = 0; P.target = null; P.wait = 99; }
  } else if (A.mode === 'act') {
    P.wait = 99; faceDir(P, q.x - pos.x, q.z - pos.z, dt, 8);
    const p = S.farm.plots[A.plot];
    if (!p) { A.mode = 'idle'; P.wait = 2; return; }
    if (A.kind === 'eatbug' && A.t > 2.4) {
      p.bg = true; A.mode = 'idle'; P.wait = 3; refreshFarm(); save();
      if (near < 40) { toast('🐦 チャオが むしを たべてくれたよ！<br><small>…たまには やくに たつね</small>', 3200); sfx('recv'); }
    } else if (A.kind === 'raid' && A.t > 7) {
      p.pk = (p.pk || 0) + 1; A.mode = 'idle'; P.wait = 3; save();
      if (near < 40) { toast(`ケーン！ チャオが ${CROPS[p.c].name}を つついちゃった…！<br><small>しゅうかくが ちょっと へるよ</small>`, 3600); sfx('bite'); }
    }
  }
}
// チャオを おいはらう(はなしかけて とめる)
function chaoShooed() {
  const A = chaoAI;
  if (A.mode === 'idle') return false;
  const raid = A.kind === 'raid';
  A.mode = 'idle'; npcs.chao.target = null; npcs.chao.wait = 2;
  if (raid) A.cd = 240 + Math.random() * 120;
  return raid;
}

// ---------- おへやを かざる ----------
let decoSel = -1, decoTab = 'stock', decoRepeat = null;
const selRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 28), new THREE.MeshBasicMaterial({ color: 0x3dbb6a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false }));
selRing.rotation.x = -Math.PI / 2; selRing.renderOrder = 20; selRing.visible = false; room.group.add(selRing);
const homeItems = () => S.home.items;
function openDeco() {
  if (!(place === 'in' && inKind === 'home')) { toast('おうちの なかで かざれるよ 🏠', 2200); return; }
  if (sleeping) wakeUp();
  mode = 'deco'; decoSel = -1; decoTab = 'stock';
  moveTarget = null; marker.visible = false;
  $('hud').classList.add('hidden'); $('btnTalk').classList.add('hidden'); $('btnDeco').classList.add('hidden');
  player.root.visible = false;
  $('toast').classList.add('hidden'); $('deco').classList.remove('hidden'); sfx('open');
  renderDeco();
}
function closeDeco() {
  if (mode !== 'deco') return;
  mode = 'play'; decoSel = -1; selRing.visible = false;
  $('deco').classList.add('hidden'); $('hud').classList.remove('hidden');
  player.root.visible = true; player.root.position.set(OFF2 + room.spawn.x, 0, room.spawn.z);
  camera.clearViewOffset(); shift.x = shift.y = 0;
  camPos.set(OFF2, 9, room.spawn.z + 12); camLook.set(OFF2, 1, 0);
  refreshRoom(); save(); sfx('tap');
}
function decoStockLeft(id) { return (S.home.have[id] || 0) - homeItems().filter(i => i.id === id).length; }
function renderDeco() {
  const box = $('decoStock'); box.innerHTML = '';
  for (const b of document.querySelectorAll('.decoTabs button')) b.classList.toggle('on', b.dataset.dt === decoTab);
  if (decoTab === 'stock') {
    let n = 0;
    for (const f of FURN) {
      const left = decoStockLeft(f.id); if (left <= 0) continue; n++;
      const b = document.createElement('button'); b.textContent = `${f.emoji} ${f.name} ×${left}`;
      b.onclick = () => placeNew(f.id); box.appendChild(b);
    }
    if (!n) { const p = document.createElement('p'); p.textContent = 'ならべる かぐが ないよ。ポンの おみせ「おうち」で かえるよ'; box.appendChild(p); }
  } else {
    for (const id of S.home.styles) {
      const st = STYLE_BY_ID[id]; if (!st) continue;
      const b = document.createElement('button'); b.textContent = '🎨 ' + st.name; if (S.home.style === id) b.classList.add('on');
      b.onclick = () => { S.home.style = id; room.buildShell(S.home.stage, id); room.setItems(homeItems()); sfx('pick'); save(); renderDeco(); };
      box.appendChild(b);
    }
  }
  const it = homeItems()[decoSel], def = it && FURN_BY_ID[it.id];
  $('decoMsg').textContent = def ? `${def.emoji} ${def.name} を えらんでいるよ。◀▲▼▶で うごかそう` : 'かぐを えらぶと おへやに ならぶよ。おいた かぐを タップすると うごかせるよ';
  for (const b of document.querySelectorAll('.decoPad button')) b.disabled = !def;
  if (def && def.kind === 'wall') for (const b of document.querySelectorAll('.decoPad [data-mv="0,-1"], .decoPad [data-mv="0,1"], #decoRot')) b.disabled = true;
}
function placeNew(id) {
  const def = FURN_BY_ID[id];
  if (def && def.minStage && S.home.stage < def.minStage) { toast(`${def.name}は ${STAGES[def.minStage].name}から ならべられるよ`, 2600); sfx('tap'); return; }
  const spot = room.findSpot(id);
  if (!spot) { toast('そこに おけないよ。へやが いっぱい！', 1800); sfx('tap'); return; }
  homeItems().push(spot); decoSel = homeItems().length - 1;
  refreshRoom(); sfx('pick'); renderDeco(); save();
}
function moveSel(dx, dz) {
  const it = homeItems()[decoSel]; if (!it) return;
  if (FURN_BY_ID[it.id].kind === 'wall') dz = 0;
  const n = room.nudge(it, dx, dz, decoSel);
  if (n) { homeItems()[decoSel] = n; refreshRoom(); sfx('tap'); } else sfx('open');
}
function pickFurn(cx, cy) {
  ndc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(room.furn.children, true)[0];
  if (hit && hit.object.userData.furn !== undefined) { decoSel = hit.object.userData.furn; sfx('pick'); renderDeco(); }
  else { decoSel = -1; renderDeco(); }
}
function stopRepeat() { clearInterval(decoRepeat); decoRepeat = null; }
for (const b of document.querySelectorAll('.decoPad [data-mv]')) {
  const [dx, dz] = b.dataset.mv.split(',').map(Number);
  b.addEventListener('pointerdown', e => { e.preventDefault(); stopRepeat(); moveSel(dx, dz); decoRepeat = setInterval(() => moveSel(dx, dz), 170); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stopRepeat);
}
$('decoRot').onclick = () => { const it = homeItems()[decoSel]; if (!it) return; it.r = ((it.r || 0) + 1) % 4; refreshRoom(); sfx('tap'); };
$('decoDel').onclick = () => { if (decoSel < 0) return; homeItems().splice(decoSel, 1); decoSel = -1; refreshRoom(); sfx('pick'); renderDeco(); save(); };
$('decoDone').onclick = closeDeco;
$('btnDeco').onclick = () => { initAudio(); sfx('tap'); openDeco(); };
for (const b of document.querySelectorAll('.decoTabs button')) b.onclick = () => { decoTab = b.dataset.dt; sfx('tap'); renderDeco(); };
function updateDeco() {
  const it = homeItems()[decoSel], def = it && FURN_BY_ID[it.id];
  selRing.visible = !!def;
  if (def) {
    const wall = def.kind === 'wall';
    selRing.position.set(it.x, 0.06, wall ? room.bounds.z0 + 0.9 : it.z);
    selRing.scale.setScalar(Math.max(0.5, (def.kind === 'rug' ? def.rr : def.r) * 1.15) + Math.sin(clock * 6) * 0.04);
    const node = room.nodes[decoSel]; if (node) node.position.y = (wall ? def.y : 0) + Math.abs(Math.sin(clock * 4)) * 0.05;
  }
}

// ---------- シアター ----------
let curScene = null;
function playScene(def) {
  track('theater');
  if (place === 'in') exitAny();
  curScene = def;
  mode = 'theater';
  $('toast').classList.add('hidden');
  ['menu', 'theaterList', 'hud', 'chat'].forEach(i => $(i).classList.add('hidden'));
  world.group.visible = false;
  $('theaterUI').classList.remove('hidden'); $('thEnd').classList.add('hidden');
  $('subText').textContent = ''; $('subWho').textContent = '';
  $('subtitle').classList.add('off');
  theater.onSub = s => {
    const st = $('subtitle');
    if (!s) { st.classList.add('off'); return; }
    st.classList.remove('off');
    $('subWho').textContent = s[2] ? CHARS[s[2]].name : '';
    $('subText').textContent = s[3];
    if (s[2]) speak(s[3], CHARS[s[2]].voice);
  };
  theater.start(def);
  applySkyHour(def.hour);
  $('thPause').textContent = '⏸ とめる';
  if (!S.seen.includes(def.id)) S.seen.push(def.id);
  duck(true); save();
}
function applySkyHour(h) { appliedHour = -1; world.applyTime(h, scene, hemi, sun); }
function endTheater() {
  theater.stop(); curScene = null;
  world.group.visible = true;
  $('theaterUI').classList.add('hidden');
  $('hud').classList.remove('hidden'); // シアターで かくした そうさひょうじ(スティック・やじるし)を もどす
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  appliedHour = -1; duck(false);
  mode = 'menu'; renderTheaterList(); showPanel('theaterList'); $('menu').classList.remove('hidden');
}
$('thSkip').onclick = endTheater;
$('thBack').onclick = endTheater;
$('thAgain').onclick = () => playScene(curScene);
$('thPause').onclick = () => { theater.paused = !theater.paused; $('thPause').textContent = theater.paused ? '▶ つづける' : '⏸ とめる'; if (theater.paused && 'speechSynthesis' in window) speechSynthesis.cancel(); };

// ---------- メインループ ----------
let last = performance.now();
let saveTimer = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  clock += dt;
  if (mode === 'creator' || mode === 'shop') {
    prevAvatar.root.rotation.y = Math.sin(clock * 0.9) * 0.6;
    if (prevAvatar.cheer > 0) prevAvatar.cheer -= dt;
    animate(prevAvatar, dt, { t: clock, walk: false, wave: mode === 'creator', cheer: prevAvatar.cheer > 0, hop: prevAvatar.cheer > 0 });
    updateFx(dt);
    updateCamera(dt);
    renderer.render(prevScene, camera);
  } else if (mode === 'theater') {
    theater.update(dt);
    if (theater.done && $('thEnd').classList.contains('hidden')) $('thEnd').classList.remove('hidden');
    updateFx(dt);
    renderer.render(scene, camera);
  } else {
    if (S) {
      const h = gameHour();
      applySky(h);
      if (Math.floor(clock * 2) !== Math.floor((clock - dt) * 2)) { $('clock').textContent = clockText(h); const ev = [EVENT_NAMES[currentEvent()], SPECIAL_NAMES[specialDay()] || '', xmasTime() ? '🎄 ツリータイム' : fireTime() ? '🍠 やきいもタイム' : '', mealAt(h) ? mealAt(h).emoji + mealAt(h).name : ''].filter(Boolean).join('　'); $('evtChip').textContent = ev; $('evtChip').classList.toggle('hidden', !ev); checkTree(); }
    }
    world.update(dt, clock);
    if (place === 'in' && inKind === 'sei') interior.update(clock);
    $('btnDeco').classList.toggle('hidden', !(mode === 'play' && !sleeping && place === 'in' && inKind === 'home'));
    $('btnTree').classList.toggle('hidden', !(mode === 'play' && !sleeping && nearTree()));
    { const cx = cookCtxNow(); $('btnCook').classList.toggle('hidden', !cx); if (cx) $('btnCook').textContent = cx === 'sei' ? '🍳 セイママと りょうり' : cx === 'fire' ? '🔥 たきびで りょうり' : '🍳 りょうりする'; }
    if (player && (mode === 'play' || mode === 'chat' || mode === 'fish')) {
      if (mode === 'play') updatePlayer(dt); else if (mode === 'fish') updateFishing(dt); else animate(player, dt, { t: clock, walk: false, wave: false });
      S.playSec += dt;
      saveTimer += dt;
      if (saveTimer > 6) { saveTimer = 0; save(); }
    } else if (player && mode === 'menu') animate(player, dt, { t: clock });
    schedT += dt; if (schedT > 1) { schedT = 0; syncNpcs(!schedInit); schedInit = true; checkMeal(); }
    updateChao(dt);
    updateNpcs(dt);
    updatePaws(dt);
    updateSeasonUi(dt);
    if (S && S.created) updateFarmBtn(dt);
    if (mode === 'deco') updateDeco();
    if (rot.l) yaw -= dt * 1.8;
    if (rot.r) yaw += dt * 1.8;
    if (mode === 'play' && !sleeping) { idle += dt; if (idle > ((gameHour() >= 20 || gameHour() < 5) ? 15 : 30)) startSleep(); }
    if (mode !== 'play') $('btnFish').classList.add('hidden');
    if (mode === 'play') $('btnTalk').classList.toggle('hidden', !nearNpc || sleeping);
    {
      let ent = null;
      if (mode === 'play' && !sleeping && player) {
        const pp = player.root.position;
        if (place === 'out') {
          if (Math.hypot(pp.x - world.door.x, pp.z - world.door.z) < 4) ent = 'house';
          else if (Math.hypot(pp.x + 9, pp.z - 12.2) < 5.5) ent = 'shop';
          else if (S.home.stage > 0 && Math.hypot(pp.x - world.homeDoorPos(S.home.stage).x, pp.z - world.homeDoorPos(S.home.stage).z) < 4) ent = 'home';
        } else if (inKind === 'home') { if (pp.z > room.exit.z - 2.5 && Math.abs(pp.x - OFF2) < 2.6) ent = 'out'; }
        else if (pp.z > interior.exit.z - 2.5 && Math.abs(pp.x - OFF) < 2.6) ent = 'out';
      }
      enterKind = ent;
      $('btnEnter').classList.toggle('hidden', !ent);
      if (ent) $('btnEnter').textContent = ent === 'shop' ? '🛍 おみせに はいる' : ent === 'house' ? '🏠 セイママの おうちに はいる' : ent === 'home' ? '🏡 わたしの おうちに はいる' : '🚪 そとに でる';
    }
    if (mode === 'play' && nearNpc) $('btnTalk').textContent = `💬 ${CHARS[nearNpc].name}と はなす`;
    updateFx(dt);
    updateCamera(dt);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
}

// 中断しても再開できるよう、離れる時にも保存
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
window.addEventListener('pagehide', save);
window.addEventListener('beforeunload', save);

// 起動
S = loadSave() || freshState(); ensureCook(S);
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* 非対応 */ }
if (S.created) { applySettings(); buildPlayer(); } else { applySettings(); }
initMarks();
if (!analyticsAvailable) { for (const el of document.querySelectorAll('.stats-only')) el.classList.add('hidden'); }
setAnalyticsEnabled(S.settings.stats !== false);
initAnalytics();
showTitle();
$('btnContinue').classList.toggle('hidden', !loadSave());
if (!player) { S.avatar = { ...DEFAULT_AVATAR }; player = makeAvatar(S.avatar); player.root.position.set(0, 0, 6); world.group.add(player.root); player.root.visible = false; }
requestAnimationFrame(frame);

// ---------- りょうり ----------
// どこで つくるか: 'home' = じぶんの おうち(おいた どうぐ) / 'sei' = セイママの だいどころ(いっしょに。はじめて つくる りょうりは ざいりょうを だしてくれる)
let cookCtx = null;
const SEASON_FIRE = ['autumn', 'snow', 'newyear', 'xmas', 'nenmatsu'];
const fireOn = () => !!(world.campfire && world.campfire.on);
const nearFire = () => place === 'out' && fireOn() && Math.hypot(player.root.position.x - world.campfire.x, player.root.position.z - world.campfire.z) < 4.6;
// ---- ツリーの かざりつけ ----
const ORNS = [
  { id: 0, emoji: '🔴', name: 'あかい ボール', cost: { f: 3 } },
  { id: 1, emoji: '🌲', name: 'まつぼっくりの かざり', cost: { pinecone: 1 } },
  { id: 2, emoji: '🔔', name: 'ベル', cost: { f: 5 } },
  { id: 3, emoji: '🎀', name: 'リボン', cost: { f: 4 } },
  { id: 4, emoji: '🍬', name: 'キャンディ', cost: { f: 4 } },
  { id: 5, emoji: '❄️', name: 'ゆきの けっしょう', cost: { f: 6 } },
  { id: 6, emoji: '🎁', name: 'ちいさな プレゼント', cost: { f: 8 } },
];
const TREE_MAX = 30;
const TREE_REWARDS = [
  { n: 6, text: 'ツリーが にぎやかに なったよ！ おはな 🌼+15', f: 15 },
  { n: 12, text: 'みんなが ツリーを みにきたよ！ みんなと なかよし ♥+3', friends: 3 },
  { n: 20, text: 'ツリーの てっぺんの ほしが おおきく かがやいた！ ほしの かみかざり を もらったよ ⭐', hat: 'startiara' },
];
function ensureTree() {
  const y = new Date().getFullYear();
  if (!S.tree || S.tree.year !== y) S.tree = { year: y, orn: [], got: {} };
  if (!S.tree.got) S.tree.got = {};
  return S.tree;
}
const nearTree = () => !!(world.xmasTree && world.xmasTree.on) && place === 'out' && Math.hypot(player.root.position.x - world.xmasTree.x, player.root.position.z - world.xmasTree.z) < 4.8;
function openTree() {
  if (mode !== 'play' || !nearTree()) return;
  mode = 'menu'; $('treePanel').classList.remove('hidden'); renderTree(); sfx('open'); track('tree-open');
}
function closeTree() { $('treePanel').classList.add('hidden'); if (mode === 'menu') mode = 'play'; }
$('treeBack').onclick = () => { sfx('tap'); closeTree(); };
$('btnTree').onclick = () => { initAudio(); openTree(); };
function syncTree() { if (world.xmasTree) world.xmasTree.setOrn(ensureTree().orn); }
const canPay = c => (c.f ? S.flowers >= c.f : true) && (c.pinecone ? (S.inv.pinecone || 0) >= c.pinecone : true);
const costText = c => [c.f ? `🌼 ${c.f}` : '', c.pinecone ? `🌲 ${c.pinecone}こ` : ''].filter(Boolean).join(' ');
function renderTree() {
  const T = ensureTree(), n = T.orn.length, box = $('treeList'), next = TREE_REWARDS.find(r => n < r.n);
  $('treeInfo').innerHTML = `かざり <b>${n}</b> / ${TREE_MAX}<div class="tr-bar"><i style="width:${Math.round(n / TREE_MAX * 100)}%"></i></div>` +
    (next ? `<small>あと ${next.n - n}こで ごほうび！</small>` : '<small>ぜんぶの ごほうびを もらったよ！ ✨</small>') + `<br><small>🌼 ${S.flowers}　🌲 まつぼっくり ${S.inv.pinecone || 0}こ</small>`;
  box.innerHTML = '';
  for (const o of ORNS) {
    const full = n >= TREE_MAX, ok = canPay(o.cost) && !full;
    const d = document.createElement('div'); d.className = 'qcard';
    d.innerHTML = `<div class="ck-e">${o.emoji}</div><div><b>${o.name}</b><small>${costText(o.cost)}${full ? '　もう いっぱい' : ''}</small></div>`;
    const b = document.createElement('button'); b.textContent = 'かざる'; b.className = 'ck-btn' + (ok ? '' : ' dis'); b.onclick = () => addOrn(o);
    d.appendChild(b); box.appendChild(d);
  }
  const p = document.createElement('p'); p.className = 'fine2'; p.textContent = 'まつぼっくりは しまの あちこちに おちているよ。かざりが ふえると ごほうびが もらえるよ（6こ・12こ・20こ）'; box.appendChild(p);
}
function addOrn(o) {
  const T = ensureTree(); if (T.orn.length >= TREE_MAX) { toast('ツリーは もう いっぱいだよ', 1800); return; }
  if (!canPay(o.cost)) { toast(o.cost.pinecone && (S.inv.pinecone || 0) < o.cost.pinecone ? 'まつぼっくりが たりないよ。しまで ひろってこよう' : 'おはなが たりないよ', 2200); sfx('tap'); return; }
  if (o.cost.f) { S.flowers -= o.cost.f; $('flowerCount').textContent = '🌼 ' + S.flowers; }
  if (o.cost.pinecone) S.inv.pinecone = Math.max(0, (S.inv.pinecone || 0) - o.cost.pinecone);
  T.orn.push(o.id); syncTree(); sfx('pick'); track('tree-orn');
  tmp.set(world.xmasTree.x, 3.4, world.xmasTree.z); spawnFx(world.group, 'star', tmp, 1.2);
  const r = TREE_REWARDS.find(x => T.orn.length === x.n && !T.got[x.n]);
  if (r) {
    T.got[r.n] = 1;
    if (r.f) { S.flowers += r.f; $('flowerCount').textContent = '🌼 ' + S.flowers; }
    if (r.friends) for (const id of ORDER) S.friend[id] = Math.min(MAX_PTS, (S.friend[id] || 0) + r.friends);
    if (r.hat && !S.owned.includes(r.hat)) S.owned.push(r.hat);
    setTimeout(() => { sfx('catch'); toast(`🎄 ${r.text}`, 4200); }, 500);
    addDiary(`クリスマスツリーに かざりを ${r.n}こ つけた。`);
  } else toast(`${o.emoji} ${o.name}を かざったよ（${T.orn.length}/${TREE_MAX}）`, 1800);
  save(); renderTree();
}

// ---------- 12月: アドベントカレンダー / イブの プレゼントばこ ----------
const advDay = () => { const d = new Date(), m = d.getMonth() + 1; return m === 12 ? Math.min(25, d.getDate()) : m === 11 ? 0 : 25; };
const adventOn = () => { const d = new Date(), m = d.getMonth() + 1; return (m === 12 && d.getDate() <= 25) || (m === 11 && d.getDate() >= 25); };
const giveIng = (id, n) => { if (INGR[id]) { const c = ensureCook(S); c.pantry[id] = (c.pantry[id] || 0) + n; } else S.inv[id] = (S.inv[id] || 0) + n; };
const ingLabel = (id, n) => { const d = ingName(id); return `${d.emoji} ${d.name} ×${n}`; };
// 1〜25: ごほうび (f=おはな, ing, dish, orn=ツリーの かざり, hat, friends)
const ADVENT = {
  1: { f: 15 }, 2: { ing: ['sugar', 2] }, 3: { ing: ['pinecone', 3] }, 4: { f: 20 }, 5: { orn: 1 }, 6: { ing: ['milk', 2] }, 7: { ing: ['pinecone', 3] }, 8: { friends: 1 },
  9: { f: 25 }, 10: { hat: 'santahat' }, 11: { orn: 1 }, 12: { dish: 'hotchoco' }, 13: { f: 25 }, 14: { ing: ['butter', 2] }, 15: { ing: ['pinecone', 4] }, 16: { friends: 1 },
  17: { f: 30 }, 18: { dish: 'stew' }, 19: { orn: 1 }, 20: { ing: ['honey', 2] }, 21: { f: 30 }, 22: { ing: ['pumpkin', 2] }, 23: { friends: 2 }, 24: { dish: 'xmascake' }, 25: { f: 50, hat: 'reindeer' },
};
function advText(r) {
  const out = [];
  if (r.f) out.push(`🌼 ${r.f}`); if (r.ing) out.push(ingLabel(r.ing[0], r.ing[1]));
  if (r.dish) out.push(`${RECIPE_BY_ID[r.dish].emoji} ${RECIPE_BY_ID[r.dish].name}`);
  if (r.orn) out.push('🎄 ツリーの かざり'); if (r.hat) out.push(({ santahat: '🎅 サンタの ぼうし', reindeer: '🦌 トナカイの かちゅーしゃ' })[r.hat]);
  if (r.friends) out.push(`♥ みんなと なかよし +${r.friends}`);
  return out.join('　');
}
function grantAdvent(r) {
  if (r.f) { S.flowers += r.f; $('flowerCount').textContent = '🌼 ' + S.flowers; }
  if (r.ing) giveIng(r.ing[0], r.ing[1]);
  if (r.dish) { const c = ensureCook(S); c.dishes[r.dish] = (c.dishes[r.dish] || 0) + 1; }
  if (r.orn) { const T = ensureTree(); if (T.orn.length < TREE_MAX) { T.orn.push(Math.floor(Math.random() * ORNS.length)); syncTree(); } else S.flowers += 8; }
  if (r.hat && !S.owned.includes(r.hat)) S.owned.push(r.hat);
  if (r.friends) for (const id of ORDER) S.friend[id] = Math.min(MAX_PTS, (S.friend[id] || 0) + r.friends);
}
function ensureAdvent() { const y = new Date().getFullYear(); if (!S.advent || S.advent.year !== y) S.advent = { year: y, opened: {} }; return S.advent; }
function renderAdvent() {
  const A = ensureAdvent(), day = advDay(), box = $('advGrid'), n = Object.keys(A.opened).length;
  $('advInfo').innerHTML = day ? `きょうは 12月 <b>${Math.min(day, 25)}</b>日。あけた とびら <b>${n}</b> / 25<br><small>まいにち ひとつ。あけそびれた とびらも あとから あけられるよ</small>` : '<small>12がつ 1にちから とびらが あくよ。たのしみに まっててね 🎁</small>';
  box.innerHTML = '';
  for (let i = 1; i <= 25; i++) {
    const b = document.createElement('button'), open = !!A.opened[i], can = i <= day && !open;
    b.className = 'adv-door' + (open ? ' open' : '') + (can ? ' can' : '') + (i === day ? ' today' : '');
    b.innerHTML = open ? `<span>${['🎁', '⭐', '🍬', '🔔', '🌲', '🍪'][i % 6]}</span><small>${i}</small>` : `<b>${i}</b>`;
    b.disabled = !can && !open;
    b.onclick = () => { if (open) { toast(`${i}ばんの とびら: ${advText(ADVENT[i])}`, 2600); return; } openDoor(i); };
    box.appendChild(b);
  }
}
function openDoor(i) {
  const A = ensureAdvent(); if (A.opened[i] || i > advDay()) return;
  A.opened[i] = 1; const r = ADVENT[i]; grantAdvent(r);
  sfx('catch'); track('advent-door'); addDiary(`アドベントカレンダーの ${i}ばんの とびらを あけた。`);
  toast(`🎁 ${i}ばんの とびら<br><b>${advText(r)}</b>`, 3400);
  if (i === 25 || Object.keys(A.opened).length === 25) addDiary('アドベントカレンダーを ぜんぶ あけた！');
  save(); renderAdvent();
}
function openGiftBox(it) {
  const t = todayStr(); if (!S.giftDay || S.giftDay.date !== t) S.giftDay = { date: t, got: [] };
  const idx = world.items.filter(i => i.kind === 'xgift').indexOf(it);
  if (S.giftDay.got.includes(idx)) { it.off = true; return; }
  S.giftDay.got.push(idx); it.off = true; it.mesh.visible = false;
  const roll = Math.random(); let r;
  if (roll < 0.4) r = { f: 10 + Math.floor(Math.random() * 11) };
  else if (roll < 0.65) r = { ing: [['sugar', 'butter', 'honey', 'egg', 'milk', 'flour'][Math.floor(Math.random() * 6)], 2] };
  else if (roll < 0.85) r = { ing: ['pinecone', 2] };
  else r = { orn: 1 };
  grantAdvent(r); sfx('catch'); tmp.set(it.x, 1.4, it.z); spawnFx(world.group, 'star', tmp, 1.0);
  toast(`🎁 プレゼントばこを みつけた！<br><b>${advText(r)}</b><br><small>きょうの みつけた かず ${S.giftDay.got.length} / 6</small>`, 3200);
  if (S.giftDay.got.length === 6) { addDiary('イブの プレゼントばこを ぜんぶ みつけた。'); }
  save();
}
let uiT = 0, giftKey = '';
// ---------- としこし・お正月 ----------
const SHRINE = () => world.landmarks.shrine;
const nyPhase = () => specialDay() === 'omisoka' ? 'omisoka' : (specialDay() === 'ganjitsu' || currentEvent() === 'newyear') ? 'shogatsu' : null;
const shrineDist = () => Math.hypot(player.root.position.x - SHRINE().x, player.root.position.z - SHRINE().z);
// おおみそかは かねの まえ、お正月は じんじゃの まえ が めあて
const nySpot = ph => ph === 'omisoka' ? { x: world.bell.x, z: world.bell.z + 3.2, r: 5 } : { x: SHRINE().x, z: SHRINE().z + 2.2, r: 8 };
const atNySpot = ph => Math.hypot(player.root.position.x - nySpot(ph).x, player.root.position.z - nySpot(ph).z) <= nySpot(ph).r;
const NY_SPOTS = { shogatsu: { sei: [-2.4, -1.6], poko: [1.7, -0.6], mei: [2.9, -2.0] }, omisoka: { sei: [2.4, -0.2], poko: [-1.7, 1.9], mei: [1.7, 1.9] } };
let nyParty = false, nyDay = '', nyBells = 0, nyBellAt = 0, nyEve = false, nyCount = 0, nySpecialKey = '';
function updateNyParty(ph) {   // じんじゃに ちかづくと ポコたちが まっている
  const d = ph && place === 'out' && !sleeping ? shrineDist() : 999;
  if (!nyParty && d < 16) {
    nyParty = true;
    for (const id of HOUSE_NPC) {
      if (chatNpc === id) continue;
      const base = ph === 'omisoka' ? world.bell : SHRINE(), o = NY_SPOTS[ph][id];
      const P = npcs[id], x = base.x + o[0], z = base.z + o[1];
      P.root.position.set(x, 0, z); P.root.visible = true; P.home.set(x, z); P.target = null; P.pose = 'stand'; P.schedPose = null; P.still = true; P.leaving = false; P.root.rotation.y = 0;
    }
  } else if (nyParty && d > 30) {
    nyParty = false;
    for (const id of HOUSE_NPC) if (chatNpc !== id) { hideNpc(npcs[id]); npcs[id].skey = null; }
  }
}
function goShrine() {
  const ph = nyPhase(), t = nySpot(ph);
  player.root.position.set(t.x, 0, t.z); player.root.rotation.y = Math.PI; yaw = 0; idle = 0;
  updateNyParty(ph); sfx('open'); toast(ph === 'omisoka' ? '🔔 じょやの かねに ついたよ' : '⛩ ふうりんの じんじゃに ついたよ', 1800); track('ny-shrine');
}
function ringBell() {
  if (performance.now() - nyBellAt < 1300) return;
  nyBellAt = performance.now(); idle = 0;
  world.bell.ring(); bellSfx(); nyBells++;
  tmp.set(world.bell.x, 3.6, world.bell.z); spawnFx(world.group, 'star', tmp, 1.2);
  if (nyBells < BELL_GOAL) { toast(`🔔 ごーーん…　<b>${nyBells}かいめ</b>（あと ${BELL_GOAL - nyBells}かい）`, 2000); return; }
  const y = todayStr().slice(0, 4);
  let prize = '';
  if (nyBells === BELL_GOAL && S.joya !== y) { S.joya = y; grantAdvent({ f: 30 }); addDiary('じょやの かねを ついた。いい 年に なりますように。'); save(); prize = '<br>ごほうび 🌼30'; }
  fireworks(4000); sfx('catch');
  toast(`🔔 ${nyBells}かい つけたよ！ ポコ「ことしも ありがとうなの〜！」${prize}`, 4000);
}
function openOmairi() {
  mode = 'menu'; sfx('heart'); idle = 0;
  renderOmairi();
  $('omairi').classList.remove('hidden');
  track('ny-omairi');
}
function renderOmairi() {
  const done = S.kuji && S.kuji.date === todayStr();
  const k = done ? omikuji(S.kuji) : null;
  $('omairiBody').innerHTML = done
    ? `<p>きょうの おみくじ</p><p class="kuji-rank">${k.rank}</p><p>${k.text}</p><p>🍀 ラッキーアイテム：<b>${k.lucky}</b></p><p class="tip">${k.who}</p><p class="fine2">おみくじは 1にち 1かい。また あした ひいてね。</p>`
    : '<p>パン、パン！ 🙏</p><p>ことしも みんなが げんきで いられますように…</p>';
  $('omairiDraw').classList.toggle('hidden', !!done);
}
$('omairiDraw').onclick = () => {
  if (S.kuji && S.kuji.date === todayStr()) return;
  S.kuji = { date: todayStr(), ...drawOmikuji() };
  const k = omikuji(S.kuji);
  grantAdvent({ f: k.f }); addDiary(`はつもうで。おみくじは「${k.rank}」だった。`); save();
  renderOmairi(); $('omairiBody').insertAdjacentHTML('beforeend', `<p>おはな 🌼${k.f} を もらったよ</p>`);
  sfx('catch'); if (k.rank === '大吉') fireworks(4000);
};
$('omairiClose').onclick = () => { $('omairi').classList.add('hidden'); mode = 'play'; idle = 0; };
$('btnNy').onclick = () => {
  if (mode !== 'play') return;
  initAudio();
  if (!atNySpot(nyPhase())) goShrine(); else if (nyPhase() === 'omisoka') ringBell(); else openOmairi();
};
function updateNyButton(ph) {
  const b = $('btnNy'), near = !!ph && place === 'out' && atNySpot(ph);
  const done = ph === 'omisoka' ? S.joya === todayStr().slice(0, 4) : !!(S.kuji && S.kuji.date === todayStr());
  const show = ph && mode === 'play' && !sleeping && place === 'out' && (near || !done);
  b.classList.toggle('hidden', !show);
  if (show) b.textContent = !near ? (ph === 'omisoka' ? '🔔 かねつきへ いく' : '⛩ じんじゃへ いく') : ph === 'omisoka' ? '🔔 かねを つく' : '🙏 おまいりする';
}
// としこしの カウントダウン (ほんとうの 時計で)
function updateCountdown() {
  const d = new Date(), eve = d.getMonth() === 11 && d.getDate() === 31, el = $('countdown');
  if (eve && d.getHours() === 23 && d.getMinutes() === 59) {
    idle = 0; if (sleeping) wakeUp();
    const left = 60 - d.getSeconds();
    el.classList.remove('hidden');
    el.innerHTML = left > 10 ? '<small>もうすぐ としこし！</small>' : `<small>としこしまで</small><b>${left}</b>`;
    if (left <= 10 && left !== nyCount) { nyCount = left; sfx('tap'); }
    nyEve = true;
    return;
  }
  if (!nyEve) return;
  nyEve = false;
  if (d.getMonth() !== 0 || d.getDate() !== 1) { el.classList.add('hidden'); return; }
  idle = 0; applyEvent();
  el.classList.remove('hidden'); el.innerHTML = `<small>🎍 ${d.getFullYear()}年</small><b class="ake">あけまして<br>おめでとう！</b>`;
  fireworks(12000); sfx('heart'); setTimeout(() => sfx('catch'), 700);
  for (const id of ORDER) { const P = npcs[id]; if (P.root.visible) { P.hop = 2.5; tmp.copy(P.root.position); tmp.y += 2; spawnFx(world.group, 'heart', tmp, 0.9); } }
  addDiary('みんなで 年を こした。あけまして おめでとう！');
  setTimeout(() => el.classList.add('hidden'), 8000);
}
// ひづけが かわったら、かざりと おしらせを こうしん
function updateDayChange() {
  const t = todayStr();
  if (!nyDay) { nyDay = t; return; }
  if (nyDay === t || mode !== 'play' || sleeping || !$('countdown').classList.contains('hidden')) return;
  nyDay = t; nyBells = 0; applyEvent(); showDailyNotice();
}

function updateSeasonUi(dt) {
  if (!S || !S.created) return;
  uiT += dt; if (uiT < 0.25) return; uiT = 0;
  updateCountdown(); updateDayChange();
  const ph = nyPhase();
  if ((ph || '') !== nySpecialKey) { nySpecialKey = ph || ''; world.setBell(!!ph); nyParty = false; }   // ばしょが かわる
  updateNyParty(ph); updateNyButton(ph);
  const b = document.querySelector('[data-act="advent"]'); if (b) b.classList.toggle('hidden', !adventOn());
  const on = specialDay() === 'eve', t = todayStr(), got = S.giftDay && S.giftDay.date === t ? S.giftDay.got : [];
  const key = on + '|' + t + '|' + got.length;
  if (key !== giftKey) { giftKey = key; world.setGifts(on, got); }
}
// やきいもタイム: あき・ふゆの ゆうがた、ひろばの たきびに みんなが あつまる
const FIRE_TIME = [16.5, 18];
const fireTime = () => fireOn() && gameHour() >= FIRE_TIME[0] && gameHour() < FIRE_TIME[1];
const FIRE_GUESTS = ['poko', 'mei', 'sei', 'pa', 'ku', 'nami', 'kuro'];
// ツリータイム: クリスマスの ゆうがた、ひろばの ツリーに みんなが あつまる。ちかくで みると なかよし +2 (1にち 1かい)
const xmasTime = () => !!(world.xmasTree && world.xmasTree.on) && gameHour() >= FIRE_TIME[0] && gameHour() < FIRE_TIME[1];
function checkTree() {
  if (!xmasTime() || place !== 'out' || mode !== 'play') return;
  const T = world.xmasTree, pp = player.root.position;
  if (Math.hypot(pp.x - T.x, pp.z - T.z) > 6) return;
  if (!S.treeDay || S.treeDay.date !== todayKey()) S.treeDay = { date: todayKey() };
  const got = ORDER.filter(i => npcs[i].root.visible && !npcs[i].schedPose && !S.treeDay[i] && Math.hypot(npcs[i].root.position.x - T.x, npcs[i].root.position.z - T.z) < 6.5);
  if (!got.length) return;
  for (const id of got) { S.treeDay[id] = 1; S.friend[id] = Math.min(MAX_PTS, (S.friend[id] || 0) + 2); const q = npcs[id].root.position; tmp.set(q.x, 2.2, q.z); spawnFx(world.group, 'heart', tmp, 0.9); }
  sfx('heart'); toast(`🎄 ${got.map(i => CHARS[i].name).join('・')}と ツリーを みたよ<br><small>なかよし ♥ +2</small>`, 3400); save();
}
function cookCtxNow() {
  if (!S || !S.created || mode !== 'play' || sleeping) return null;
  if (place === 'out') return nearFire() ? 'fire' : null;
  if (place !== 'in') return null;
  if (inKind === 'home') return homeTools(S).size ? 'home' : null;
  if (inKind === 'sei') { const P = npcs.sei; return P && P.root.visible && !P.schedPose ? 'sei' : null; }
  return null;
}
const cookTools = () => (cookCtx === 'sei' ? new Set(['burner', 'kitchen', 'oven']) : cookCtx === 'fire' ? new Set(['fire']) : homeTools(S));
function openCook(ctx) {
  if (mode !== 'play') return;
  cookCtx = ctx || cookCtxNow(); if (!cookCtx) return;
  mode = 'menu'; $('cook').classList.remove('hidden'); renderCook(); sfx('open'); track('cook-open');
}
function closeCook() { $('cook').classList.add('hidden'); if (mode === 'menu') mode = 'play'; }
$('cookBack').onclick = () => { sfx('tap'); closeCook(); };
$('btnCook').onclick = () => { initAudio(); openCook(); };
function renderCook() {
  const c = ensureCook(S), lv = cookLevel(c.xp), nx = cookNext(c.xp), tools = cookTools(), box = $('cookList'), info = $('cookInfo');
  const total = Object.values(c.made).reduce((a, b) => a + b, 0);
  info.innerHTML = `🍳 りょうりレベル <b>${lv}</b>「${COOK_LV[lv - 1].name}」　つくった ${total}こ${nx ? `<br><small>あと ${nx.need - c.xp} で レベル ${nx.lv}</small>` : '<br><small>いちばん うえの レベル！</small>'}<br>` +
    (cookCtx === 'sei' ? '<small>セイママの だいどころ：はじめて つくる りょうりは ざいりょうを だしてくれるよ</small>'
      : `<small>つかえる どうぐ：${[...tools].map(t => TOOLS[t].emoji + TOOLS[t].name).join('　') || 'なし'}</small>`);
  box.innerHTML = '';
  const row = (emoji, title, sub, btn, on, dis, cls = '') => {
    const d = document.createElement('div'); d.className = 'qcard ' + cls;
    d.innerHTML = `<div class="ck-e">${emoji}</div><div><b>${title}</b>${sub}</div>`;
    if (btn) { const b = document.createElement('button'); b.textContent = btn; b.className = 'ck-btn' + (dis ? ' dis' : ''); b.onclick = on; d.appendChild(b); }
    box.appendChild(d);
  };
  const head = t => { const h = document.createElement('h3'); h.textContent = t; box.appendChild(h); };
  let shown = 0;
  head('📖 つくれる りょうり');
  for (const id of c.recipes) {
    const r = RECIPE_BY_ID[id]; if (!r) continue;
    const first = !c.made[id];
    if (cookCtx === 'sei' && !first) continue;
    if (r.season && !r.season.includes(currentEvent()) && first) continue;
    if (cookCtx === 'fire' && !toolOk(r.need, tools)) continue;
    const toolIs = toolOk(r.need, tools), miss = missingIng(S, r), free = cookCtx === 'sei';
    const ing = Object.entries(r.ing).map(([i, n]) => { const g = ingName(i), have = ingCount(S, i), ok = free || have >= n; return `<span style="color:${ok ? '#3e8c30' : '#d04a3a'}">${g.emoji}${g.name.replace(/「.*」/, '')} ${free ? '×' + n : have + '/' + n}</span>`; }).join('　');
    const reason = !toolIs ? `🔒 ${NEED_LABEL[r.need]}が ひつよう` : (!free && miss.length) ? 'ざいりょうが たりないよ' : '';
    row(r.emoji, r.name + (first ? ' <small style="color:#ff6f91">★はじめて</small>' : ''), `<small>${r.how}</small><small>${ing}</small>${reason ? `<small style="color:#d04a3a">${reason}</small>` : ''}`, 'つくる', () => makeDish(r), !!reason);
    shown++;
  }
  if (!shown) { const p = document.createElement('p'); p.className = 'fine2'; p.textContent = cookCtx === 'sei' ? 'ぜんぶ つくった ことが あるね！ つぎは おうちの どうぐで つくってみよう。あたらしい レシピは セイママや メイに「りょうりを おしえて」と たのんでね' : 'まだ つくれる りょうりが ないよ'; box.appendChild(p); }
  const dishes = RECIPES.filter(r => (c.dishes[r.id] || 0) > 0);
  if (dishes.length) {
    head('🍽 つくった りょうり（ともだちに プレゼントも できるよ）');
    for (const r of dishes) row(r.emoji, `${r.name} ×${c.dishes[r.id]}`, '', 'たべる', () => eatDish(r), false, 'done2');
  }
  const unk = RECIPES.filter(r => !c.recipes.includes(r.id)).length;
  if (unk) { const p = document.createElement('p'); p.className = 'fine2'; p.textContent = `❓ まだ おしえてもらって いない レシピ：${unk}こ（セイママや メイに「りょうりを おしえて」）`; box.appendChild(p); }
}
function makeDish(r) {
  const free = cookCtx === 'sei', tools = cookTools();
  if (!toolOk(r.need, tools)) { toast(`${NEED_LABEL[r.need]}が ひつようだよ`, 2200); sfx('tap'); return; }
  if (!free && missingIng(S, r).length) { toast('ざいりょうが たりないよ。ポンの おみせ「しょくざい」や はたけで そろえよう', 2600); sfx('tap'); return; }
  if (cookActBusy) return; cookActBusy = true;
  $('cook').classList.add('hidden');
  playCookAct(r, { ings: Object.keys(r.ing).map(i => ingName(i).emoji), sound: cookSfx, onDone: () => { cookActBusy = false; finishDish(r, free); } });
}
let cookActBusy = false;
function finishDish(r, free) {
  const res = cookDish(S, r, free);
  sfx('heart'); track('cook-' + r.id);
  tmp.copy(player.root.position); tmp.y += 1.8; spawnFx(world.group, 'heart', tmp, 0.9);
  toast(`${r.emoji} ${r.name}、できあがり！<br><small>${r.line}</small>${res.first ? '<br><small>★ はじめて つくったよ！</small>' : ''}`, 3600);
  if (res.first) addDiary(`${r.name}を はじめて つくった。${free ? 'セイママの だいどころで いっしょに。' : ''}`);
  if (res.levelUp) setTimeout(() => { toast(`🍳 りょうりレベルが ${res.levelUp} に なったよ！<br>「${COOK_LV[res.levelUp - 1].name}」`, 3600); sfx('catch'); }, 1800);
  questEvent('cook', r.id);
  if (cookCtx === 'fire' && fireTime() && (r.id === 'yakiimo' || r.id === 'yakiguri')) fireShare(r);
  save(); $('cook').classList.remove('hidden'); renderCook();
}
// やきいもタイム: たきびの まわりの みんなで わけっこ (なかよし +2、いる ともだちの ぶん)
function fireShare(r) {
  const c = ensureCook(S); if ((c.dishes[r.id] || 0) <= 0) return;
  const near = ORDER.filter(i => npcs[i].root.visible && !npcs[i].schedPose && npcs[i].root.position.x < 300 && Math.hypot(npcs[i].root.position.x - world.campfire.x, npcs[i].root.position.z - world.campfire.z) < 6.5);
  if (!near.length) return;
  c.dishes[r.id]--;
  for (const id of near) { S.friend[id] = Math.min(MAX_PTS, (S.friend[id] || 0) + 2); const p = npcs[id].root.position; tmp.set(p.x, 2.2, p.z); spawnFx(world.group, 'heart', tmp, 0.9); }
  setTimeout(() => toast(`${r.emoji} ${near.map(i => CHARS[i].name).join('・')}と わけっこ！「ほくほく〜」<br><small>なかよし ♥ +2</small>`, 3600), 2600);
  addDiary(`たきびで ${r.name}を ${near.map(i => CHARS[i].name).join('・')}と わけっこした。`);
}
function eatDish(r) {
  const c = ensureCook(S); if ((c.dishes[r.id] || 0) <= 0) return;
  c.dishes[r.id]--; sfx('pick');
  const near = ORDER.filter(i => npcs[i].root.visible && !npcs[i].schedPose && Math.hypot(npcs[i].root.position.x - player.root.position.x, npcs[i].root.position.z - player.root.position.z) < 9 && (place === 'in' ? npcs[i].root.position.x > 300 : npcs[i].root.position.x < 300));
  let msg = `${r.emoji} ${r.name}を たべたよ。${r.line}`;
  if (near.length) {
    for (const id of near) { S.friend[id] = Math.min(MAX_PTS, (S.friend[id] || 0) + 2); const p = npcs[id].root.position; tmp.set(p.x, 2.2, p.z); spawnFx(world.group, 'heart', tmp, 0.9); }
    msg += `<br><small>${near.map(i => CHARS[i].name).join('・')}も ひとくち！ ♥</small>`;
  }
  toast(msg, 3400); speak(r.line, 1.3); save(); renderCook();
}
// りょうりを おしえて (セイママ・メイ)
const COOK_CHIP = '🍳 りょうりを おしえて';
function teachTalk(id) {
  const lv = level(S.friend[id] || 0), st = teachStatus(S, id, lv), mei = id === 'mei';
  if (st.ready) {
    const r = st.ready; ensureCook(S).recipes.push(r.id);
    npcSay(id, mei ? `…しょうがないわね。${r.emoji}${r.name}、おしえてあげる。${r.tl}` : `${r.emoji}${r.name}ね。${r.tl}`);
    addMsg(id, 'sys', `📖 レシピ「${r.name}」を おぼえたよ！　${NEED_LABEL[r.need]}で つくれるよ`);
    sfx('heart'); addDiary(`${CHARS[id].name}から「${r.name}」の つくりかたを おそわった。`);
    if (place === 'in' && inKind === 'sei') addMsg(id, 'sys', '🍳 セイママの だいどころで いっしょに つくれるよ（「りょうりする」ボタン）');
    track('cook-learn'); save(); return;
  }
  if (st.next) {
    const r = st.next, needF = lv < r.teach.f;
    npcSay(id, needF ? (mei ? '…まだ おしえられないわ。もうすこし なかよくなってからよ。' : 'そうね…もうすこし なかよくなったら、とっておきを おしえるわね。')
      : (mei ? '…まだ だめ。もうちょっと おりょうりの れんしゅうを してから きなさいよ。' : 'もうすこし おりょうりに なれてからに しましょう。まずは いまの レシピを たくさん つくってみてね。'));
    if (!needF) addMsg(id, 'sys', `🍳 つぎは りょうりレベル ${r.lv} で おしえてもらえるよ`);
    return;
  }
  npcSay(id, mei ? '…わたしの レシピは もう ぜんぶ おしえたわよ。あとは じぶんで くふう しなさい。' : 'わたしの レシピは もう ぜんぶ おしえたわ。じょうずに なったわね。');
}

// テスト用フック
window.__poko = { world, fireTime, openChat, openTree, hideMarks: () => ORDER.forEach(id => { const P = npcs[id]; if (P.marks) for (const s of Object.values(P.marks)) s.visible = false; }), npcSet: (id, x, z, ry = 0) => { const q = npcs[id]; q.root.visible = true; q.root.position.set(x, 0, z); q.root.rotation.y = ry; q.schedPose = null; q.still = true; q.leaving = false; q.target = null; q.wait = 999; }, npcPos: id => { const q = npcs[id].root; return [q.visible, q.position.x, q.position.z]; }, openShop, shopTabSet: t => { shopTab = t; renderShop(); }, cookCtxNow, openCook, ensureCook, RECIPES, refreshMarkers, enterHouse, exitHouse, syncNpcs, checkMeal, interior, qList: () => QS().map(q => [q.id, q.giver, qStatus(q)]), completeQ: id => completeQuest(QS().find(q => q.id === id)), placeAt: (id, x, z, r = 0) => { const it = { id, x, z, r }; if (!room.canPlace(it, -1)) return false; S.home.items.push(it); decoSel = S.home.items.length - 1; refreshRoom(); sfx('pick'); renderDeco(); return true; }, openSeedPick, farmNearIdx, chaoAI, sowPlot, waterPlot, harvestPlot, removeBug, refreshFarm, room, enterHome, exitHome, openDeco, closeDeco, placeNew, moveSel, buildStage, buyFurn, renderShop, applyHome, isAudioRunning, portraits, openShop, closeShop, startSleep, wakeUp, get sleeping() { return sleeping; }, get mode() { return mode; }, get S() { return S; }, npcs, player: () => player, openChat, playScene, SCENES, theater, camera, renderer, world };
