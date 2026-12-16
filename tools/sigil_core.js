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
// 标准库：manifest / generate / alter / move / destroy / ward / conjure（LIB 里的普通函数，核心 ev 不认识它们）
// 元素（火/冰/…）不是语法：语法只写形态（C/P/N/A/S），元素是命名层（§15/§22）；conjure 把名字交给世界查名录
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
      const f = LIB[t.name] || spellOf(t.name);
      if (typeof f !== 'function') throw new Refused('no such spell: ' + t.name, t);
      return f.apply(null, t.args.map(a => ev(a, env)));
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

// ---------------------------------------------------------------- 协议（数据）
// 协议 = 阈值表：[[读数, 下界, 拒收码], …]；{name} 会换成法术名（Sealable → kind Alter）
const PROTOS = {
  Cradle: [['P', 2, 'circle needs more strokes'], ['C', 2, 'circle needs closed rings'],
           ['N', 2, 'circle needs rings within rings'], ['A', 3, 'no fold']],
  Sealable: [['S', 1, 'kind {name}']],
  Emberable: [['P', 1, 'no flow']],
};
function guardProto(proto, v, name) {
  if (!v || v.shape !== 'sigil') throw new Refused('not a diagram');
  if (!proto) return;
  for (const [k, min, code] of PROTOS[proto]) {
    if (!(v.prof[k] >= min)) throw new Refused(code.replace('{name}', name));
  }
}

// 元素名录（§15 / §22.2）：元素 = 物质 × 相 × 激发，是命名层，不是形态。
// 只有「火」两轴都通（Heat ≥ 0.8）；冰 / 水 / 汽 压成一行，雷 / 奥 没有轴 → axis: false。
const ELEMENTS = {
  fire: { heat: 0.94, bond: 0.10, axis: true },
  ice: { heat: 0.25, bond: 0.85, axis: false },
  water: { heat: 0.50, bond: 0.50, axis: false },
  steam: { heat: 0.60, bond: 0.50, axis: false },
  lightning: { heat: null, bond: null, axis: false },
  arcane: { heat: null, bond: null, axis: false },
};

// ---------------------------------------------------------------- 名录（数据）：法术 = 一行
// 一行 = { proto, need, args, steps, reply }：
//   proto  协议名（PROTOS 的键；null = 任何图式值）
//   need   世界里的哪个槽必须先有东西（null = 不需要）
//   args   调用参数名（按位置绑定到步骤上下文）
//   steps  世界原语的序列：guard（[op, …]）或 op（spawn / set / add / move / burn / if）
//   reply  成功时的回复（字面量，或 { 字段: '$路径' }）
// 加一个法术 = 加一行；加一个元素 = ELEMENTS 加一行；世界与核心一行不改。
const CATALOG = {
  Generate: {
    proto: 'Cradle', need: null, args: [],
    steps: [
      ['absent', 'plant', 'occupied'],
      ['spawn', 'plant', { x: '$plot.x', z: '$plot.z', age: 0, burned: false, wilted: false, petals: '$prof.A' }],
    ],
    reply: 'sprout',
  },
  Alter: {
    proto: 'Sealable', need: 'plant', args: ['payload'],
    steps: [
      ['payload>0', 'no payload'],
      ['not', 'plant.wilted', 'wilted'],
      ['add', 'plant.age', { mul: [8.0, '$payload'] }],
      ['if', ['ge', '$plant.age', 18.0], ['set', 'plant.wilted', true]],
    ],
    reply: { age: '$plant.age', wilted: '$plant.wilted' },
  },
  Move: {
    proto: 'Sealable', need: 'plant', args: ['dest'],
    steps: [
      ['inPlot', 'dest', 'no destination'],
      ['move', 'plant', 'dest'],
    ],
    reply: { x: '$plant.x', z: '$plant.z' },
  },
  Destroy: {
    proto: 'Sealable', need: 'plant', args: ['payload'],
    steps: [
      ['payload>0', 'no payload'],
      ['ge', '$payload', '$plot.threshold', 'too weak'],
      ['burn'],
    ],
    reply: 'destroyed',
  },
  Ward: {
    proto: 'Sealable', need: null, args: [],
    steps: [['set', 'plot.warded', true]],
    reply: 'warded',
  },
  Conjure: {
    proto: 'Emberable', need: null, args: ['elemName', 'payload'],
    steps: [
      ['axis', 'elemName', 'no axis'],
      ['payload>0', 'no payload'],
      ['absent', 'element', 'occupied'],
      ['spawn', 'element', { kind: '$elemName', heat: '$def.heat', bond: '$def.bond', fuel: '$payload', age: 0 }],
    ],
    reply: 'kindled',
  },
};

