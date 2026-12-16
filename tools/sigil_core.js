// SIGIL_CORE.md v1.1 参考实现：图式项 → 值 → 协议 → 事件 → 世界
//
// 两层语法（v1.1 的对应原则）：
//   图式项 S（可画，唯一对应墨迹；构造子见 sigil_term.js）：
//     ○ loop | ◎ sealed | — port | S ⊗ S | nest(ring, S) | rep(m, S)
//     墨迹上没有变量、没有 λ、没有「封包装」；封是某一圈的性质（围住锚点）。
//   程序项 P（施法层，不可画；是施法者的动作，不在墨迹上）：
//     x | λx. P | P P | let x = P in P | f(P,…,P) | 字面量；图式项 S 是 P 的子集（图式字面量）。
// 值：sigil（图式项 + 读数）/ field / event / closure
// 类型 = 协议：Cradle（C≥2 ∧ P≥2 ∧ N≥2 ∧ A≥3）、Sealable（S≥1）
// 标准库：manifest / generate / alter / move / destroy / ward（LIB 里的普通函数，核心 ev 不认识它们）
// 求值是纯的；效果只发生在 run() 里（把事件交给 World.receive）。
// 金标：① 26 条墨迹 → 图式项 → prof == measureInk（C/P/N/A/S）
//       ② 26 条可画（封对包含向上封闭） ③ 26 条 pretty ↔ 项互逆
//       ④ 组合子定律（含 S 可 > N） ⑤ 协议守卫 ⑥ 世界规则 ⑦ 程序层抽象
// 用法：node tools/sigil_core.js
'use strict';
const { parseSigil, cases, F } = require('./sigil_parse.js');
const ST = require('./sigil_term.js');

class Refused extends Error {
  constructor(code, node) { super('refused: ' + code); this.code = code; this.node = node || null; }
}

// ---------------------------------------------------------------- 程序项 P（施法层）
const P = {
  v: x => ({ op: 'var', x }),
  lam: (x, body) => ({ op: 'lam', x, body }),
  app: (f, a) => ({ op: 'app', f, a }),
  let: (x, e, body) => ({ op: 'let', x, e, body }),
  call: (name, ...args) => ({ op: 'call', name, args }),
  lit: v => ({ op: 'lit', v }),
};

// ---------------------------------------------------------------- 求值（纯）
function ev(t, env) {
  env = env || {};
  if (ST.isSigil(t)) return evalSigil(t);
  switch (t.op) {
    case 'var':
      if (!Object.prototype.hasOwnProperty.call(env, t.x)) throw new Refused('unbound port ' + t.x, t);
      return env[t.x];
    case 'lam':
      return { shape: 'closure', x: t.x, body: t.body, env: env };
    case 'app': {
      const f = ev(t.f, env);
      if (f.shape !== 'closure') throw new Refused('not a function', t);
      const a = ev(t.a, env);
      return ev(f.body, Object.assign({}, f.env, { [f.x]: a }));
    }
    case 'let': {
      const v = ev(t.e, env);
      return ev(t.body, Object.assign({}, env, { [t.x]: v }));
    }
    case 'call': {
      if (typeof LIB[t.name] !== 'function') throw new Refused('no such spell: ' + t.name, t);
      return LIB[t.name].apply(null, t.args.map(a => ev(a, env)));
    }
    case 'lit': return t.v;
    default: throw new Error('bad term: ' + t.op);
  }
}
// 图式项 → 值：先查可画性（几何律），再算读数
function evalSigil(t) {
  const why = ST.unrealizable(t);
  if (why) throw new Refused('unrealizable: ' + why, t);
  return { shape: 'sigil', term: t, prof: ST.prof(t) };
}

