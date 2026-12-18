// 离线跑 flowerTraits + 生成资格（P21.2）：从 index.html 抠出测量代码 + 谱→花映射，
// 对九个预设打一张表。与浏览器里跑的是同一段字符串（与 tools/measure_probe.js 同一套 grab）。
//
// P21.2 / v9.1 修正：生成是后期魔法。**不是所有预设都能开花** —— 只有「完整法阵」才能提交生成：
//   容器（闭合笔数）  ≥ GENERATE_MIN.loops = 2 圈
//   端口（开放笔数）  ≥ GENERATE_MIN.open  = 2（= strokeCount − loops；不是「总笔数 ≥ 4」）
//   嵌套（包含链）    ≥ GENERATE_MIN.nest  = 2 层（v9.2 / P2.5：界里的界；两并排圆 = 1）
//   有折              ≥ GENERATE_MIN.petals = 3 瓣（角向谱去底噪后 ≥ PetalFloor 的最大阶）
// 封（v9.2 / P4）：S = sealCount（围住锚点的闭合笔）≥ GENERATE_MIN.seal = 1 ⇒ Alter / Move / Destroy（不授予 Generate）。
// 其余预设世界一律拒收（castGenerate → worldReceive → false），只有场、没有花。
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'index.html');
const s = fs.readFileSync(SRC, 'utf8');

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
  let i = s.indexOf('{', a), depth = 0;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) break; }
  }
  return s.slice(a, i + 1) + ';';
}

const NAMES = ['clamp', 'sm01', 'topSpec', 'cholSolve', 'resampleStroke', 'inkLogic', 'inkTerm', 'sigPretty', 'measureInk',
  'twinPts', 'ringPts', 'starPts', 'spiralPts', 'ellPts', 'discPts', 'plumePts', 'sigilPts', 'emberPts',
  'wGrowth', 'flowerTraits', 'sigilCaps', 'generateCharter'];
const block = NAMES.map(grab).join('\n\n') + '\n\n' + grabConst('WRULES') + '\n' + grabConst('GENERATE_MIN') +
  '\n' + grabConst('TERRAINS');

const QS = { get: k => (k === 'nl' ? '5' : k === 'jit' ? '0' : null) };
const P = { texW: 1.0 };
const F = new Function('QS', 'P', block + '\nreturn {' + NAMES.join(', ') + ', WRULES, GENERATE_MIN};')(QS, P);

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

const R = F.WRULES;
const rows = [];
for (const [name, strokes] of Object.entries(P0)) {
  const M = F.measureInk(strokes);
  const tr = F.flowerTraits(M);
  const ch = F.generateCharter(M);
  // 解 Growth(own, σ, Cap) = BloomAt：e = (1−B)/(1+B(Cap−1))，own = ln(1/e)/σ
  const e = (1 - R.BloomAt) / (1 + R.BloomAt * (tr.cap - 1));
  const bloomAt = R.SeedSeconds + Math.log(1 / e) / tr.sigma;
  rows.push({
    name, petals: tr.petals, bestA: tr.bestA, cap: tr.cap, size: tr.size,
    sigma: tr.sigma, bond: tr.bond, loops: M.loops, open: M.strokeCount - M.loops,
    strokes: M.strokeCount, C: ch.caps.C, P: ch.caps.P, N: ch.caps.N, A: ch.caps.A, S: ch.caps.S,
    seal: ch.caps.seal ? 'YES' : 'no',
    canGen: ch.ok ? 'YES' : 'no', miss: ch.missing.join(' / '),
    bloomAt, wiltAt: bloomAt + R.BloomSeconds,
    heat: tr.heat, col: tr.col.map(v => v.toFixed(2)).join(','), seed: tr.seed,
  });
}

const cols = ['name', 'petals', 'bestA', 'loops', 'open', 'strokes', 'C', 'P', 'N', 'A', 'S', 'seal', 'canGen', 'cap', 'size',
  'sigma', 'bloomAt', 'wiltAt', 'miss'];
console.log(cols.join('\t'));
for (const r of rows) {
  console.log(cols.map(c => {
    const v = r[c];
    if (typeof v === 'number') return c === 'bloomAt' || c === 'wiltAt' ? v.toFixed(2) : v.toFixed(3);
    return String(v);
  }).join('\t'));
}
console.log('\n可生成（完整法阵）：' + rows.filter(r => r.canGen === 'YES').map(r => r.name + '(' + r.petals + '瓣)').join(' ') +
  ' ; 世界拒收：' + rows.filter(r => r.canGen !== 'YES').map(r => r.name + '[' + r.miss + ']').join(' '));
