// TikTok(たて 1080x1920)用の ゲーム映像を、こえの ながさに あわせて 撮影する
//   使い方: python3 -m http.server 8765 (リポジトリの ルート) → VOICE=<こえの フォルダ> OUT=<出力> node capture.mjs <場面id>...
//   STILL=1 で 各場面 4まいだけ (画角の かくにん用)。PLAYWRIGHT=<index.mjs の パス> で Playwright を しらせる
import fs from 'fs';
const { chromium } = await import(process.env.PLAYWRIGHT || '/opt/node22/lib/node_modules/playwright/index.mjs');
const S = JSON.parse(fs.readFileSync(new URL('./script.json', import.meta.url)));
const VOICE = process.env.VOICE, OUT = process.env.OUT;
const DUR = JSON.parse(fs.readFileSync(`${VOICE}/durations.json`));
export const FPS = 30, LEAD = 0.25, GAP = 0.3, TAIL = 0.4;
const EXTRA = { chat: 1.4, bell: 1.4, cta: 2.2 };   // 画面の うごきを 見せる ぶん
export function timeline(sc) {
  let at = LEAD;
  const lines = sc.lines.map(([who, , sub], k) => { const L = { who, sub, at, len: DUR[`${sc.id}_${k}`] }; at += L.len + GAP; return L; });
  return { lines, dur: at - GAP + TAIL + (EXTRA[sc.id] || 0) };
}

const CREDIT = Object.values(S.voices).map(v => `VOICEVOX:${v.name}`).join(' ／ ');
const SUB_TOP = { chat: 1 };   // がめんの したに パネルが でる 場面は、じまくを うえに
const CSS = `
*{font-family:"M PLUS Rounded 1c",sans-serif!important}
#hint,#questBar,.th-bar,#joy,#rotBtns,#btnTalk{display:none!important}
#tk-head{position:fixed;left:50%;top:78px;transform:translateX(-50%);z-index:500;pointer-events:none;white-space:pre;text-align:center;background:#ff7f98;color:#fff;border:4px solid #fff;border-radius:26px;padding:.15em .9em;font-weight:800;font-size:34px;line-height:1.3;box-shadow:0 6px 16px #0004}
#tk-head.new{background:#d9452f;border-color:#ffd84d}
#tk-sub{position:fixed;left:14px;right:40px;z-index:500;pointer-events:none;text-align:center;bottom:205px}
#tk-sub.top{bottom:auto;top:165px}
#tk-sub b{display:block;white-space:pre;font-weight:800;font-size:31px;line-height:1.4;color:#5a4636;background:#fffffff5;border:4px solid #ffb3c1;border-radius:22px;padding:.25em .3em;box-shadow:0 6px 16px #0004}
#tk-fade{position:fixed;inset:0;z-index:600;background:#fff;pointer-events:none;opacity:0}
#tk-end{position:fixed;left:30px;right:30px;top:120px;z-index:450;text-align:center;background:#fffdf7f2;border:5px solid #ff8fa3;border-radius:34px;padding:22px 10px;box-shadow:0 10px 30px #0005;color:#5a4636;font-weight:800}
#tk-end h1{margin:0;font-size:38px;color:#ff6f8b}#tk-end p{margin:12px 0 0;font-size:25px}
#tk-end .url{display:inline-block;background:#5a4636;color:#fff;border-radius:99px;padding:.25em .8em;font-size:26px}
#tk-end small{display:block;margin-top:16px;font-size:11.5px;color:#8a7a6a}`;