// ---------------------------------------------------------------- 标准库（魔法是库函数）
// 门槛 = 协议守卫；次序与 Core CanGenerate 一致：开放笔 → 回路 → 嵌套 → 折
const GEN_GUARDS = [
  ['P', 2, 'circle needs more strokes'],
  ['C', 2, 'circle needs closed rings'],
  ['N', 2, 'circle needs rings within rings'],
  ['A', 3, 'no fold'],
];
function guardCradle(v) {
  if (!v || v.shape !== 'sigil') throw new Refused('not a diagram');
  for (const g of GEN_GUARDS) if (!(v.prof[g[0]] >= g[1])) throw new Refused(g[2]);
}
// 封 = 值自己的读数 S ≥ 1（地址就是这张图，不是另一个包装对象）
function guardSeal(v, kind) {
  if (!v || v.shape !== 'sigil' || !(v.prof.S >= 1)) throw new Refused('kind ' + kind);
}
const LIB = {
  manifest: v => { if (!v || !v.prof) throw new Refused('not a diagram'); return { shape: 'field', prof: v.prof, content: v }; },
  generate: v => { guardCradle(v); return { shape: 'event', kind: 'Generate', prof: v.prof, payload: null }; },
  alter: (v, payload) => { guardSeal(v, 'Alter'); return { shape: 'event', kind: 'Alter', prof: v.prof, payload: payload }; },
  move: (v, dest) => { guardSeal(v, 'Move'); return { shape: 'event', kind: 'Move', prof: v.prof, dest: dest }; },
  destroy: (v, payload) => { guardSeal(v, 'Destroy'); return { shape: 'event', kind: 'Destroy', prof: v.prof, payload: payload }; },
  // 新魔法示范：不动核心，只加库函数 + 事件 + 世界规则
  ward: v => { guardSeal(v, 'Ward'); return { shape: 'event', kind: 'Ward', prof: v.prof }; },
};

// ---------------------------------------------------------------- 世界 = REPL（堆 + 账本）
const WILT_AT = 18.0;
class World {
  constructor() {
    this.plot = { x: 0, z: 0, r: 0.90, threshold: 0.30, burned: false, warded: false };
    this.plant = null;
    this.clock = 0;
    this.ledger = [];
  }
  receive(ev) {
    try {
      const r = this._recv(ev);
      this.ledger.push({ ok: true, kind: ev.kind });
      return { ok: true, result: r };
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      this.ledger.push({ ok: false, kind: ev.kind, code: e.code });
      return { ok: false, code: e.code };
    }
  }
  _recv(ev) {
    const pl = this.plot;
    if (pl.burned) throw new Refused('burned');
    if (ev.kind === 'Generate') {
      if (this.plant) throw new Refused('occupied');
      this.plant = { x: pl.x, z: pl.z, age: 0, burned: false, wilted: false, petals: ev.prof.A };
      return 'sprout';
    }
    if (ev.kind === 'Ward') { pl.warded = true; return 'warded'; }
    if (!this.plant) throw new Refused('no target');
    const p = this.plant;
    if (ev.kind === 'Alter') {
      if (!(ev.payload > 0)) throw new Refused('no payload');
      if (p.wilted) throw new Refused('wilted');
      p.age += 8.0 * ev.payload;
      if (p.age >= WILT_AT) p.wilted = true;
      return { age: p.age, wilted: p.wilted };
    }
    if (ev.kind === 'Move') {
      if (Math.hypot(ev.dest.x - pl.x, ev.dest.z - pl.z) > pl.r) throw new Refused('no destination');
      p.x = ev.dest.x; p.z = ev.dest.z;
      return { x: p.x, z: p.z };
    }
    if (ev.kind === 'Destroy') {
      if (!(ev.payload > 0)) throw new Refused('no payload');
      if (ev.payload < pl.threshold) throw new Refused('too weak');
      pl.burned = true; p.burned = true; p.wilted = true;
      return 'destroyed';
    }
    throw new Refused('unknown event: ' + ev.kind);
  }
}
// 跑一个值：一个程序项 = 一个值；事件交给世界，场不写账本
function run(v, W) {
  if (!v) return [];
  if (v.shape === 'event') return [W.receive(v)];
  return [];
}

