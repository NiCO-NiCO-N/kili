// 离线跑 measureInk：从 index.html 抠出测量代码 + 墨迹生成器，对九个预设打一张读数表。
// 存在理由：面板上的读数要开浏览器、截图、人眼读；写 plan 时需要一张能排序的表。
// 与浏览器里跑的是同一份代码（同一段字符串），不是 python 复刻。
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'index.html');
const s = fs.readFileSync(SRC, 'utf8');

// 按大括号配平抠一个顶层函数
function grab(name) {
  const key = 'function ' + name + '(';
  const a = s.indexOf(key);
  if (a < 0) throw new Error('找不到函数: ' + name);
  let i = s.indexOf('{', a), depth = 0;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) break; }
  }
  return s.slice(a, i + 1);
}

const NAMES = ['clamp', 'sm01', 'topSpec', 'cholSolve', 'resampleStroke', 'measureInk',
  'twinPts', 'ringPts', 'starPts', 'spiralPts', 'ellPts', 'discPts', 'plumePts', 'sigilPts', 'emberPts'];
const block = NAMES.map(grab).join('\n\n');

const QS = { get: k => (k === 'nl' ? '5' : k === 'jit' ? '0' : null) };
const F = new Function('QS', block + '\nreturn {' + NAMES.join(', ') + '};')(QS);

const P = {
  '环': [{ pts: F.ringPts(0.72) }],
  '盘': [{ pts: F.discPts(0.70) }],
  '三瓣': [{ pts: F.starPts(0.68, 3) }],
  '涡': [{ pts: F.spiralPts(2.4, 0.72) }],
  '椭圆': [{ pts: F.ellPts(0.82, 0.42) }],
  '法阵': F.sigilPts(),
  '羽流': F.plumePts(),
  '焰': F.emberPts(),
  '双子': F.twinPts(),
};

const rows = [];
for (const [name, strokes] of Object.entries(P)) {
  const M = F.measureInk(strokes);
  if (!M) { rows.push({ name, err: 'null' }); continue; }
  const ph = M.phase.map(v => +v.toFixed(2));
  rows.push({
    name, ph,
    phSum: +ph.reduce((a, b) => a + b, 0).toFixed(2),
    neutral: +(1 - ph.reduce((a, b) => a + b, 0)).toFixed(2),
    gap: +M.gap.toFixed(3), aim: +M.aim.toFixed(3),
    stress: +M.stress.toFixed(2), curv: +M.curv.toFixed(2),
    fillCov: +M.fillCov.toFixed(2), closed: M.closed ? 1 : 0,
    bond: +M.bond.toFixed(2), heat: +M.heat.toFixed(2),
    detail: +M.detail.toFixed(2), cont: +M.cont.toFixed(2),
    conc: +M.conc.toFixed(2),
    struct: +M.struct.toFixed(2), charge: +M.charge.toFixed(2),
    twist: +M.twist.toFixed(2), spin: +M.spin.toFixed(2),
    aniso: +M.aniso.toFixed(2), squash: +M.squash.toFixed(2),
    shells: M.shells, shN: M.sh ? M.sh.n : 0, rdOn: M.sh ? (M.sh.rdOn ? 1 : 0) : 0,
    fill: +M.fill.toFixed(2), hollow: M.hollow ? 1 : 0,
    density: +M.density.toFixed(2), grain: +M.grain.toFixed(2),
    core: +M.core.toFixed(2), sigma: +M.sigma.toFixed(1), life: +M.life.toFixed(1),
    multi: M.multi || 0,
  });
}

// 一行一个预设，列多了换着打
function table(cols) {
  return cols.join('\t') + '\n' +
    rows.map(r => cols.map(c => c === 'phase' ? r.ph.join('/') : String(r[c])).join('\t')).join('\n');
}
console.log('=== 材质 / 相态 ===');
console.log(table(['name', 'phase', 'phSum', 'neutral', 'stress', 'curv', 'fillCov', 'closed',
  'struct', 'charge', 'detail', 'cont']));
console.log('\n=== 形状参数 ===');
console.log(table(['name', 'bond', 'heat', 'twist', 'spin', 'aniso', 'squash', 'shells', 'shN', 'rdOn',
  'fill', 'hollow', 'density', 'grain', 'core', 'sigma', 'life', 'multi']));

// 相态向量的两两距离（L1）：盘/涡/焰 是否真的是同一个材质
console.log('\n=== 相态向量 L1 距离矩阵 ===');
const names = rows.map(r => r.name);
const dist = (a, b) => a.ph.reduce((s, v, i) => s + Math.abs(v - b.ph[i]), 0).toFixed(2);
console.log(['', ...names].join('\t'));
for (const a of rows) console.log([a.name, ...rows.map(b => dist(a, b))].join('\t'));