// 路径求值：'$prof.A' → ctx.prof.A；{ mul: [a, b] } → a·b
function getPath(ctx, path) {
  let o = ctx;
  for (const k of path.split('.')) { if (o == null) return undefined; o = o[k]; }
  return o;
}
function val(x, ctx) {
  if (typeof x === 'string' && x.charAt(0) === '$') return getPath(ctx, x.slice(1));
  if (x && typeof x === 'object' && x.mul) return val(x.mul[0], ctx) * val(x.mul[1], ctx);
  return x;
}
function setPath(ctx, path, v) {
  const ks = path.split('.'); const last = ks.pop();
  let o = ctx;
  for (const k of ks) o = o[k];
  o[last] = v;
}
function replyOf(r, ctx) {
  if (typeof r === 'string' && r.charAt(0) === '$') return val(r, ctx);
  if (r && typeof r === 'object') {
    const o = {};
    for (const k of Object.keys(r)) o[k] = val(r[k], ctx);
    return o;
  }
  return r;
}

// 通用施法：名录查一行 → 查协议 → 造事件（世界怎么变是 World 的事）
function cast(name, v, ...args) {
  const entry = CATALOG[name];
  if (!entry) throw new Refused('no such spell: ' + name);
  guardProto(entry.proto, v, name);
  return { shape: 'event', kind: name, prof: v.prof, args: args };
}
const capName = s => s.charAt(0).toUpperCase() + s.slice(1);
function spellOf(name) {
  const key = capName(name);
  if (!CATALOG[key]) return null;
  return (v, ...args) => cast(key, v, ...args);
}
const LIB = {
  manifest: v => { if (!v || !v.prof) throw new Refused('not a diagram'); return { shape: 'field', prof: v.prof, content: v }; },
};
for (const name of Object.keys(CATALOG)) {
  LIB[name.charAt(0).toLowerCase() + name.slice(1)] = (v, ...args) => cast(name, v, ...args);
}

