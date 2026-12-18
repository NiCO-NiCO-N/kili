// 离线跑 measureInk：从 index.html 抠出测量代码 + 墨迹生成器，对九个预设打一张读数表。
// 存在理由：面板上的读数要开浏览器、截图、人眼读；写 plan 时需要一张能排序的表。
// 与浏览器里跑的是同一份代码（同一段字符串），不是 python 复刻。
// v1.16：墨迹读数 21 维（拓扑 5 + 形态 16）；相态 5 数（热 / 键 / 晶 / 浆 / 流）属世界，不在这张表里。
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
function grabConst(name) {
  const key = 'const ' + name + ' = ';
  const a = s.indexOf(key);
  if (a < 0) throw new Error('找不到常量: ' + name);
  let i = a + key.length, depth = 0;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (c === '/' && s[i + 1] === '*') { i += 2; while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++; i++; continue; }
    if (c === "'" || c === '"' || c === '`') {
      const q = c; i++;
      while (i < s.length && s[i] !== q) { if (s[i] === '\\') i++; i++; }
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === ';' && depth === 0) break;
  }
  return s.slice(a, i + 1);
}

// measureInk 的 M.term 现在要 flowerTraits（花瓣数 → rep 的 n）；flowerTraits 读世界的 5 数（缺省 = 土）
const NAMES = ['clamp', 'sm01', 'topSpec', 'cholSolve', 'resampleStroke', 'inkLogic', 'inkTerm', 'sigPretty', 'measureInk',
  'flowerTraits', 'readParams',
  'twinPts', 'ringPts', 'starPts', 'spiralPts', 'ellPts', 'discPts', 'plumePts', 'sigilPts', 'emberPts'];
const block = NAMES.map(grab).join('\n\n') + '\n\n' + grabConst('WRULES') + '\n' + grabConst('TERRAINS');

const QS = { get: k => (k === 'nl' ? '5' : k === 'jit' ? '0' : null) };
const P = { texW: 1.0 };
const F = new Function('QS', 'P', block + '\nreturn {' + NAMES.join(', ') + '};')(QS, P);

const P0 = {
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
for (const [name, strokes] of Object.entries(P0)) {
  const M = F.measureInk(strokes);
  if (!M) { rows.push({ name, err: 'null' }); continue; }
  const d = F.readParams(M);
  rows.push({
    name,
    rings: +d.rings.toFixed(2), flow: +d.flow.toFixed(2), depth: +d.depth.toFixed(2),
    fold: +d.fold.toFixed(2), seal: +d.seal.toFixed(2),
    fill: +d.fill.toFixed(2), bend: +d.bend.toFixed(2), spin: +d.spin.toFixed(2),
    stretch: +d.stretch.toFixed(2), spread: +d.spread.toFixed(2), drift: +d.drift.toFixed(2),
    cont: +d.cont.toFixed(2),
    h2: +d.h2.toFixed(2), h3: +d.h3.toFixed(2), h4: +d.h4.toFixed(2),
    h6: +d.h6.toFixed(2), h8: +d.h8.toFixed(2), seed: +d.seed.toFixed(2),
    gap: +M.gap.toFixed(3), aim: +M.aim.toFixed(3), curv: +M.curv.toFixed(2),
    fillCov: +M.fillCov.toFixed(2), closed: M.closed ? 1 : 0,
    detail: +M.detail.toFixed(2), conc: +M.conc.toFixed(2),
    twist: +M.twist.toFixed(2), spinRate: +M.spin.toFixed(2),
    aniso: +M.aniso.toFixed(2), squash: +M.squash.toFixed(2),
    shells: M.shells, shN: M.sh ? M.sh.n : 0, rdOn: M.sh ? (M.sh.rdOn ? 1 : 0) : 0,
    fillP: +M.fill.toFixed(2), hollow: M.hollow ? 1 : 0,
    density: +M.density.toFixed(2), grain: +M.grain.toFixed(2),
    core: +M.core.toFixed(2), multi: M.multi || 0,
  });
}

// 一行一个预设，列多了换着打
function table(cols) {
  return cols.join('\t') + '\n' +
    rows.map(r => cols.map(c => String(r[c])).join('\t')).join('\n');
}
console.log('=== 拓扑 5（能力；法阵 = 1.00）===');
console.log(table(['name', 'rings', 'flow', 'depth', 'fold', 'seal']));
console.log('\n=== 形态 · 几何 6 + 连续谱（fill / bend / spin / stretch / spread / drift / cont）===');
console.log(table(['name', 'fill', 'bend', 'spin', 'stretch', 'spread', 'drift', 'cont', 'detail', 'curv', 'gap', 'aim', 'closed']));
console.log('\n=== 形态 · 谱 9（h2..h8 摘录 + seed）===');
console.log(table(['name', 'h2', 'h3', 'h4', 'h6', 'h8', 'seed', 'twist', 'spinRate', 'aniso', 'squash', 'shells']));
console.log('\n=== 场参数（其余）===');
console.log(table(['name', 'fillP', 'hollow', 'density', 'grain', 'core', 'shN', 'rdOn', 'multi']));
