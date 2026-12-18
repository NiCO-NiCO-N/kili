// v1.12 运行时探针：index.html 里的 v1.6 逻辑拓扑 + v1.7 控制流 + v1.10 Ward / Temper + v1.11 命名层 / 库命名空间
// + P22 temper 接进 3D（world.element → writeElementUniforms / 生长包络 / 世界钟）
// + P23 火焰例子（焰 + 余烬 + temper 0.6 → 热 0.858 / 流 0.74；?ink=flame 与夹具同一张墨迹）
// + v1.16 逻辑翻正：世界持有相态 5 数（plot.base）、法阵反映它；墨迹读数 26 → 21；temperState = 世界 × 荷
// + v1.17 世界 9 数：相态 5 + 量 mass + 形 grain + 质 purity + 时 age；法阵读数 = 9 数（dials 30 键）；temper = 9 数 × 荷
//
// 从 index.html 抠出运行时函数（grab / NAMES），在 Node 里跑：
//   A. 逻辑拓扑进运行时：measureInk → M.logic / M.term；sigilCaps 带出；lowerManifest / lowerSigil 事件带 logic / term
//   B. 控制流进运行时：sgEv / sgRun（for / seq / 算术 / count / if holds；图式项当公式 sgSatTerm）
//   C. 世界补 Ward / Temper：plot.warded / world.element（世界 9 数，无 kind）/ matterOf / temperState / TERRAINS
//      v1.17：世界设 9 数（setPlotState / TERRAINS）→ 法阵反映（sgDials 的 9 键）→ temperState = 世界 × 荷
//   D. 命名层（B⁵ 软权重，仅展示）+ 库命名空间（lib.field / lib.plant / lib.ward / lib.element；点号名解析）
//   E. P22 temper 接进 3D：writeElementUniforms（5 数 + 落点 + 大小/包络/光）、worldAdvanceTo 同一个钟、开关 → 0
//      火焰例子：世界 5 数设成 热 .86 / 键 .17 / 晶 .02 / 浆 .24 / 流 .74（?state=）+ temper(焰, 1)
// 用法：node tools/rt_probe.js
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

const NAMES = ['clamp', 'sm01', 'topSpec', 'cholSolve', 'resampleStroke', 'inkLogic', 'inkTerm', 'sigPretty',
  'measureInk', 'twinPts', 'ringPts', 'starPts', 'spiralPts', 'ellPts', 'discPts', 'plumePts', 'sigilPts', 'emberPts',
  'wGrowth', 'flowerTraits', 'sigilCaps', 'readParams', 'phaseOf', 'matterOf', 'temperState', 'generateCharter',
  'toB5', 'nameWeights', 'nameOf', 'terrainEps',
  'lowerManifest', 'lowerSigil',
  'worldReceiveEvent', 'worldReceive', 'stepPlant', 'wiltPlant', 'stepElement', 'tickWorld', 'worldAdvanceTo', 'castSeal',
  'setPlotTerrain', 'setPlotState', 'applyWorldToField', 'syncWorldUI', 'worldSlidersState', 'writeElementUniforms',
  'sgRefuse', 'sgIsSigil', 'sgOuter', 'sgProf', 'sgUnrealizable', 'sgDials', 'sgSat', 'sgSatTerm', 'sgGuard',
  'sgGuardTerm', 'sgHolds', 'sgEvalTerm', 'sgSigil', 'sgCall', 'sgNum', 'sgCollect', 'sgEv', 'sgRun'];
const CONSTS = ['WRULES', 'PHASE_KEYS', 'WORLD_KEYS', 'TERRAINS', 'B5_CHANNELS', 'B5_SIGMA', 'world', 'SG',
  'SG_FULL', 'SG_DIAL', 'SG_EPS', 'SG_CMP', 'SG_MAX', 'SG_LIB', 'SL', 'SQ', 'SP', 'INK_DEMOS'];
const block = NAMES.map(grab).join('\n\n') + '\n\n' + CONSTS.map(grabConst).join('\n');
const QS = { get: k => (k === 'nl' ? '5' : k === 'jit' ? '0' : null) };
const P = {
  texW: 1.0, elemOn: 1.0, elem: 0.0, elemPos: new Float32Array(3), groundY: -1.06, world: 1.0,
  elemSize: 0.0, elemHeat: 0.0, elemBond: 0.0, elemCry: 0.0, elemPla: 0.0, elemFlu: 0.0,
  elemSeed: 0.0, elemMass: 0.0, elemGrain: 0.0, elemPurity: 0.0, elemLight: 0.0,
  phase: new Float32Array(3), heat: 0.3
};
const F = new Function('QS', 'P', 'STILL',
  block + '\nlet spellFade = 1.0, spellEmber = 0.0;\n' +
  'let spell = { bond: 0.5, sigma: 2.6, life: 2.2, pulseAmp: 0.05, pulseRate: 0.8, pulsePhase: 0 };\n' +
  'let ink = { lastMeasure: null };\n' +
  'return {' + NAMES.join(', ') + ', ' + CONSTS.join(', ') + ', spell, ink};')(QS, P, false);

