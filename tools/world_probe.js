// 离线跑 Mana3D 里的世界（P21 / P21.2）：同一段字符串抠出来。
// P21.2：生成是后期魔法 —— worldReceive(M) 是**显式的生成请求**：
//   只有完整法阵（回路 ≥ 2 圈 / 开放笔 ≥ 2 / 有折 ≥ 3 瓣）被接收；
//   其余夹具一律拒收（world.plant = null）—— 默认点火（显现）根本不调用它。
// 对九条夹具逐一发一次生成请求，合格的（法阵）打「种子 → 芽 → 花 → 谢」的时间表。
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

const NAMES = ['clamp', 'sm01', 'topSpec', 'cholSolve', 'resampleStroke', 'inkLogic', 'inkTerm', 'sigPretty', 'measureInk',
  'twinPts', 'ringPts', 'starPts', 'spiralPts', 'ellPts', 'discPts', 'plumePts', 'sigilPts', 'emberPts',
  'wGrowth', 'flowerTraits', 'sigilCaps', 'readParams', 'phaseOf', 'temperState', 'generateCharter',
  'lowerManifest', 'lowerSigil',
  'worldReceiveEvent', 'worldReceive', 'stepPlant', 'wiltPlant', 'stepElement', 'tickWorld', 'worldAdvanceTo', 'castSeal'];
const block = NAMES.map(grab).join('\n\n') + '\n\n' + grabConst('WRULES') + '\n' +
  grabConst('GENERATE_MIN') + '\n' + grabConst('PHASE_KEYS') + '\n' + grabConst('TERRAINS') + '\n' +
  grabConst('world');
const QS = { get: k => (k === 'nl' ? '5' : k === 'jit' ? '0' : null) };
const P = { texW: 1.0 };
const F = new Function('QS', 'P', 'STILL', block + '\nreturn {' + NAMES.join(', ') +
  ', WRULES, world, GENERATE_MIN, PHASE_KEYS, TERRAINS};')(QS, P, false);

// 测试夹具（不是产品预设：index.html 里已经没有任何预设）
const FIXTURES = {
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
  const strokes = FIXTURES[name];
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

console.log('=== 显式「生成」请求 · 九条夹具（湿地，初始湿度 0.60）===');
for (const name of Object.keys(FIXTURES)) {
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
  const M = F.measureInk(FIXTURES['法阵']);
  const a = F.worldReceive(M);
  const b = F.worldReceive(M);
  console.log('同地第二发：', a ? '接收' : '拒收', '→', b ? '接收' : ('拒收（' + F.world.last.why + '）'));
  F.world.plant = null;
}
// 同一笔重画两次：种子逐位同（G5）
const M1 = F.measureInk(FIXTURES['法阵']);
const M2 = F.measureInk(FIXTURES['法阵']);
const tr1 = F.flowerTraits(M1), tr2 = F.flowerTraits(M2);
console.log('同笔重画：seed', tr1.seed.toFixed(6), tr2.seed.toFixed(6),
  ' 瓣', tr1.petals, tr2.petals, ' 相同', tr1.seed === tr2.seed && tr1.petals === tr2.petals);

// ---- P3 / P4（v9.2）：显式 Lower + Seal（Alter / Move / Destroy）----
// lowerSigil(M, kind, opts)：Generate 需完整法阵；Alter / Move / Destroy 需 Seal（围住锚点的闭合笔 ≥ 1）。
// 没有 Seal 的墨迹（羽流 / 盘 / 涡 / 焰）→ 类型错误 `kind <kind>`。
console.log('=== P3 lowering · 九条夹具（caps = Manifest / Generate / Seal）===');
for (const name of Object.keys(FIXTURES)) {
  const M = F.measureInk(FIXTURES[name]);
  const caps = F.sigilCaps(M);
  const lo = F.lowerSigil(M, 'Generate', {});
  const la = F.lowerSigil(M, 'Alter', {});
  console.log(('  ' + name).padEnd(6),
    'C/P/N/A/S ' + caps.C + '/' + caps.P + '/' + caps.N + '/' + caps.A + '/' + caps.S,
    ' Generate:', lo.ok ? 'ok' : ('no（' + lo.why + '）'),
    ' Seal:', caps.seal ? 'Alter/Move/Destroy ok' : ('no（' + la.why + '）'));
}
// 封请求：先显式生成一株花，再发一次 Alter / Move / Destroy（湿地、同一块地）
function reset() {
  F.world.plant = null; F.world.last = null; F.world.clock = 0;
  F.world.plot.moisture = 0.60; F.world.plot.burned = false;
}
console.log('=== P4 封 · 法阵（Seal S=3）：Alter 催生 / Move 搬锚点 / Destroy 不可逆 ===');
{
  reset();
  const M = F.measureInk(FIXTURES['法阵']);
  F.worldReceive(M);
  const p = F.world.plant;
  const a0 = p.age;
  const okA = F.worldReceiveEvent(F.lowerSigil(M, 'Alter', { payload: 0.6 }).ev);
  F.tickWorld(1 / 30);
  console.log('  Alter 0.6 荷：', okA ? '接收' : ('拒收（' + F.world.last.why + '）'),
    'age', a0.toFixed(2), '→', p.age.toFixed(2), '（+', F.WRULES.AlterSecondsPerPayload * 0.6, 's）',
    'grown', p.grown.toFixed(3));
  const okM = F.worldReceiveEvent(F.lowerSigil(M, 'Move', { payload: 0.6, destX: 0.35, destZ: 0.0 }).ev);
  console.log('  Move → (0.35, 0)：', okM ? '接收' : ('拒收（' + F.world.last.why + '）'),
    'plant.x/z', p.x.toFixed(2), p.z.toFixed(2));
  const bad = F.lowerSigil(M, 'Move', { payload: 0.6, destX: 2.0, destZ: 0.0 });
  F.worldReceiveEvent(bad.ev);
  console.log('  Move → 地块外 (2,0)：', F.world.last.ok ? '接收' : ('拒收（' + F.world.last.why + '）'));
  const okD = F.worldReceiveEvent(F.lowerSigil(M, 'Destroy', { payload: 0.6 }).ev);
  F.tickWorld(1 / 30);
  console.log('  Destroy 0.6 荷：', okD ? '接收' : ('拒收（' + F.world.last.why + '）'),
    'burned', F.world.plot.burned, 'plant.burned', p.burned, 'wilt', p.wiltReason);
  const again = F.worldReceiveEvent(F.lowerSigil(M, 'Destroy', { payload: 0.6 }).ev);
  console.log('  再 Destroy：', again ? '接收' : ('拒收（' + F.world.last.why + '）'));
}
{
  reset();
  const M = F.measureInk(FIXTURES['法阵']);
  F.worldReceive(M);
  const weak = F.lowerSigil(M, 'Destroy', { payload: 0.1 });
  const okW = F.worldReceiveEvent(weak.ev);
  console.log('  Destroy 0.1 荷（< 阈值 0.30）：', okW ? '接收' : ('拒收（' + F.world.last.why + '）'),
    'burned', F.world.plot.burned);
  const noSeal = F.measureInk(FIXTURES['羽流']);
  const lo = F.lowerSigil(noSeal, 'Destroy', { payload: 0.6 });
  console.log('  羽流（无 Seal）Destroy：', lo.ok ? 'ok' : ('类型错误 kind → ' + lo.why));
  const empty = F.lowerSigil(M, 'Alter', { payload: 0.6 });
  reset();
  const okE = F.worldReceiveEvent(empty.ev);
  console.log('  空地块 Alter（无目标）：', okE ? '接收' : ('拒收（' + F.world.last.why + '）'));
}
