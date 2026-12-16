// 离线跑 Mana3D 里的世界（P21 / P21.2）：同一段字符串抠出来。
// P21.2：生成是后期魔法 —— worldReceive(M) 是**显式的生成请求**：
//   只有完整法阵（回路 ≥ 2 圈 / 开放笔 ≥ 2 / 有折 ≥ 3 瓣）被接收；
//   其余预设一律拒收（world.plant = null）—— 默认点火（显现）根本不调用它。
// 对九预设逐一发一次生成请求，合格的（法阵）打「种子 → 芽 → 花 → 谢」的时间表。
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
  'wGrowth', 'flowerTraits', 'sigilCaps', 'generateCharter', 'worldReceive', 'stepPlant', 'wiltPlant',
  'tickWorld', 'worldAdvanceTo'];
const block = NAMES.map(grab).join('\n\n') + '\n\n' + grabConst('WRULES') + '\n' +
  grabConst('GENERATE_MIN') + '\n' + grabConst('world');
const QS = { get: k => (k === 'nl' ? '5' : k === 'jit' ? '0' : null) };
const P = { texW: 1.0 };
const F = new Function('QS', 'P', 'STILL', block + '\nreturn {' + NAMES.join(', ') +
  ', WRULES, world, GENERATE_MIN};')(QS, P, false);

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
  F.world.last = null;
  F.world.clock = 0;
  F.world.plot.moisture = moisture;
  const ok = F.worldReceive(M);                 // 显式「生成」请求
  if (!ok) return { name, ok: false, why: F.world.last ? F.world.last.why : '?', petals: 0 };
  const p = F.world.plant;
  const marks = [];
  let last = p.stage;
  marks.push('0.00:' + ['seed', 'sprout', 'bloom', 'wilt'][last]);
  let t = 0, H = 0, maxStage = 0;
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
    name, ok: true, petals: p.traits.petals, marks: marks.join(' '),
    Hmax: H, moist: F.world.plot.moisture, wilt: p.wilt, r: p.wiltReason,
  };
}

console.log('=== 显式「生成」请求 · 九预设（湿地，初始湿度 0.60）===');
for (const name of Object.keys(PRESETS)) {
  const r = run(name, 0.60);
  if (!r.ok) {
    console.log(('  ' + name).padEnd(6), '世界拒收：' + r.why);
  } else {
    console.log(('  ' + name).padEnd(6), ('瓣 ' + r.petals).padEnd(6), r.marks.padEnd(52),
      ' Hmax ' + r.Hmax.toFixed(3), ' 40s 时湿 ' + r.moist.toFixed(2));
  }
}
console.log('=== 干地（?dry=1，湿度 0）：合格的法阵 · R3 缺水 ===');
{
  const r = run('法阵', 0.0);
  console.log(('  ' + '法阵').padEnd(6), r.marks);
}
// 同一块地再提交一次：已占用 → 拒收（WORLD.md §4.2）
{
  F.world.plant = null; F.world.last = null; F.world.plot.moisture = 0.60;
  const M = F.measureInk(PRESETS['法阵']);
  const a = F.worldReceive(M);
  const b = F.worldReceive(M);
  console.log('同地第二发：', a ? '接收' : '拒收', '→', b ? '接收' : ('拒收（' + F.world.last.why + '）'));
  F.world.plant = null;
}
// 同一笔重画两次：种子逐位同（G5）
const M1 = F.measureInk(PRESETS['法阵']);
const M2 = F.measureInk(PRESETS['法阵']);
const tr1 = F.flowerTraits(M1), tr2 = F.flowerTraits(M2);
console.log('同笔重画：seed', tr1.seed.toFixed(6), tr2.seed.toFixed(6),
  ' 瓣', tr1.petals, tr2.petals, ' 相同', tr1.seed === tr2.seed && tr1.petals === tr2.petals);