// ---------------------------------------------------------------- 夹具（与 sigil_parse.js 同一套墨迹）
function line(x0, y0, x1, y1, n) {
  n = n || 24;
  const p = [];
  for (let i = 0; i <= n; i++) { const t = i / n; p.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t }); }
  return p;
}
const sh = (pts, dx) => pts.map(p => ({ x: p.x + dx, y: p.y }));
const INK = {
  '环': [{ pts: F.ringPts(0.72) }],
  '盘': [{ pts: F.discPts(0.70) }],
  '三瓣': [{ pts: F.starPts(0.68, 3) }],
  '法阵': F.sigilPts(),
  '羽流': F.plumePts(),
  '划': [{ pts: F.ringPts(0.60) }, { pts: line(-0.7, 0.15, 0.7, 0.15) }],
  '交': [{ pts: sh(F.ringPts(0.50), -0.25) }, { pts: sh(F.ringPts(0.50), 0.25) }],
  '触': [{ pts: sh(F.ringPts(0.40), -0.40) }, { pts: sh(F.ringPts(0.30), 0.30) }],
  '焰': F.emberPts(),
};
const M = {};
for (const k of Object.keys(INK)) M[k] = F.measureInk(INK[k]);

function reset() {
  const W = F.world;
  W.plant = null;
  W.element = null;
  W.plot.burned = false; W.plot.warded = false; W.plot.x = 0; W.plot.z = 0;
  W.plot.terrain = 'earth'; W.plot.base = Object.assign({}, F.TERRAINS.earth);
  W.plot.moisture = 0.60; W.plot.light = 0.60;
  W.clock = 0; W.last = null;
  F.ink.lastMeasure = null;
  F.applyWorldToField();
}
const V = k => F.sgSigil(M[k]);
const refOf = fn => { try { fn(); return null; } catch (e) { return e && e.code !== undefined ? e.code : String(e && e.message || e); } };

const fails = [];
let total = 0;
function check(name, cond) {
  total++;
  if (!cond) { fails.push(name); console.log('FAIL ' + name); }
}

console.log('== A. 逻辑拓扑进运行时：M.logic / M.term / sigilCaps / lower ==');
check('划：M.logic = {not:1,and:0,or:0}、M.term = Not(Seal(Loop))',
  M['划'].logic.not === 1 && M['划'].logic.and === 0 && M['划'].logic.or === 0 &&
  M['划'].term === 'Not(Seal(Loop))');
check('交：M.logic = {not:0,and:1,or:0}、M.term = And(Seal(Loop), Seal(Loop))',
  M['交'].logic.not === 0 && M['交'].logic.and === 1 && M['交'].logic.or === 0 &&
  M['交'].term === 'And(Seal(Loop), Seal(Loop))');
check('触：M.logic = {not:0,and:0,or:1}、M.term = Or(Seal(Loop), Loop)',
  M['触'].logic.not === 0 && M['触'].logic.and === 0 && M['触'].logic.or === 1 &&
  M['触'].term === 'Or(Seal(Loop), Loop)');
check('无逻辑的墨迹 M.logic 全 0：环 / 三瓣 / 法阵 / 羽流 / 盘 / 焰',
  ['环', '三瓣', '法阵', '羽流', '盘', '焰'].every(k => M[k].logic.not === 0 && M[k].logic.and === 0 && M[k].logic.or === 0));
check('M.term 与 parser 的 tree 逐字相同：Seal(Loop) / Rep(3, Seal(Loop)) / Rep(8, Seal(Nest(3, Loop)) ⊗ Port×8) / Rep(4, Port×5) / Port',
  M['环'].term === 'Seal(Loop)' && M['三瓣'].term === 'Rep(3, Seal(Loop))' &&
  M['法阵'].term === 'Rep(8, Seal(Nest(3, Loop)) ⊗ Port×8)' && M['羽流'].term === 'Rep(4, Port×5)' &&
  M['盘'].term === 'Port');
check('sigilCaps 带出逻辑：caps(划).not = 1、term = Not(Seal(Loop))；caps(法阵).term = Rep(8, …)',
  F.sigilCaps(M['划']).not === 1 && F.sigilCaps(M['划']).and === 0 && F.sigilCaps(M['划']).or === 0 &&
  F.sigilCaps(M['划']).term === 'Not(Seal(Loop))' &&
  F.sigilCaps(M['法阵']).term === 'Rep(8, Seal(Nest(3, Loop)) ⊗ Port×8)');
check('lowerManifest(划) 带出 logic {not:1} 与 term；lowerManifest(交) 带出 and 1',
  F.lowerManifest(M['划']).logic.not === 1 && F.lowerManifest(M['划']).term === 'Not(Seal(Loop))' &&
  F.lowerManifest(M['交']).logic.and === 1 && F.lowerManifest(M['触']).logic.or === 1);
check('lowerSigil(法阵, Generate).ev 带出 term 与 logic；lowerSigil(环, Alter).ev.term = Seal(Loop)',
  (() => {
    const g = F.lowerSigil(M['法阵'], 'Generate', {});
    const a = F.lowerSigil(M['环'], 'Alter', {});
    return g.ok && g.ev.logic.and === 0 && g.ev.term === 'Rep(8, Seal(Nest(3, Loop)) ⊗ Port×8)' &&
      a.ok && a.ev.term === 'Seal(Loop)' && a.ev.logic.not === 0;
  })());
check('lowerSigil(划, Manifest).ev 带出 term Not(Seal(Loop))（划的开放笔已消耗：P=1）',
  F.lowerSigil(M['划'], 'Manifest', {}).ev.term === 'Not(Seal(Loop))' &&
  F.sigilCaps(M['划']).P === 1 && F.sigilCaps(M['划']).C === 1 && F.sigilCaps(M['划']).S === 1);

console.log('== B. 控制流进运行时：sgEv / sgRun（for / seq / count / if holds；图式项当公式）==');
const SP = F.SP, SQ = F.SQ, SL = F.SL, SG = F.SG;
const letV = (k, body) => SP.let('v', SP.lit(V(k)), body);

