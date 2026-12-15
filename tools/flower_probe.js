// 离线跑 flowerTraits：从 index.html 抠出测量代码 + 谱→花映射，对九个预设打一张表。
// 与浏览器里跑的是同一段字符串（与 tools/measure_probe.js 同一套 grab），不是 python 复刻。
// 表里三列对应 WORLD.md 的三条世界规则读数：
//   瓣数 Petals（角向谱 m=3..8 去底噪后 ≥ PetalFloor 的最大阶；0 = 只长草）
//   Cap = 1+3·Bond、Size = 0.30..0.50（Bond 线性）
//   开花时刻 = SeedSeconds + ln((1−BloomAt+...)/BloomAt)/σ（§3.3 包络解出来的）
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

const NAMES = ['clamp', 'sm01', 'topSpec', 'cholSolve', 'resampleStroke', 'measureInk',
  'twinPts', 'ringPts', 'starPts', 'spiralPts', 'ellPts', 'discPts', 'plumePts', 'sigilPts', 'emberPts',
  'wGrowth', 'flowerTraits'];
const block = NAMES.map(grab).join('\n\n') + '\n\n' + grabConst('WRULES');

const QS = { get: k => (k === 'nl' ? '5' : k === 'jit' ? '0' : null) };
const P = { texW: 1.0 };
const F = new Function('QS', 'P', block + '\nreturn {' + NAMES.join(', ') + ', WRULES};')(QS, P);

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
  // 解 Growth(own, σ, Cap) = BloomAt：e = (1−B)/(1+B(Cap−1))，own = ln(1/e)/σ
  const e = (1 - R.BloomAt) / (1 + R.BloomAt * (tr.cap - 1));
  const bloomAt = R.SeedSeconds + Math.log(1 / e) / tr.sigma;
  rows.push({
    name, petals: tr.petals, bestA: tr.bestA, cap: tr.cap, size: tr.size,
    sigma: tr.sigma, bond: tr.bond, heat: tr.heat, seed: tr.seed,
    bloomAt, wiltAt: bloomAt + R.BloomSeconds,
    col: tr.col.map(v => v.toFixed(2)).join(','),
  });
}

const cols = ['name', 'petals', 'bestA', 'cap', 'size', 'sigma', 'bloomAt', 'wiltAt', 'heat', 'col', 'seed'];
console.log(cols.join('\t'));
for (const r of rows) {
  console.log(cols.map(c => {
    const v = r[c];
    if (typeof v === 'number') return c === 'bloomAt' || c === 'wiltAt' ? v.toFixed(2) : v.toFixed(3);
    return String(v);
  }).join('\t'));
}
console.log('\n开花预设：' + rows.filter(r => r.petals > 0).map(r => r.name + '(' + r.petals + '瓣)').join(' ') +
  ' ; 只长草：' + rows.filter(r => r.petals === 0).map(r => r.name).join(' '));