// がめんの じかんを こちらで すすめる (rAF・タイマー・CSSアニメを ぜんぶ コマ送りに する)
const CLOCK = () => {
  let t = 0, virt = false, seq = 1e7, cbs = [], timers = [];
  const rST = window.setTimeout.bind(window), rCT = window.clearTimeout.bind(window);
  window.requestAnimationFrame = f => { cbs.push(f); return cbs.length; };
  window.cancelAnimationFrame = () => {};
  performance.now = () => t;
  window.setTimeout = (f, ms, ...a) => { if (!virt) return rST(f, ms, ...a); timers.push({ id: ++seq, at: t + (ms || 0), f, a }); return seq; };
  window.clearTimeout = id => { if (id >= 1e7) timers = timers.filter(x => x.id !== id); else rCT(id); };
  window.__virt = () => { virt = true; };
  window.__step = ms => {
    t += ms;
    for (;;) { const due = timers.filter(x => x.at <= t).sort((a, b) => a.at - b.at)[0]; if (!due) break; timers = timers.filter(x => x !== due); due.f(...due.a); }
    const list = cbs; cbs = []; list.forEach(f => f(t));
    for (const an of document.getAnimations()) { if (an.__t0 === undefined) { an.pause(); an.__t0 = t; } an.currentTime = t - an.__t0; }
  };
};

const SET = { hook: ['none', '14'], island: ['none', '11'], friends: ['none', '15'], chat: ['none', '14'], life: ['none', '13'], winter: ['nenmatsu', '12'], bell: ['nenmatsu', '17', 'omisoka'], count: ['newyear', '19', 'ganjitsu'], kuji: ['newyear', '11', 'ganjitsu'], cta: ['none', '17'] };
const lerp = (a, b, u) => a + (b - a) * u, ease = u => u * u * (3 - 2 * u);
const l3 = (a, b, u) => a.map((v, i) => lerp(v, b[i], u));