check('sgSigil(法阵)：prof C3 P8 N3 A8 S3、dials.fold = 1、count(fold) = 8',
  V('法阵').shape === 'sigil' && V('法阵').prof.C === 3 && V('法阵').prof.P === 8 &&
  V('法阵').prof.N === 3 && V('法阵').prof.A === 8 && V('法阵').prof.S === 3 &&
  Math.abs(V('法阵').dials.fold - 1) < 1e-9 &&
  F.sgEv(letV('法阵', SP.count('v', 'fold'))) === 8);
check('count 读自墨迹：三瓣 fold=3、环 fold=0、羽流 flow=5、法阵 rings=3 depth=3 seal=3',
  F.sgEv(letV('三瓣', SP.count('v', 'fold'))) === 3 &&
  F.sgEv(letV('环', SP.count('v', 'fold'))) === 0 &&
  F.sgEv(letV('羽流', SP.count('v', 'flow'))) === 5 &&
  F.sgEv(letV('法阵', SP.count('v', 'rings'))) === 3 &&
  F.sgEv(letV('法阵', SP.count('v', 'depth'))) === 3 &&
  F.sgEv(letV('法阵', SP.count('v', 'seal'))) === 3);

// 图式项当公式（sgSatTerm）
const dOf = k => V(k).dials;
check('图式项当公式：Not(Seal(Loop)) 对 划 / 法阵 假（有封）、对 羽流 真',
  F.sgSat(SG.not(SG.sealed), dOf('划')) === false && F.sgSat(SG.not(SG.sealed), dOf('法阵')) === false &&
  F.sgSat(SG.not(SG.sealed), dOf('羽流')) === true);
check('And(Seal(Loop), Rep(3, Seal(Loop))) 对 三瓣 / 法阵 真、对 环 假；Or(…) 对 环 真、对 羽流 假',
  F.sgSat(SG.and(SG.sealed, SG.rep(3, SG.sealed)), dOf('三瓣')) === true &&
  F.sgSat(SG.and(SG.sealed, SG.rep(3, SG.sealed)), dOf('法阵')) === true &&
  F.sgSat(SG.and(SG.sealed, SG.rep(3, SG.sealed)), dOf('环')) === false &&
  F.sgSat(SG.or(SG.sealed, SG.rep(3, SG.sealed)), dOf('环')) === true &&
  F.sgSat(SG.or(SG.sealed, SG.rep(3, SG.sealed)), dOf('羽流')) === false);
check('图式项与 L 公式是同一件事：9 条夹具上 satTerm(Seal(Loop)) == sat(rings≥1/3 ∧ seal≥1/3)',
  Object.keys(INK).every(k => {
    const d = dOf(k);
    return F.sgSat(SG.sealed, d) === F.sgSat(SL.and(SL.atom('rings', '>=', 1 / 3), SL.atom('seal', '>=', 1 / 3)), d);
  }));
check('sgGuard：Seal(Loop) 对 羽流 → not satisfied: Seal(Loop)；And 对 环 → not satisfied: Rep(3, Seal(Loop))',
  F.sgGuard(SG.sealed, dOf('羽流'), 'x') === 'not satisfied: Seal(Loop)' &&
  F.sgGuard(SG.and(SG.sealed, SG.rep(3, SG.sealed)), dOf('环'), 'x') === 'not satisfied: Rep(3, Seal(Loop))');
check('可画性：not(port) → unrealizable: not needs a loop；and(sealed, port) → and needs two loops',
  refOf(() => F.sgEv(SG.not(SG.port))) === 'unrealizable: not needs a loop' &&
  refOf(() => F.sgEv(SG.and(SG.sealed, SG.port))) === 'unrealizable: and needs two loops');
check('sgProf(Not(Seal(Loop))) = C1 P1 N1 A0 S1；And(Seal(Loop), Rep(3, Seal(Loop))) = C2 P0 N1 A3 S2',
  (() => {
    const a = F.sgProf(SG.not(SG.sealed)), b = F.sgProf(SG.and(SG.sealed, SG.rep(3, SG.sealed)));
    return a.C === 1 && a.P === 1 && a.N === 1 && a.A === 0 && a.S === 1 &&
      b.C === 2 && b.P === 0 && b.N === 1 && b.A === 3 && b.S === 2;
  })());

// if holds(v, 图式项) then generate / else manifest
{
  const READY = SG.and(SG.sealed, SG.rep(3, SG.sealed));   // 圈 + 封 + 折数 ≥ 3（法阵真、环假）
  const prog = k => letV(k, SP.if(SQ.holds('v', READY), SP.call('generate', SP.v('v')), SP.call('manifest', SP.v('v'))));
  const g = F.sgEv(prog('法阵')), m = F.sgEv(prog('环'));
  check('if holds(v, And(Seal(Loop), Rep(3, Seal(Loop)))) then generate(v) else manifest(v)：法阵 → Generate 事件；环 → 场（Manifest）',
    g.shape === 'event' && g.ev.kind === 'Generate' && m.shape === 'field' && m.ev.kind === 'Manifest' &&
    m.ev.logic.and === 0);
  const prog2 = k => letV(k, SP.if(SQ.holds('v', SG.not(SG.sealed)), SP.call('manifest', SP.v('v')), SP.call('alter', SP.v('v'), SP.lit(0.2))));
  check('if holds(v, Not(Seal(Loop))) then manifest(v) else alter(v, 0.2)：羽流 → 场；环 → Alter 事件',
    F.sgEv(prog2('羽流')).shape === 'field' && F.sgEv(prog2('环')).ev.kind === 'Alter');
}

