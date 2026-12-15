// 离线跑 Mana3D 里的世界（P21）：同一段字符串抠出来，对九个预设打一张
// 「种子 → 芽 → 花 → 谢」的时间表（G2/G3/G9 的 JS 侧读数；规则同 WorldLife.cs）。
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
  const key = 'const ' + name + ' = {';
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
  'wGrowth', 'flowerTraits', 'worldReceive', 'stepPlant', 'wiltPlant', 'tickWorld', 'worldAdvanceTo'];
const block = NAMES.map(grab).join('\n\n') + '\n\n' + grabConst('WRULES') + '\n' + grabConst('world');
const QS = { get: k => (k === 'nl' ? '5' : k === 'jit' ? '0' : null) };
const P = { texW: 1.0 };
const F = new Function('QS', 'P', 'STILL', block + '\nreturn {' + NAMES.join(', ') +
  ', WRULES, world};')(QS, P, false);

const PRESETS = {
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

const DT = 1 / 30;
function run(name, moisture) {
  const strokes = PRESETS[name];
  const M = F.measureInk(strokes);
  F.world.plant = null;
  F.world.clock = 0;
  F.world.plot.moisture = moisture;
  F.worldReceive(M);
  const p = F.world.plant;
  const marks = [];
  let last = p.stage;
  marks.push('0.00:' + ['seed', 'sprout', 'bloom', 'wilt'][last]);
  let t = 0, H = 0, maxStage = 0;
  // 跑到 40 s（or until wilt + 4 s）
  for (let i = 0; i < Math.round(40 / DT); i++) {
    F.tickWorld(DT);
    t += DT;
    if (p.stage !== last) {
      last = p.stage;
      marks.push(t.toFixed(2) + ':' + ['seed', 'sprout', 'bloom', 'wilt'][p.stage] +
        (p.wiltReason ? '(' + p.wiltReason + ')' : ''));
    }
    if (p.stage === 2) H = Math.max(H, p.traits.size * p.grown * (0.55 + 0.45 * p.turgor));
  }
  return {
    name, petals: p.traits.petals, marks: marks.join(' '),
    grown20: null, Hmax: H, moist: F.world.plot.moisture,
    age: p.age, wilt: p.wilt, r: p.wiltReason,
  };
}

console.log('=== 湿地（初始湿度 0.60）：阶段时间表（秒） ===');
for (const name of Object.keys(PRESETS)) {
  const r = run(name, 0.60);
  console.log(('  ' + name).padEnd(6), ('瓣 ' + r.petals).padEnd(6), r.marks.padEnd(52),
    ' Hmax ' + r.Hmax.toFixed(3), ' 40s 时湿 ' + r.moist.toFixed(2));
}
console.log('=== 干地（?dry=1，湿度 0）：R3 缺水 ===');
for (const name of ['三瓣', '环']) {
  const r = run(name, 0.0);
  console.log(('  ' + name).padEnd(6), r.marks);
}
// 同一笔重画两次：种子逐位同（G5）
const M1 = F.measureInk(PRESETS['三瓣']);
const M2 = F.measureInk(PRESETS['三瓣']);
const tr1 = F.flowerTraits(M1), tr2 = F.flowerTraits(M2);
console.log('同笔重画：seed', tr1.seed.toFixed(6), tr2.seed.toFixed(6),
  ' 瓣', tr1.petals, tr2.petals, ' 相同', tr1.seed === tr2.seed && tr1.petals === tr2.petals);