async function run(sc) {
  const id = sc.id, { lines, dur } = timeline(sc), n = Math.round(dur * FPS);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await (await b.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2, hasTouch: true, locale: 'ja-JP' })).newPage();
  p.on('pageerror', e => console.log(id, 'PAGEERR', e.message));
  await p.route(/goatcounter|gc\.zgo|ytimg/, r => r.abort());
  await p.addInitScript(CLOCK);
  const E = (f, a) => p.evaluate(f, a);
  const boot = async () => { for (let i = 0; i < 20; i++) { await E(() => __step(50)); await p.waitForTimeout(60); } };
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(800); await boot();
  const [event, time, special = 'none'] = SET[id];
  await E(async ([event, time, special]) => {
    const O = (await import('./js/models.js')).AVATAR_OPTS, d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    localStorage.setItem('poko-island-save-v1', JSON.stringify({ v: 1, created: true, lastDay: today, avatar: { name: 'みどり', skin: O.skin[1], hair: 'short', hairColor: O.hairColor[1], outfit: O.outfit[0] }, friend: { poko: 30, mei: 30, sei: 30 }, firstDone: { poko: 1, mei: 1, sei: 1 }, flowers: 320, rod: 3, pos: { x: 0, z: 12, ry: 3.14 }, settings: { time, sound: false, bgm: false, event, special, stats: false } }));
  }, [event, time, special]);
  await p.reload(); await p.waitForTimeout(800); await boot();
  await E(() => document.getElementById('btnContinue').click()); await boot(); await boot();
  await p.addStyleTag({ content: CSS });
  await E(() => { for (const i of ['tk-head', 'tk-sub', 'tk-fade']) { const d = document.createElement('div'); d.id = i; document.body.appendChild(d); } __virt(); });
  await E(([h]) => { const el = document.getElementById('tk-head'); el.textContent = h; el.style.display = h ? '' : 'none'; if (h.startsWith('NEW')) el.classList.add('new'); }, [sc.head]);

  const hud = on => E(on => { for (const i of ['hud', 'toast']) { const el = document.getElementById(i); if (el) el.style.visibility = on ? '' : 'hidden'; } }, on);
  const cam = (pos, look) => E(([pos, look]) => { __poko.debugCam = pos ? { pos, look } : null; }, [pos, look]);
  // 出演する こ だけ 立たせる (ほかは かくす)。spots = { id: [x, z, むき] }
  const cast = (spots, names = false) => E(([spots, names]) => { for (const k of Object.keys(__poko.npcs)) { if (spots[k]) __poko.npcSet(k, ...spots[k]); else __poko.npcs[k].root.visible = false; } __poko.hideMarks(); if (!names) for (const k of Object.keys(spots)) for (const c of __poko.npcs[k].root.children) if (c.isSprite) c.visible = false; }, [spots, names]);
  const me = (x, z, ry = 3.14, show = true) => E(([x, z, ry, show]) => { const r = __poko.player().root; r.position.set(x, 0, z); r.rotation.y = ry; r.visible = show; }, [x, z, ry, show]);
  const click = sel => E(sel => { const el = document.querySelector(sel); if (el) el.click(); }, sel);
  const shots = {};

  shots.hook = async (i, u) => {
    if (i === 0) { await hud(false); await me(30, 30, 0, false); }
    await cast({ poko: [0, 14, 0] });
    if (i % 45 === 1) await E(() => { __poko.npcs.poko.hop = 0.9; });
    await cam(l3([0, 2.6, 19.6], [0, 2.1, 18.2], ease(u)), [0, 1.35, 14]);
  };
  shots.island = async (i, u) => {
    if (i === 0) { await hud(false); await E(() => { const r = __poko.player().root; r.visible = true; }); }
    const A = [[70, 64, 84], [4, 56, 66], [-62, 44, 54]], L = [[10, 0, 10], [-10, 0, 4], [-68, 0, 4]], v = ease(u) * 0.85;
    const k = v < 0.5 ? 0 : 1, w = (v - k * 0.5) * 2;
    await cam(l3(A[k], A[k + 1], w), l3(L[k], L[k + 1], w));
  };
  shots.friends = async (i, u) => {
    if (i === 0) { await hud(false); await me(30, 30, 0, false); }
    const trio = { poko: [-1.5, 15.2, 0.15], mei: [0.3, 14.4, 0], sei: [2.0, 13.0, -0.2] };
    const more = i >= Math.round(lines[1].at * FPS);   // 2つめの セリフで 仲間が ふえる
    await cast(more ? { ...trio, rin: [-2.4, 12.6, 0.25], pa: [-0.9, 16.8, 0.1], pon: [0.6, 12.0, 0], nami: [1.7, 16.4, -0.2], kuro: [-3.0, 15.6, 0.35] } : trio, true);
    if (i === 0) await E(() => { for (const c of __poko.npcs.sei.root.children) if (c.isSprite) c.position.y *= 0.84; });
    if (more) await E(() => { for (const k of ['rin', 'pa', 'pon', 'nami', 'kuro']) for (const c of __poko.npcs[k].root.children) if (c.isSprite) c.visible = false; });
    if (i === Math.round(lines[1].at * FPS)) await E(() => { for (const k of ['rin', 'pa', 'pon', 'nami', 'kuro']) __poko.npcs[k].hop = 0.9; });
    await cam(l3([0.3, 6, 28], [0.2, 5.2, 26], ease(u)), [0.2, 1.9, 14]);
  };
  shots.chat = async i => {
    if (i === 0) { await cast({ poko: [0, 13, 0] }); await me(0.4, 15.4); await E(() => { __poko.debugCam = null; __poko.openChat('poko'); }); }
    await E(() => { __poko.npcSet('poko', 0, 13, 0); __poko.hideMarks(); });
    if (i === 6) await E(() => { document.getElementById('chatLog').innerHTML = ''; });
    const word = 'かわいいね';
    if (i >= 18 && i < 18 + word.length * 4 && (i - 18) % 4 === 0) await E(t => { document.getElementById('chatInput').value = t; }, word.slice(0, (i - 18) / 4 + 1));
    if (i === 46) await click('#chatSend');
  };
  shots.life = async i => {
    const half = Math.round(lines[1].at * FPS), a = Math.round(half * 0.52), c = half + Math.round((n - half) * 0.45);
    if (i === 0) { await hud(true); await cast({}); await E(() => { __poko.debugCam = null; window.__rnd = Math.random; Math.random = () => (document.getElementById('fishMsg').textContent.includes('なげる') ? 0.02 : 0.88); }); await me(9, 13.4); }
    if (i === 0) {   // あたりが くる 直前まで、撮らずに すすめておく
      await click('#btnFish');
      for (let k = 0; k < 900 && await E(() => document.getElementById('btnReel').classList.contains('hidden')); k++) await E(() => __step(1000 / 30));
      await E(() => { __poko.debugCam = { pos: [9, 11.5, 20], look: [9, 0.4, 11] }; });
    }
    if (i < a) {   // つり
      if (i === 14) await click('#btnReel');
    } else if (i < half) {   // はたけ
      if (i === a) await E(() => {
        document.getElementById('ccQuit')?.click(); Math.random = window.__rnd;
        const S = __poko.S; S.farm.seeds = { carrot: 3, tomato: 3 };
        for (let k = 0; k < 6; k++) S.farm.plots[k] = { c: ['carrot', 'tomato', 'strawberry'][k % 3], w: Date.now() - 60 * 60e3, bf: -1, bg: false, pk: 0 };
        __poko.refreshFarm();
        const f = __poko.world.farm.plots[0]; __poko.player().root.position.set(f.x + 0.5, 0, f.z + 1.7);
        __poko.debugCam = { pos: [-58, 13, 28], look: [-58, 0.3, 14.5] };
      });
    } else if (i < c) {   // りょうり
      if (i === half) {
        await E(() => { __poko.debugCam = null; const C = __poko.ensureCook(__poko.S); __poko.player().root.position.set(0, 0, 12); });
        await E(async () => { const { playCookAct } = await import('./js/cookact.js'); const R = __poko.RECIPES.find(r => r.id === 'yakiimo') || __poko.RECIPES[0]; playCookAct(__poko.RECIPES.find(r => r.how === 'やく') || R, { ings: ['🥚', '🌾'], onDone: () => {} }); });
      }
    } else {   // おうち
      if (i === c) await E(() => {
        document.getElementById('cookAct').classList.add('hidden');
        const S = __poko.S; S.home.stage = 3; S.home.styles.push('pink'); S.home.style = 'pink'; S.home.guests = ['poko', 'mei'];
        const L = [['rugr', 0.5, -1.5, 0], ['sofa', 0.5, -4.18, 0], ['table', 0.5, -1.5, 0], ['cushion', -1.0, -1.4, 0], ['bookshelf', -6.18, -4.53, 0], ['plant', -4.5, -4.53, 0], ['piano', 6.03, -4.38, 0], ['bed', -5.83, 1.0, 1], ['lamp', -6.75, 3.6, 0], ['rocker', 6.53, 1.8, 3]];
        for (const [k] of L) S.home.have[k] = (S.home.have[k] || 0) + 1;
        __poko.world.setHome(3); __poko.applyHome(); const d = __poko.world.homeDoorPos(3); __poko.player().root.position.set(d.x, 0, d.z + 1.2); __poko.enterHome();
        for (const [k, x, z, r] of L) __poko.placeAt(k, x, z, r);
      });
      if (i > c) await hud(false);
    }
  };
  let K = null;
  shots.winter = async (i, u) => {
    if (i === 0) { await hud(false); K = await E(() => __poko.world.kotatsu); await me(30, 30, 0, false); }
    const { x, z } = K;
    await cast({ poko: [x - 1.6, z + 1.2, 0.6], mei: [x + 1.7, z + 0.9, -0.7], sei: [x - 0.3, z - 2.0, 0] });
    await cam(l3([x - 1.5, 11, z + 8.5], [x - 0.5, 9, z + 8], ease(u)), [x, 0.5, z - 0.2]);
  };
  let B = null;
  shots.bell = async (i, u) => {
    if (i === 0) { await hud(true); await click('#btnNy'); B = await E(() => ({ x: __poko.world.bell.x, z: __poko.world.bell.z })); await E(() => { const t = document.getElementById('toast'); t.classList.add('hidden'); }); }
    const { x, z } = B;
    await E(() => { __poko.hideMarks(); for (const k of ['poko', 'mei', 'sei']) for (const c of __poko.npcs[k].root.children) if (c.isSprite) c.visible = false; });
    await cam(l3([x + 2.5, 6, z + 14], [x + 1, 5, z + 11.5], ease(u)), [x, 1.6, z]);
    if (i === 20 || i === 68 || i === 116) await click('#btnNy');
  };
  shots.count = async (i, u) => {
    const t = i / FPS, two = lines[1], three = lines[2];
    if (i === 0) { await hud(false); await me(30, 30, 0, false); }
    await cast({ poko: [-1.3, 14.4, 0.2], mei: [0.3, 13.4, 0], sei: [2.0, 12.4, -0.2] });
    await cam(l3([0.2, 7, 27], [0.2, 6, 24], ease(u)), [0.2, 2.2, 13]);
    const html = t >= three.at ? '<small>🎍 2027年</small><b class="ake">あけまして<br>おめでとう！</b>' : t >= two.at ? `<small>としこしまで</small><b>${Math.max(1, 3 - Math.floor((t - two.at) / (two.len / 3)))}</b>` : '<small>もうすぐ としこし！</small>';
    await E(h => { const el = document.getElementById('countdown'); el.classList.remove('hidden'); el.style.top = '32%'; if (el.__h !== h) { el.__h = h; el.innerHTML = h; } }, html);
    if (i === Math.round(three.at * FPS)) await E(async () => { const { fireworks } = await import('./js/newyear.js'); fireworks(9000); for (const k of ['poko', 'mei', 'sei']) __poko.npcs[k].hop = 2.5; });
  };
  shots.kuji = async i => {
    if (i === 0) { await hud(true); await click('#btnNy'); await E(() => { __poko.debugCam = null; }); }
    if (i === 18) await click('#btnNy');
    if (i === Math.round(n * 0.45)) await E(() => { const r = Math.random; Math.random = () => 0.01; document.getElementById('omairiDraw').click(); Math.random = r; });
    if (i % 2 === 0) await E(() => __poko.hideMarks());
  };
  shots.cta = async (i, u) => {
    if (i === 0) {
      await hud(false); await me(30, 30, 0, false);
      await E(credit => { const d = document.createElement('div'); d.id = 'tk-end'; d.innerHTML = '<h1>ポコのちいさなしま</h1><p>無料・アプリのダウンロードなし</p><p class="url">pokos-little-days.com</p><p>🐼 スマホのブラウザで あそべるよ</p><small></small>'; d.querySelector('small').textContent = credit; document.body.appendChild(d); }, CREDIT);
    }
    await cast({ poko: [-1.3, 15, 0.15], mei: [0.3, 14.2, 0], sei: [2.0, 13.0, -0.2] });
    await cam(l3([0.2, 6.5, 29], [0.2, 5.8, 27], ease(u)), [0.2, 2.9, 14]);
  };

  const dir = `${OUT}/${id}`; fs.mkdirSync(dir, { recursive: true });
  const still = process.env.STILL && new Set(process.env.STILL.includes(',') ? process.env.STILL.split(',').map(Number) : [Math.round(n * 0.12), Math.round(n * 0.4), Math.round(n * 0.65), n - 6]);
  let shown = -1;
  for (let i = 0; i < n; i++) {
    const t = i / FPS;
    await shots[id](i, i / n);
    let li = -1; lines.forEach((l, k) => { if (t >= l.at - 0.08) li = k; });
    if (li !== shown && li >= 0) {
      shown = li; const l = lines[li];
      await E(([sub, top, id]) => { const el = document.getElementById('tk-sub'); el.classList.toggle('top', top); el.innerHTML = '<b></b>'; el.querySelector('b').textContent = sub; el.style.bottom = id === 'cta' ? '150px' : ''; }, [l.sub, !!SUB_TOP[id], id]);
    }
    if (i % 50 === 25) await E(() => { for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { key: 'Shift' })); });
    const fade = Math.max(0, 1 - i / 5, id === 'cta' ? 0 : (i - (n - 5)) / 5);
    await E(f => { document.getElementById('tk-fade').style.opacity = Math.min(1, f) * 0.85; __step(1000 / 30); }, fade);
    if (!still || still.has(i)) await p.screenshot({ path: `${dir}/f${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 90 });
  }
  console.log(id, 'done', n, 'frames');
  await b.close();
}
const want = process.argv.slice(2);
for (const sc of S.scenes) if (!want.length || want.includes(sc.id)) await run(sc);