// for / seq / 算术
{
  reset();
  const gen = F.sgEv(letV('法阵', SP.call('generate', SP.v('v'))));
  const rs = F.sgRun(gen);
  check('sgRun(generate(法阵)) → 世界接住：plant 在、age 0', rs.length === 1 && rs[0] === true && !!F.world.plant);

  const petals = k => letV(k, SP.for('i', SP.lit(1), SP.count('v', 'fold'), SP.call('alter', SP.v('v'), SP.lit(0.2))));
  const b3 = F.sgEv(petals('三瓣'));
  check('for i in 1..count(v, fold) do alter(v, 0.2)：三瓣 → 批 3 条 Alter；环（fold=0）→ null',
    b3.shape === 'batch' && b3.items.length === 3 && b3.items.every(e => e.shape === 'event' && e.ev.kind === 'Alter') &&
    F.sgEv(petals('环')) === null);
  const rs2 = F.sgRun(b3);
  check('sgRun(批) 按序交世界：3 条 Alter 都 ok、age = 4.8（= 8·0.2·3）',
    rs2.length === 3 && rs2.every(x => x === true) && Math.abs(F.world.plant.age - 4.8) < 1e-9);
  check('环 fold=0：run 不写账本（[]）', F.sgRun(F.sgEv(petals('环'))).length === 0);

  reset();
  const sq = F.sgEv(letV('法阵', SP.seq(SP.call('generate', SP.v('v')), SP.call('alter', SP.v('v'), SP.lit(0.2)))));
  const rs3 = F.sgRun(sq);
  check('seq(generate, alter) → 批 2 条、run 按序：plant 在、age = 1.6',
    sq.shape === 'batch' && sq.items.length === 2 && rs3.every(x => x === true) &&
    !!F.world.plant && Math.abs(F.world.plant.age - 1.6) < 1e-9);
  check('seq 无事件时返回 b 的值：seq(1, 2) = 2；seq(manifest(法阵), 5) = 5',
    F.sgEv(SP.seq(SP.lit(1), SP.lit(2))) === 2 &&
    F.sgEv(SP.seq(SP.call('manifest', SP.lit(V('法阵'))), SP.lit(5))) === 5);
  check('算术：1 + 2*3 = 7、8 / 2 = 4；8 / 0 → division by zero；1 + "x" → not a number',
    F.sgEv(SP.bin('+', SP.lit(1), SP.bin('*', SP.lit(2), SP.lit(3)))) === 7 &&
    F.sgEv(SP.bin('/', SP.lit(8), SP.lit(2))) === 4 &&
    refOf(() => F.sgEv(SP.bin('/', SP.lit(8), SP.lit(0)))) === 'division by zero' &&
    refOf(() => F.sgEv(SP.bin('+', SP.lit(1), SP.lit('x')))) === 'not a number');
  check('for 的界：5..1 → null；1..100 → too many iterations；count(v, nope) → no such count: nope',
    F.sgEv(SP.for('i', SP.lit(5), SP.lit(1), SP.lit(0))) === null &&
    refOf(() => F.sgEv(SP.for('i', SP.lit(1), SP.lit(100), SP.lit(0)))) === 'too many iterations' &&
    refOf(() => F.sgEv(letV('环', SP.count('v', 'nope')))) === 'no such count: nope');
  reset();
  const w3 = F.sgEv(letV('法阵', SP.for('i', SP.lit(1), SP.count('v', 'rings'), SP.call('alter', SP.v('v'), SP.lit(0.1)))));
  check('圈数也是界：for i in 1..count(v, rings) do alter(v, 0.1) 法阵 → 批 3 条', w3.shape === 'batch' && w3.items.length === 3);
  check('运行时的诚实边界：未登记的名字 → no such spell: nope；无 M 的图式项 generate / ward → no measure（运行时比核心严：核心的 ward 不读相态）',
    refOf(() => F.sgEv(SP.call('nope', SP.lit(V('环'))))) === 'no such spell: nope' &&
    refOf(() => F.sgEv(SP.call('generate', SG.sealed))) === 'no measure' &&
    refOf(() => F.sgEv(SP.call('ward', SG.sealed))) === 'no measure');
}