// ---------------------------------------------------------------- 世界 = REPL（堆 + 账本）
// 世界只认「槽 + 属性」和几个原语（spawn / set / add / move / burn）；它不认识法术名。
class World {
  constructor() {
    this.plot = { x: 0, z: 0, r: 0.90, threshold: 0.30, burned: false, warded: false };
    this.plant = null;
    this.element = null;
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
    const entry = CATALOG[ev.kind];
    if (!entry) throw new Refused('unknown event: ' + ev.kind);
    if (this.plot.burned) throw new Refused('burned');
    const ctx = { prof: ev.prof, plot: this.plot, plant: this.plant, element: this.element };
    (entry.args || []).forEach((k, i) => { ctx[k] = ev.args[i]; });
    if (ctx.elemName !== undefined) ctx.def = ELEMENTS[ctx.elemName];
    if (entry.need && !this[entry.need]) throw new Refused('no target');
    for (const st of entry.steps) this._step(st, ctx);
    return replyOf(entry.reply, ctx);
  }
  _cond(c, ctx) {
    if (c[0] === 'ge') return val(c[1], ctx) >= val(c[2], ctx);
    if (c[0] === 'lt') return val(c[1], ctx) < val(c[2], ctx);
    return !!getPath(ctx, c[1]);
  }
  _step(st, ctx) {
    switch (st[0]) {
      // —— guard：先查条件，失败即拒收 ——
      case 'absent': if (ctx[st[1]]) throw new Refused(st[2]); return;
      case 'not': if (getPath(ctx, st[1])) throw new Refused(st[2]); return;
      case 'payload>0': if (!(ctx.payload > 0)) throw new Refused(st[1]); return;
      case 'axis': { const el = ELEMENTS[ctx[st[1]]]; if (!el || !el.axis) throw new Refused(st[2]); return; }
      case 'lt': if (!(val(st[1], ctx) < val(st[2], ctx))) throw new Refused(st[3]); return;
      case 'ge': if (!(val(st[1], ctx) >= val(st[2], ctx))) throw new Refused(st[3]); return;
      case 'inPlot': {
        const d = ctx[st[1]], pl = ctx.plot;
        if (Math.hypot(d.x - pl.x, d.z - pl.z) > pl.r) throw new Refused(st[2]);
        return;
      }
      // —— 原语：世界就这几件事 ——
      case 'spawn': {
        const init = {};
        for (const k of Object.keys(st[2])) init[k] = val(st[2][k], ctx);
        this[st[1]] = init; ctx[st[1]] = init;
        return;
      }
      case 'set': setPath(ctx, st[1], val(st[2], ctx)); return;
      case 'add': setPath(ctx, st[1], getPath(ctx, st[1]) + val(st[2], ctx)); return;
      case 'move': { const d = ctx[st[2]], p = ctx[st[1]]; p.x = d.x; p.z = d.z; return; }
      case 'burn': this.plot.burned = true; if (this.plant) { this.plant.burned = true; this.plant.wilted = true; } return;
      case 'if': if (this._cond(st[1], ctx)) this._step(st[2], ctx); return;
      default: throw new Error('bad world step: ' + st[0]);
    }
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

console.log('== F. 例：创造元素 · 火焰（conjure）==');
{
  const 焰 = ev(ST.port);                      // 焰预设 = 一条开放笔（P1）
  const c = LIB.conjure(焰, 'fire', 0.6);
  check('conjure(—, "fire", 0.6) → 事件 Conjure（焰 = 一条开放笔，P1）',
    c.shape === 'event' && c.kind === 'Conjure' && c.prof.P === 1);
  check('conjure(环, "fire", 0.6) → no flow（闭合笔没有流）',
    refuseOf(() => LIB.conjure(E('环'), 'fire', 0.6)) === 'no flow');
  check('conjure(法阵, "fire", 0.6) → 放行（P8；同一张图换个动词）',
    LIB.conjure(E('法阵'), 'fire', 0.6).kind === 'Conjure');
  const W = new World();
  const r = run(ev(P.call('conjure', ST.port, P.lit('fire'), P.lit(0.6))), W);
  check('空地块 conjure → kindled，element = fire（heat 0.94 / bond 0.10 / fuel 0.6）',
    r[0].ok && W.element && W.element.kind === 'fire' && W.element.heat === 0.94 && W.element.fuel === 0.6);
  check('同地块再 conjure → occupied',
    run(ev(P.call('conjure', ST.port, P.lit('fire'), P.lit(0.6))), W)[0].code === 'occupied');
  check('荷 0 → no payload',
    run(ev(P.call('conjure', ST.port, P.lit('fire'), P.lit(0))), new World())[0].code === 'no payload');
  check('conjure(—, "ice", 0.6) → no axis（名录有冰，缺轴）',
    run(ev(P.call('conjure', ST.port, P.lit('ice'), P.lit(0.6))), new World())[0].code === 'no axis');
  check('let 焰 = — in conjure(焰, "fire", 0.6) → 程序层同一件事',
    ev(P.let('焰', ST.port, P.call('conjure', P.v('焰'), P.lit('fire'), P.lit(0.6)))).kind === 'Conjure');
  const Wb = new World();
  run(ev(P.call('generate', V.法阵)), Wb);
  run(ev(P.call('destroy', V.环, P.lit(0.6))), Wb);
  check('burned 后 conjure → burned',
    run(ev(P.call('conjure', ST.port, P.lit('fire'), P.lit(0.6))), Wb)[0].code === 'burned');
}

console.log('== G. 名录是数据：加一个法术 = 加一行 ==');
{
  check('六个法术都是名录里的数据行（Generate / Alter / Move / Destroy / Ward / Conjure）',
    ['Generate', 'Alter', 'Move', 'Destroy', 'Ward', 'Conjure'].every(k => CATALOG[k] && Array.isArray(CATALOG[k].steps)));
  check('世界不按法术名分支：_recv 只查 CATALOG[ev.kind] 并跑 steps',
    !/_recv[\s\S]*ev\.kind ===/.test(String(World.prototype._recv)));
  // 新法术只加一行数据：不写函数、不改 World、不改核心
  CATALOG.Blight = {
    proto: 'Sealable', need: 'plant', args: [],
    steps: [['set', 'plant.wilted', true]],
    reply: 'blighted',
  };
  const W = new World();
  run(ev(P.call('generate', V.法阵)), W);
  const b = run(ev(P.call('blight', V.环)), W);
  check('加一行数据 Blight（无函数、无分支）→ 世界接收 blighted，花 wilted',
    b[0].ok && b[0].result === 'blighted' && W.plant.wilted === true);
  check('新法术的协议来自数据：无封（Loop）→ kind Blight',
    refuseOf(() => ev(P.call('blight', ST.loop))) === 'kind Blight');
  const W2 = new World();
  check('新法术的世界条件来自数据：空地块 → no target',
    run(ev(P.call('blight', V.环)), W2)[0].code === 'no target');
  check('未登记的名字 → no such spell: nope',
    refuseOf(() => ev(P.call('nope', V.环))) === 'no such spell: nope');
  delete CATALOG.Blight;
}

console.log('');
if (bad) {
  console.log('[FAIL] ' + bad + ' 条不符：' + fails.join(' | '));
  process.exitCode = 1;
} else {
  console.log('[SIGIL_CORE] ALL GREEN — ' + ok + ' 条');
}