// ---------------------------------------------------------------- 金标
let ok = 0, bad = 0;
const fails = [];
function check(name, cond, detail) {
  if (cond) { ok++; console.log('  [ok]   ' + name); }
  else { bad++; fails.push(name); console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}
function profStr(p) { return 'C' + p.C + ' P' + p.P + ' N' + p.N + ' A' + p.A + ' S' + p.S; }
function refuseOf(fn) {
  try { fn(); return null; } catch (e) { return e instanceof Refused ? e.code : 'UNEXPECTED ' + e.message; }
}
const V = {
  法阵: ST.parsePretty('Rep(8, Seal(Nest(3, Loop)) ⊗ Port×8)'),
  环: ST.parsePretty('Seal(Loop)'),
  三瓣: ST.parsePretty('Rep(3, Seal(Loop))'),
  双子: ST.parsePretty('Loop ⊗ Loop'),
  羽流: ST.parsePretty('Rep(4, Port×5)'),
  盘: ST.port,
  无折: ST.parsePretty('Seal(Nest(2, Loop)) ⊗ Port×2'),
  并排: ST.parsePretty('Rep(4, Loop ⊗ Loop ⊗ Port×2)'),
  一圈八臂: ST.parsePretty('Seal(Loop) ⊗ Port×8'),
  三圈零臂: ST.parsePretty('Seal(Nest(3, Loop))'),
  三瓣环: ST.parsePretty('Rep(3, Nest(Seal(Loop), Seal(Loop) ⊗ Seal(Loop)))'),
  三瓣三圈: ST.parsePretty('Rep(3, Nest(Seal(Loop), Seal(Nest(2, Loop)) ⊗ Seal(Loop)))'),
};
const E = name => ev(V[name]);

console.log('== A. 墨迹 → 图式项 → 值：prof == 测量 ==');
{
  let match = 0, wf = 0, rt = 0, total = 0;
  for (const c of cases) {
    const name = c[0], ink = c[1];
    const M = F.measureInk(ink);
    const r = parseSigil(ink, M);
    total++;
    let p = null;
    try { p = ev(r.term).prof; }
    catch (e) { console.log('  [FAIL] ' + name + '  term=' + r.tree + '  ' + e.message); continue; }
    const same = p.C === r.C && p.P === r.P && p.N === r.N && p.A === r.A && p.S === r.S;
    if (same) match++;
    else console.log('  [FAIL] ' + name + '  tree=' + r.tree + '  结构 ' + profStr(p) + ' ≠ 测量 ' + profStr(r));
    if (ST.wellFormed(r.term)) wf++;
    else console.log('  [FAIL] ' + name + '  不可画：' + ST.unrealizable(r.term));
    let back = null;
    try { back = ST.parsePretty(r.tree); } catch (e) { /* 记下面 */ }
    if (back && ST.pretty(back) === r.tree && JSON.stringify(back) === JSON.stringify(r.term)) rt++;
    else console.log('  [FAIL] ' + name + '  pretty 与项不互逆：' + r.tree);
  }
  check('26 条墨迹 → 图式项 → 值：prof == 测量（' + match + '/' + total + '）', match === total && total === 26);
  check('26 条图式项都可画（封对包含向上封闭：' + wf + '/' + total + '）', wf === total && total === 26);
  check('26 条 pretty ↔ 项互逆（tree 是项的打印，不是第二套语法：' + rt + '/' + total + '）', rt === total && total === 26);
}

console.log('== B. 组合子定律（图式项）==');
{
  const a = ev(ST.tensor(ST.loop, ST.loop)).prof, b = ev(ST.nest(ST.loop, ST.loop)).prof;
  check('并排两圈 C=2 N=1 ≠ 同心两圈 C=2 N=2（计数相同、结构不同）',
    a.C === 2 && a.N === 1 && b.C === 2 && b.N === 2);
  const x = ST.tensor(ST.tensor(ST.loop, ST.port), ST.loop), y = ST.tensor(ST.loop, ST.tensor(ST.port, ST.loop));
  check('⊗ 结合律：prof((a⊗b)⊗c) == prof(a⊗(b⊗c))', profStr(ev(x).prof) === profStr(ev(y).prof));
  check('rep 叠加：A = max(n, m)（rep(3, rep(8, loop)) → A=8）', ev(ST.rep(3, ST.rep(8, ST.loop))).prof.A === 8);
  check('seal 链：seal(3 圈) → C3 N3 S3', profStr(ev(V.三圈零臂).prof) === 'C3 P0 N3 A0 S3');
  check('seal(loop) ⊗ 8 端口 → C1 P8 N1 A0 S1', profStr(ev(V.一圈八臂).prof) === 'C1 P8 N1 A0 S1');
  check('rep 不改 C/P/N/S（三瓣 = rep(3, seal(loop)) → C1 S1 A3）', profStr(E('三瓣').prof) === 'C1 P0 N1 A3 S1');
  check('nest(○, ◎) 不可画：封对包含向上封闭',
    refuseOf(() => ev(ST.nest(ST.loop, ST.sealed))) === 'unrealizable: seal inside an unsealed ring');
  check('nest(◎, ◎⊗◎) 可画：相交的兄弟圈都围住锚点（S=3、N=2：S 可以 > N）',
    profStr(ev(V.三瓣环).prof) === 'C3 P0 N2 A3 S3');
  check('◎ ⊗ ◎ 可画：两圈相交（S=2、N=1）', profStr(ev(ST.tensor(ST.sealed, ST.sealed)).prof) === 'C2 P0 N1 A0 S2');
}

console.log('== C. 协议守卫（类型错误 = 拒收码）==');
{
  check('generate(法阵) → 事件 Generate（C3 P8 N3 A8 S3）',
    E('法阵') && LIB.generate(E('法阵')).kind === 'Generate' && E('法阵').prof.A === 8);
  check('generate(环) → circle needs more strokes', refuseOf(() => LIB.generate(E('环'))) === 'circle needs more strokes');
  check('generate(1圈+8臂) → circle needs closed rings', refuseOf(() => LIB.generate(E('一圈八臂'))) === 'circle needs closed rings');
  check('generate(两并排圆+两臂) → circle needs rings within rings', refuseOf(() => LIB.generate(E('并排'))) === 'circle needs rings within rings');
  check('generate(2圈+2半圆开口弧) → no fold', refuseOf(() => LIB.generate(E('无折'))) === 'no fold');
  check('generate(双子) → circle needs more strokes', refuseOf(() => LIB.generate(E('双子'))) === 'circle needs more strokes');
  check('generate(3圈+0臂) → circle needs more strokes', refuseOf(() => LIB.generate(E('三圈零臂'))) === 'circle needs more strokes');
  check('alter(loop, 0.6) → kind Alter（没有封 = 不是 Ref）', refuseOf(() => LIB.alter(ev(ST.loop), 0.6)) === 'kind Alter');
  check('move(loop, …) → kind Move', refuseOf(() => LIB.move(ev(ST.loop), { x: 0.1, z: 0 })) === 'kind Move');
  check('destroy(loop, 0.6) → kind Destroy', refuseOf(() => LIB.destroy(ev(ST.loop), 0.6)) === 'kind Destroy');
  check('manifest(port) 也能读谱（Manifest 对任意值开放）', LIB.manifest(ev(ST.port)).shape === 'field');
  check('alter(seal(loop), 0.6) → 事件 Alter', LIB.alter(E('环'), 0.6).kind === 'Alter');
  check('generate 是 LIB 里的普通函数，不在核心 ev() 里', typeof LIB.generate === 'function');
}

console.log('== D. 世界 = REPL ==');
{
  const W = new World();
  const g = run(ev(P.call('generate', V.法阵)), W);
  check('generate → 世界接收（sprout），花 petals=8', g[0].ok && W.plant && W.plant.petals === 8);
  check('同地再 generate → occupied', run(ev(P.call('generate', V.法阵)), W)[0].code === 'occupied');
  const a = run(ev(P.call('alter', V.环, P.lit(0.6))), W);
  check('alter 0.6 荷 → age = 4.8（8.0 s / 荷）', a[0].ok && Math.abs(W.plant.age - 4.8) < 1e-9, 'age=' + W.plant.age);
  check('alter 0 荷 → no payload', run(ev(P.call('alter', V.环, P.lit(0))), W)[0].code === 'no payload');
  const m1 = run(ev(P.call('move', V.环, P.lit({ x: 0.35, z: 0 }))), W);
  check('move 到 (0.35, 0) → 接收，花跟到 0.35', m1[0].ok && W.plant.x === 0.35 && W.plant.z === 0);
  check('move 到 (2,0)（出地块 r=0.90）→ no destination',
    run(ev(P.call('move', V.环, P.lit({ x: 2, z: 0 }))), W)[0].code === 'no destination');
  check('destroy 0.1 荷（< 阈值 0.30）→ too weak',
    run(ev(P.call('destroy', V.环, P.lit(0.1))), W)[0].code === 'too weak');
  const d = run(ev(P.call('destroy', V.环, P.lit(0.6))), W);
  check('destroy 0.6 荷 → destroyed，地块 burned、花 burned', d[0].ok && W.plot.burned && W.plant.burned);
  check('再 destroy → burned', run(ev(P.call('destroy', V.环, P.lit(0.6))), W)[0].code === 'burned');
  check('burned 后 alter → burned', run(ev(P.call('alter', V.环, P.lit(0.6))), W)[0].code === 'burned');
  check('burned 后 generate → burned', run(ev(P.call('generate', V.法阵)), W)[0].code === 'burned');

  const W2 = new World();
  check('空地块 alter → no target', run(ev(P.call('alter', V.环, P.lit(0.6))), W2)[0].code === 'no target');
  run(ev(P.call('generate', V.法阵)), W2);
  run(ev(P.call('alter', V.环, P.lit(2.5))), W2);
  check('alter 2.5 荷 → age 20 ≥ 18，wilted', W2.plant.wilted === true, 'age=' + W2.plant.age);
  check('已谢再 alter → wilted', run(ev(P.call('alter', V.环, P.lit(0.1))), W2)[0].code === 'wilted');

  const W3 = new World();
  const w = run(ev(P.call('ward', V.环)), W3);
  check('新魔法 ward(seal(loop)) → 事件 Ward → 地块 warded（空地块也行）', w[0].ok && W3.plot.warded === true);
}

console.log('== E. 程序层（施法动作；不可画）==');
{
  const sp = ev(P.let('spell', P.lam('c', P.call('generate', P.v('c'))), P.app(P.v('spell'), V.法阵)));
  check('let spell = λc. generate(c) in spell(法阵) → 事件 Generate', sp.shape === 'event' && sp.kind === 'Generate');
  const id = ev(P.app(P.lam('x', P.v('x')), V.法阵));
  check('(λx. x) 法阵 → 图式值（C3 P8 N3 A8 S3）', id.shape === 'sigil' && profStr(id.prof) === 'C3 P8 N3 A8 S3');
  const named = ev(P.let('s', V.法阵, P.call('manifest', P.v('s'))));
  check('let s = 法阵 in manifest(s) → 场（不写世界）', named.shape === 'field' && named.prof.C === 3);
  const paid = ev(P.let('pay', P.lit(0.6), P.call('alter', V.环, P.v('pay'))));
  check('let pay = 0.6 in alter(环, pay) → 事件 Alter', paid.shape === 'event' && paid.kind === 'Alter');
  check('图式项里没有变量：λ / var 只在程序层（isSigil(法阵)=true、isSigil(var x)=false）',
    ST.isSigil(V.法阵) === true && ST.isSigil(P.v('x')) === false);
}

console.log('');
if (bad) {
  console.log('[FAIL] ' + bad + ' 条不符：' + fails.join(' | '));
  process.exitCode = 1;
} else {
  console.log('[SIGIL_CORE] ALL GREEN — ' + ok + ' 条');
}
