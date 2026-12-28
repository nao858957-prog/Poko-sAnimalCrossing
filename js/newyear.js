// としこし・お正月: おみくじ と はなび (がめんに かさねる)

export const BELL_GOAL = 8;   // じょやの かね (108かいは たいへんなので、すえひろがりの 8かい)

const KUJI = [
  { rank: '大吉', w: 30, f: 30, text: 'とっても いい 一年に なりそう！ あいたい ともだちに あえるよ。', who: 'ポコ「やったの〜！ いちばん いい やつ なの！」' },
  { rank: '中吉', w: 30, f: 20, text: 'あたたかい できごとが ゆっくり やってくるよ。', who: 'セイママ「こたつみたいな、ぽかぽかの一年ね。」' },
  { rank: '小吉', w: 25, f: 15, text: 'ちいさな しあわせを たくさん みつけられるよ。', who: 'メイ「…ちいさいのも、集めたら大きいんだから。」' },
  { rank: '吉', w: 15, f: 10, text: 'のんびり すごすと いい ことが あるよ。', who: 'ポン「あせらず いくのが いちばんだぽん！」' },
];
const LUCKY = ['みかん', 'あかい マフラー', 'どんぐり', 'ささの は', 'あたたかい おちゃ', 'しろい はな', 'おもち', 'まるい いし'];

export function drawOmikuji(rand = Math.random) {
  let r = rand() * KUJI.reduce((s, k) => s + k.w, 0);
  const i = KUJI.findIndex(k => (r -= k.w) < 0);
  return { i: Math.max(0, i), l: Math.floor(rand() * LUCKY.length) };
}
export const omikuji = ({ i, l }) => ({ ...KUJI[i], lucky: LUCKY[l] });

// はなび (ぜんがめんの canvas。タッチは じゃま しない)
let cv = null, sparks = [], until = 0, raf = 0, nextShot = 0, last = 0;
const COLORS = ['#ff6b81', '#ffd84d', '#7ee8a2', '#6ecbff', '#d59bff', '#ffffff', '#ffa14d'];
function shot(w, h) {
  const x = w * (0.15 + Math.random() * 0.7), y = h * (0.1 + Math.random() * 0.35), c = COLORS[Math.floor(Math.random() * COLORS.length)];
  const R = Math.min(w, h) * (0.28 + Math.random() * 0.15);
  for (let i = 0; i < 56; i++) {
    const a = i / 56 * Math.PI * 2, v = R * (i % 2 ? 1 : 0.62);
    sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 1.3 + Math.random() * 0.4, c });
  }
}
function step(now) {
  const g = cv.getContext('2d'), w = cv.width, h = cv.height, dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  g.clearRect(0, 0, w, h);
  if (now < until && now > nextShot) { shot(w, h); nextShot = now + 420 + Math.random() * 380; }
  sparks = sparks.filter(p => (p.life += dt) < p.max);
  for (const p of sparks) {
    p.vx *= 1 - 1.8 * dt; p.vy = p.vy * (1 - 1.8 * dt) + h * 0.07 * dt;
    p.x += p.vx * dt * 1.6; p.y += p.vy * dt * 1.6;
    g.globalAlpha = Math.max(0, 1 - p.life / p.max);
    g.fillStyle = p.c;
    g.beginPath(); g.arc(p.x, p.y, Math.max(2, w * 0.006), 0, 7); g.fill();
  }
  if (now < until || sparks.length) raf = requestAnimationFrame(step);
  else { cancelAnimationFrame(raf); raf = 0; cv.remove(); cv = null; }
}
export function fireworks(ms = 6000) {
  if (!cv) {
    cv = document.createElement('canvas'); cv.id = 'fireworks';
    cv.width = innerWidth; cv.height = innerHeight;
    document.body.appendChild(cv);
  }
  until = performance.now() + ms; nextShot = 0;
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
}