console.log('== C. 运行时世界补 Ward / Temper（v1.10，与 tools/sigil_core.js 同语义）==');
{
  // —— Ward：Sealable（封）→ plot.warded；空地块也行 ——
  reset();
  const w = F.sgRun(F.sgEv(letV('环', SP.call('ward', SP.v('v')))));
  check('ward(环) → 世界接收：plot.warded = true（空地块也行）', w.length === 1 && w[0] === true && F.world.plot.warded === true);
  reset();
  check('ward 没有封 → kind Ward（类型错误，不写世界）',
    refOf(() => F.sgEv(letV('盘', SP.call('ward', SP.v('v'))))) === 'kind Ward' && F.world.plot.warded === false);

  // —— Temper：无协议、要墨迹测量；v1.16 世界持有 5 数（plot.base），法阵反映它；temperState = 世界 5 数 × 荷 ——
  reset();
  const r1 = F.sgRun(F.sgEv(letV('焰', SP.call('temper', SP.v('v'), SP.lit(0.6)))));
  const e1 = F.world.element;
  check('temper(焰, 0.6) @ 土 → element = 世界 9 数 × 0.6（热 0.15 / 键 0.39 / 晶 0.42 / 浆 0.06 / 流 0.12 / 量 0.60 / 粒 0.33 / 纯 0.36 / 时 0）、无 kind、无 fuel 字段',
    r1[0] === true && !!e1 && !('kind' in e1) && !('fuel' in e1) && Math.abs(e1.heat - 0.15) < 1e-9 &&
    Math.abs(e1.bond - 0.39) < 1e-9 && Math.abs(e1.crystal - 0.42) < 1e-9 &&
    Math.abs(e1.plasma - 0.06) < 1e-9 && Math.abs(e1.fluid - 0.12) < 1e-9 &&
    Math.abs(e1.mass - 0.60) < 1e-9 && Math.abs(e1.grain - 0.33) < 1e-9 &&
    Math.abs(e1.purity - 0.36) < 1e-9 && e1.age === 0);
  reset();
  F.sgRun(F.sgEv(letV('盘', SP.call('temper', SP.v('v'), SP.lit(0.6)))));
  const e2 = F.world.element;
  reset();
  F.sgRun(F.sgEv(letV('法阵', SP.call('temper', SP.v('v'), SP.lit(0.6)))));
  check('法阵不设相态：temper(盘 / 法阵, 0.6) @ 土 与 temper(焰, 0.6) 逐位相同（法阵只反映世界）',
    F.WORLD_KEYS.every(k => e2[k] === e1[k] && F.world.element[k] === e1[k]));
  check('v1.18/v1.19 墨迹推出 5 数：sgSigil(焰 / 法阵).dials 30 键（26 墨迹 + 4 世界）；热 / 键 / 晶 / 浆 / 流 = 墨迹推出（焰 热 .897 流 1 / 法阵 热 .5315 晶 1；键恒 .15），量 / 粒 / 纯 / 时 = plot.base',
    (() => {
      const d1 = F.sgSigil(M['焰']).dials, d2 = F.sgSigil(M['法阵']).dials, b = F.world.plot.base;
      return Object.keys(d1).length === 30 && Object.keys(d2).length === 30 &&
        Math.abs(d1.heat - 0.8970) < 1e-3 && Math.abs(d1.bond - 0.15) < 1e-9 &&
        Math.abs(d1.fluid - 1.0) < 1e-9 && Math.abs(d1.crystal) < 1e-9 &&
        Math.abs(d2.heat - 0.5315) < 1e-3 && Math.abs(d2.bond - 0.15) < 1e-9 &&
        Math.abs(d2.crystal - 1.0) < 1e-9 && Math.abs(d1.heat - b.heat) > 1e-6 &&
        ['mass', 'grain', 'purity', 'age'].every(k => d1[k] === b[k] && d2[k] === b[k]) &&
        Math.abs(d1.grain - 0.55) < 1e-12 && Math.abs(d1.purity - 0.60) < 1e-12 &&
        Math.abs(d1.mass - 1.0) < 1e-12 && d1.age === 0;
    })());
  const heatOn = terrain => {
    reset(); F.world.plot.terrain = terrain; F.world.plot.base = Object.assign({}, F.TERRAINS[terrain]);
    F.sgRun(F.sgEv(letV('环', SP.call('temper', SP.v('v'), SP.lit(0.6)))));
    return F.world.element.heat;
  };
  check('世界设成什么，调质物就是什么 × 荷：土 0.15 / 水 0.21 / 余烬 0.48（heat；同一张环）',
    Math.abs(heatOn('earth') - 0.15) < 1e-9 && Math.abs(heatOn('water') - 0.21) < 1e-9 &&
    Math.abs(heatOn('ember') - 0.48) < 1e-9);
  reset();
  F.setPlotState({ heat: 0.86, bond: 0.17, crystal: 0.02, plasma: 0.24, fluid: 0.74, mass: 1.0, grain: 0.15, purity: 0.85, age: 0.0 });
  F.ink.lastMeasure = M['焰'];
  F.applyWorldToField();
  check('setPlotState 直接设世界 9 数 → plot.base（含量 / 粒 / 纯 / 时）与场（P.heat / P.phase / spell.bond·sigma·life·pulseAmp）',
    Math.abs(F.world.plot.base.heat - 0.86) < 1e-12 && Math.abs(F.world.plot.base.fluid - 0.74) < 1e-12 &&
    Math.abs(F.world.plot.base.mass - 1.0) < 1e-12 && Math.abs(F.world.plot.base.grain - 0.15) < 1e-12 &&
    Math.abs(F.world.plot.base.purity - 0.85) < 1e-12 && F.world.plot.base.age === 0 &&
    Math.abs(P.heat - 0.86) < 1e-12 && Math.abs(P.phase[0] - 0.02) < 1e-6 &&
    Math.abs(P.phase[1] - 0.24) < 1e-6 && Math.abs(P.phase[2] - 0.74) < 1e-6 &&
    Math.abs(F.spell.bond - 0.17) < 1e-12 && Math.abs(F.spell.sigma - (1.2 + 4 * (1 - 0.17))) < 1e-12 &&
    Math.abs(F.spell.life - (1.2 + 2.4 * 0.17)) < 1e-12 &&
    Math.abs(F.spell.pulseAmp - (0.025 + 0.085 * (1 - 0.17) * (0.35 + 0.65 * M['焰'].cont))) < 1e-12);
  F.sgRun(F.sgEv(letV('焰', SP.call('temper', SP.v('v'), SP.lit(1.0)))));
  check('火焰例子：世界设 9 数（热 .86 / 键 .17 / 晶 .02 / 浆 .24 / 流 .74 / 量 1 / 粒 .15 / 纯 .85 / 时 0）+ temper(焰, 1) → element 9 数同值（荷 1 = 完整反映）；法阵不改世界',
    F.WORLD_KEYS.every(k => Math.abs(F.world.element[k] - F.world.plot.base[k]) < 1e-12) &&
    Math.abs(F.world.plot.base.heat - 0.86) < 1e-12 && Math.abs(F.world.element.heat - 0.86) < 1e-12 &&
    Math.abs(F.world.element.grain - 0.15) < 1e-12 && Math.abs(F.world.element.purity - 0.85) < 1e-12);
  check('没有墨迹测量的图式项 temper → no measure（sgCall 与 lowerSigil 都拒）',
    refOf(() => F.sgEv(SP.call('temper', SG.sealed, SP.lit(0.6)))) === 'no measure' &&
    F.lowerSigil(null, 'Temper', { payload: 0.6 }).why === 'no measure');

  // —— 世界条件：occupied / no payload / burned ——
  check('同地块再 temper → occupied',
    (() => { F.world.element = { heat: 0.1 };
      const r = F.sgRun(F.sgEv(letV('焰', SP.call('temper', SP.v('v'), SP.lit(0.6)))));
      return r[0] === false && F.world.last.why === 'occupied'; })());
  reset();
  F.sgRun(F.sgEv(letV('焰', SP.call('temper', SP.v('v'), SP.lit(0)))));
  check('荷 0 → no payload（element 仍是 null）', F.world.element === null && F.world.last.why === 'no payload');
  reset(); F.world.plot.burned = true;
  check('burned 后 temper → burned；burned 后 ward → burned',
    F.sgRun(F.sgEv(letV('焰', SP.call('temper', SP.v('v'), SP.lit(0.6)))))[0] === false && F.world.last.why === 'burned' &&
    F.sgRun(F.sgEv(letV('环', SP.call('ward', SP.v('v')))))[0] === false && F.world.last.why === 'burned');

  // —— 程序层组合：seq(ward, temper) / if holds(v, heat ≥ 0.8)（读世界） ——
  reset();
  const sq = F.sgEv(letV('环', SP.seq(SP.call('ward', SP.v('v')), SP.call('temper', SP.v('v'), SP.lit(0.6)))));
  const rs = F.sgRun(sq);
  check('seq(ward, temper) 环 → 批 2 条，run 按序：plot.warded 真、element 在（土 × 0.6 → heat 0.15）',
    sq.shape === 'batch' && sq.items.length === 2 && rs.every(x => x === true) &&
    F.world.plot.warded === true && Math.abs(F.world.element.heat - 0.15) < 1e-9);
  const HOT = SL.atom('heat', '>=', 0.8);
  const hotOrMan = k => letV(k, SP.if(SQ.holds('v', HOT), SP.call('temper', SP.v('v'), SP.lit(0.6)), SP.call('manifest', SP.v('v'))));
  reset();
  const hE1 = F.sgEv(hotOrMan('焰')), hE2 = F.sgEv(hotOrMan('法阵'));
  reset(); F.setPlotState({ heat: 0.8, bond: 0.2, crystal: 0.05, plasma: 0.6, fluid: 0.35 });
  const hM1 = F.sgEv(hotOrMan('焰')), hM2 = F.sgEv(hotOrMan('法阵'));
  check('if holds(v, heat ≥ 0.8) 读墨迹推出的热（v1.18/v1.19）：焰 .897 → Temper、法阵 .5315 → manifest；世界热改 .80 不影响（仍焰 Temper / 法阵 manifest）',
    hE1.shape === 'event' && hE1.ev.kind === 'Temper' && hE2.shape === 'field' &&
    hM1.shape === 'event' && hM1.ev.kind === 'Temper' && hM2.shape === 'field');
  const MASSY = SL.atom('mass', '>=', 0.5);
  const massOrMan = k => letV(k, SP.if(SQ.holds('v', MASSY), SP.call('temper', SP.v('v'), SP.lit(0.6)), SP.call('manifest', SP.v('v'))));
  reset();
  const mM1 = F.sgEv(massOrMan('焰'));
  reset(); F.setPlotState({ mass: 0.30 });
  const mM2 = F.sgEv(massOrMan('焰'));
  check('if holds(v, mass ≥ 0.5) 读世界：土（量 1.00）→ Temper；世界量 0.30 → manifest（场）',
    mM1.shape === 'event' && mM1.ev.kind === 'Temper' && mM2.shape === 'field');
  reset();
}

