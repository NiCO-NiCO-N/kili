// 从 index.html 里抠出墨迹生成函数，跑一遍，dump 成 JSON。
// 为什么不在 python 里复刻：复刻出来的东西和浏览器里跑的不是同一份代码，
// 一旦某个预设改了（比如 plumePts 的锥形系数），离线量出来的剖面就悄悄对不上了。
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'index.html');
let s = fs.readFileSync(SRC, 'utf8');

// 抠 ringPts .. sigilPts 这一段（七个函数是连续的一段）
const a = s.indexOf('function twinPts(');
const b = s.indexOf('const INK_DEMOS');
if (a < 0 || b < 0) throw new Error('定位失败');
const block = s.slice(a, b);

// 桩：QS 只被 plumePts(?nl) 与 sigilPts(?jit) 读
const QS = { get: k => (k === 'nl' ? '5' : k === 'jit' ? '0' : null) };

const fn = new Function('QS', block + '\nreturn {ringPts,starPts,spiralPts,ellPts,discPts,plumePts,sigilPts,emberPts,twinPts};');
const F = fn(QS);

const P = {
  '环': [F.ringPts(0.72)],
  '盘': [F.discPts(0.70)],
  '三瓣': [F.starPts(0.68, 3)],
  '涡': [F.spiralPts(2.4, 0.72)],
  '椭圆': [F.ellPts(0.82, 0.42)],
  '法阵': F.sigilPts(),
  '羽流': F.plumePts(),
  '焰': F.emberPts(),
  '双子': F.twinPts(),
};

const out = {};
for (const [k, strokes] of Object.entries(P)) {
  out[k] = strokes.map(st => (st.pts || st).map(p => [p.x, p.y]));
}
fs.writeFileSync(path.join(__dirname, '_ink.json'), JSON.stringify(out));
console.log(Object.entries(out).map(([k, v]) =>
  `${k}: ${v.length} 笔 / ${v.reduce((n, s) => n + s.length, 0)} 点`).join('\n'));
