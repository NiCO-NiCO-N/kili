// v1.8 运行时探针：index.html 里的 v1.6 逻辑拓扑 + v1.7 控制流（与 tools/sigil_core.js 同一套语义）
//
// 从 index.html 抠出运行时函数（grab / NAMES），在 Node 里跑：
//   A. 逻辑拓扑进运行时：measureInk → M.logic / M.term；sigilCaps 带出；lowerManifest / lowerSigil 事件带 logic / term
//   B. 控制流进运行时：sgEv / sgRun（for / seq / 算术 / count / if holds；图式项当公式 sgSatTerm）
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
  'wGrowth', 'flowerTraits', 'sigilCaps', 'readParams', 'generateCharter', 'lowerManifest', 'lowerSigil',
  'worldReceiveEvent', 'worldReceive', 'stepPlant', 'wiltPlant', 'tickWorld', 'worldAdvanceTo', 'castSeal',
  'sgRefuse', 'sgIsSigil', 'sgOuter', 'sgProf', 'sgUnrealizable', 'sgDials', 'sgSat', 'sgSatTerm', 'sgGuard',
  'sgGuardTerm', 'sgHolds', 'sgEvalTerm', 'sgSigil', 'sgCall', 'sgNum', 'sgCollect', 'sgEv', 'sgRun'];
const CONSTS = ['WRULES', 'GENERATE_MIN', 'world', 'SG', 'SG_FULL', 'SG_DIAL', 'SG_EPS', 'SG_CMP', 'SG_MAX',
  'SL', 'SQ', 'SP'];
const block = NAMES.map(grab).join('\n\n') + '\n\n' + CONSTS.map(grabConst).join('\n');
const QS = { get: k => (k === 'nl' ? '5' : k === 'jit' ? '0' : null) };
const P = { texW: 1.0 };
const F = new Function('QS', 'P', 'STILL', block + '\nreturn {' + NAMES.join(', ') + ', ' + CONSTS.join(', ') + '};')(QS, P, false);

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
};
const M = {};
for (const k of Object.keys(INK)) M[k] = F.measureInk(INK[k]);

function reset() {
  const W = F.world;
  W.plant = null;
  W.plot.burned = false; W.plot.x = 0; W.plot.z = 0;
  W.plot.moisture = 0.60; W.plot.light = 0.60;
  W.clock = 0; W.last = null;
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
check('无逻辑的墨迹 M.logic 全 0：环 / 三瓣 / 法阵 / 羽流 / 盘',
  ['环', '三瓣', '法阵', '羽流', '盘'].every(k => M[k].logic.not === 0 && M[k].logic.and === 0 && M[k].logic.or === 0));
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
check('图式项与 L 公式是同一件事：8 条夹具上 satTerm(Seal(Loop)) == sat(rings≥1/3 ∧ seal≥1/3)',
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
  check('运行时的诚实边界：ward 不在运行时世界里 → no such spell: ward；无 M 的图式项 generate → no measure',
    refOf(() => F.sgEv(letV('环', SP.call('ward', SP.v('v'))))) === 'no such spell: ward' &&
    refOf(() => F.sgEv(SP.call('generate', SG.sealed))) === 'no measure');
}

console.log('');
if (fails.length) {
  console.log('运行时探针：' + fails.length + ' / ' + total + ' 不符');
  for (const f of fails) console.log('  - ' + f);
  process.exitCode = 1;
} else {
  console.log('运行时探针：' + total + ' / ' + total + ' ok（index.html 里的 v1.6 逻辑拓扑 + v1.7 控制流）');
}