console.log('== D. 命名层（v1.11，§14，仅展示）+ 库命名空间（lib.field / lib.plant / lib.ward / lib.element）==');
{
  const fire = { heat: 0.9, bond: 0.3, crystal: 0.05, plasma: 0.55, fluid: 0.35 };
  const ice = { heat: 0.1, bond: 0.7, crystal: 0.85, plasma: 0.0, fluid: 0.15 };
  const water = { heat: 0.35, bond: 0.25, crystal: 0.0, plasma: 0.0, fluid: 1.0 };
  const bolt = { heat: 0.5, bond: 0.2, crystal: 0.0, plasma: 1.0, fluid: 0.0 };
  const arcane = { heat: 0.5, bond: 0.5, crystal: 1.0, plasma: 0.0, fluid: 0.0 };
  const steam = { heat: 0.7, bond: 0.5, crystal: 0.3, plasma: 0.4, fluid: 0.3 };
  const wf = F.nameWeights(fire);
  check('命名层：六通道软权重 Σ = 1；火 / 冰 / 水 / 雷 / 奥术 / 蒸汽各归其位（仅展示）',
    Object.keys(wf).length === 6 && Math.abs(Object.values(wf).reduce((a, b) => a + b, 0) - 1) < 1e-12 &&
    F.nameOf(fire) === 'fire' && F.nameOf(ice) === 'ice' && F.nameOf(water) === 'water' &&
    F.nameOf(bolt) === 'lightning' && F.nameOf(arcane) === 'arcane' && F.nameOf(steam) === 'steam');
  const b = F.toB5(fire, 0);
  check('B⁵ 投影：α = η = heat、β = plasma、γ = crystal；地形偏移 ε = 基底 heat − 0.5（土 −0.25 / 余烬 +0.30）',
    b[0] === 0.9 && b[1] === 0.55 && b[2] === 0.05 && b[3] === 0.9 &&
    Math.abs(F.terrainEps('earth') + 0.25) < 1e-12 && Math.abs(F.terrainEps('ember') - 0.30) < 1e-12);
  reset();
  F.sgRun(F.sgEv(letV('法阵', SP.call('temper', SP.v('v'), SP.lit(0.6)))));
  check('世界元素（temper 后）没有名字字段；名字由 nameOf 现算（展示用）',
    !!F.world.element && F.world.element.name === undefined &&
    typeof F.nameOf(F.world.element, F.terrainEps('earth')) === 'string');

  // —— 库命名空间（与 tools/sigil_core.js 同一套） ——
  check('库命名空间调用：lib.plant.generate → Generate；lib.ward.ward → Ward；lib.element.temper → Temper；lib.field.manifest → field',
    F.sgEv(letV('法阵', SP.call('lib.plant.generate', SP.v('v')))).ev.kind === 'Generate' &&
    F.sgEv(letV('环', SP.call('lib.ward.ward', SP.v('v')))).ev.kind === 'Ward' &&
    F.sgEv(letV('焰', SP.call('lib.element.temper', SP.v('v'), SP.lit(0.6)))).ev.kind === 'Temper' &&
    F.sgEv(letV('法阵', SP.call('lib.field.manifest', SP.v('v')))).shape === 'field');
  check('库名与动词不符 / 未知库 / 未知动词 → no such spell: <原名>',
    refOf(() => F.sgEv(letV('环', SP.call('lib.plant.ward', SP.v('v'))))) === 'no such spell: lib.plant.ward' &&
    refOf(() => F.sgEv(letV('法阵', SP.call('lib.ward.generate', SP.v('v'))))) === 'no such spell: lib.ward.generate' &&
    refOf(() => F.sgEv(letV('法阵', SP.call('lib.plant.nope', SP.v('v'))))) === 'no such spell: lib.plant.nope' &&
    refOf(() => F.sgEv(letV('环', SP.call('nope', SP.v('v'))))) === 'no such spell: nope');
  reset();
  const r = F.sgRun(F.sgEv(SP.seq(letV('法阵', SP.call('lib.plant.generate', SP.v('v'))),
                                 letV('法阵', SP.call('lib.plant.alter', SP.v('v'), SP.lit(0.6))))));
  check('点号名在世界里：lib.plant.generate → lib.plant.alter 0.6 荷 → 两条 ok，age = 4.8',
    r.length === 2 && r.every(x => x === true) && Math.abs(F.world.plant.age - 4.8) < 1e-9);
}

console.log('== E. P22/P23 temper 接进 3D：world.element → writeElementUniforms（5 数 + 落点 + 大小/包络/光）+ 火焰例子 ==');
{
  const W = F.world;
  reset();
  // 无元素：uElemW = 0（shader 整段不进 ⇒ 逐位回 P21）
  Object.assign(P, { elemOn: 1.0, world: 1.0, elem: 1.0, elemSize: 9.0, groundY: -1.06 });
  F.writeElementUniforms();
  check('无元素 → P.elem = 0（uElemW = 0：shader 整段不进，逐位回 P21）', P.elem === 0);

  // 调质后：5 个相态数 + 落点 + 荷 → 大小；age 0 → 生长包络 0
  F.sgRun(F.sgEv(letV('焰', SP.call('temper', SP.v('v'), SP.lit(0.6)))));
  const e = W.element;
  F.writeElementUniforms();
  check('有元素 → P.elem = 1；落点 = 地块锚点 + ElemOffset（x 0.42 / y groundY / z 0）；9 数逐个写进 uniform（相态 5 + 量 / 粒 / 纯）',
    P.elem === 1 && Math.abs(P.elemPos[0] - (W.plot.x + F.WRULES.ElemOffset)) < 1e-6 &&
    Math.abs(P.elemPos[1] - (-1.06)) < 1e-6 && Math.abs(P.elemPos[2] - W.plot.z) < 1e-6 &&
    P.elemHeat === e.heat && P.elemBond === e.bond && P.elemCry === e.crystal &&
    P.elemPla === e.plasma && P.elemFlu === e.fluid && P.elemSeed === e.seed &&
    Math.abs(P.elemMass - 0.6) < 1e-12 && Math.abs(P.elemGrain - 0.33) < 1e-9 &&
    Math.abs(P.elemPurity - 0.36) < 1e-9);
  check('age 0 → 生长包络 0（P.elemSize = 0：刚调质时还没显形）', P.elemSize === 0);

  F.tickWorld(1.0);
  F.writeElementUniforms();
  const size1 = (F.WRULES.ElemSizeMin + (F.WRULES.ElemSizeMax - F.WRULES.ElemSizeMin) * 0.6) *
                (1 - Math.exp(-1.0 * F.WRULES.ElemGrowRate));
  check('tickWorld 走钟：element.age 1.0；P.elemSize = (0.16 + 0.14·0.6)·(1−e^−3) ≈ 0.232',
    Math.abs(W.element.age - 1.0) < 1e-9 && Math.abs(P.elemSize - size1) < 1e-9 &&
    Math.abs(P.elemSize - 0.23184) < 1e-3);
  check('场光代理：P.elemLight = clamp(spellFade·0.85 + spellEmber·0.70, 0, 1.4) = 0.85（源在）',
    Math.abs(P.elemLight - 0.85) < 1e-12);

  // 单帧快进：worldAdvanceTo 同时推进花与调质物（同一个钟）
  F.worldAdvanceTo(6.0);
  F.writeElementUniforms();
  check('worldAdvanceTo(6)（只有元素）→ 时到 1 成熟（到 1 停），grow = 1−e^−3 ≈ 0.9502，P.elemSize ≈ 0.232',
    Math.abs(W.element.age - 1.0) < 1e-9 && Math.abs(P.elemSize - 0.23184) < 1e-3);

  // 开关：?elem=0 / ?world=0 → uElemW = 0（金标）
  P.elemOn = 0.0; F.writeElementUniforms();
  const off1 = P.elem;
  P.elemOn = 1.0; P.world = 0.0; F.writeElementUniforms();
  check('?elem=0 / ?world=0 → P.elem = 0（元素还在数据里，但 shader 不进）',
    off1 === 0 && P.elem === 0 && !!W.element);
  P.world = 1.0;

  // 不同地形 → 不同 5 数 → 不同 uniform（世界是设定值，调质物是它 × 荷）
  reset(); F.setPlotTerrain('ember');
  F.sgRun(F.sgEv(letV('环', SP.call('temper', SP.v('v'), SP.lit(0.6)))));
  F.tickWorld(6.0); F.writeElementUniforms();
  check('setPlotTerrain(余烬) + temper(环, 0.6) → 世界 9 数 × 0.6（热 0.48 / 键 0.12 / 晶 0.03 / 浆 0.36 / 流 0.21 / 量 0.60 / 粒 0.42 / 纯 0.24）',
    W.plot.terrain === 'ember' && Math.abs(P.elemHeat - 0.48) < 1e-9 &&
    Math.abs(P.elemBond - 0.12) < 1e-9 && Math.abs(P.elemCry - 0.03) < 1e-9 &&
    Math.abs(P.elemPla - 0.36) < 1e-9 && Math.abs(P.elemFlu - 0.21) < 1e-9 &&
    Math.abs(P.elemMass - 0.60) < 1e-9 && Math.abs(P.elemGrain - 0.42) < 1e-9 &&
    Math.abs(P.elemPurity - 0.24) < 1e-9);
  check('世界元素没有 name 字段；展示名 = nameOf(element, terrainEps(terrain)) 现算（六通道之一，仅展示）',
    W.element.name === undefined &&
    Object.keys(F.B5_CHANNELS).indexOf(F.nameOf(W.element, F.terrainEps('ember'))) >= 0 &&
    Object.keys(F.nameWeights(W.element, F.terrainEps('ember'))).length === 6);

  // P23 / v1.17：火焰例子 —— 世界 9 数设成 热 .86 / 键 .17 / 晶 .02 / 浆 .24 / 流 .74 / 量 1 / 粒 .15 / 纯 .85 / 时 0 + 焰 + 荷 1
  reset(); F.setPlotState({ heat: 0.86, bond: 0.17, crystal: 0.02, plasma: 0.24, fluid: 0.74, mass: 1.0, grain: 0.15, purity: 0.85, age: 0.0 });
  F.sgRun(F.sgEv(letV('焰', SP.call('temper', SP.v('v'), SP.lit(1.0)))));
  F.tickWorld(6.0); F.writeElementUniforms();
  check('火焰例子：世界设 9 数（热 .86 / 键 .17 / 晶 .02 / 浆 .24 / 流 .74 / 量 1 / 粒 .15 / 纯 .85 / 时 0）+ temper(焰, 1) → uniform 同值（荷 1 = 完整反映）',
    Math.abs(P.elemHeat - 0.86) < 1e-9 && Math.abs(P.elemBond - 0.17) < 1e-9 &&
    Math.abs(P.elemCry - 0.02) < 1e-9 && Math.abs(P.elemPla - 0.24) < 1e-9 &&
    Math.abs(P.elemFlu - 0.74) < 1e-9 && Math.abs(P.elemMass - 1.0) < 1e-9 &&
    Math.abs(P.elemGrain - 0.15) < 1e-9 && Math.abs(P.elemPurity - 0.85) < 1e-9 &&
    Math.abs(W.element.age - 1.0) < 1e-9);
  check('场（法阵）也读同一组世界 5 数：P.heat = .86、P.phase = (.02, .24, .74)、spell.bond = .17',
    Math.abs(P.heat - 0.86) < 1e-12 && Math.abs(P.phase[0] - 0.02) < 1e-6 &&
    Math.abs(P.phase[1] - 0.24) < 1e-6 && Math.abs(P.phase[2] - 0.74) < 1e-6 &&
    Math.abs(F.spell.bond - 0.17) < 1e-12);
  check('?ink=flame：INK_DEMOS.flame 存在且就是 emberPts（焰，与夹具同一张墨迹）',
    typeof F.INK_DEMOS.flame === 'function' &&
    F.INK_DEMOS.flame()[0].pts.length === F.emberPts()[0].pts.length);
  reset();
}

console.log('');
if (fails.length) {
  console.log('运行时探针：' + fails.length + ' / ' + total + ' 不符');
  for (const f of fails) console.log('  - ' + f);
  process.exitCode = 1;
} else {
  console.log('运行时探针：' + total + ' / ' + total + ' ok（index.html 里的 v1.6 逻辑拓扑 + v1.7 控制流 + v1.10 Ward / Temper + v1.11 命名层 / 库命名空间 + P22 temper 接进 3D + P23 火焰例子 + v1.17 世界 9 数 + v1.18 墨迹推出相态 5 数）');
}
