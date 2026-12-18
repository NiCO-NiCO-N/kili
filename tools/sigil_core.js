// SIGIL_CORE.md v1.7 参考实现：图式项 → 值 → 参数（测量读数）→ 协议 / 相态 → 事件 → 世界
//
// 三层语法（v1.1 的对应原则；v1.6 逻辑进图式层；v1.7 程序层补全控制流）：
//   图式项 S（可画，唯一对应墨迹；构造子见 sigil_term.js）：
//     ○ loop | ◎ sealed | — port | S ⊗ S | nest(ring, S) | rep(m, S)
//     | not(A) 划（一条穿圈的开放笔）| and(A, B) 交（两圈区域交叠）| or(A, B) 触（两圈边界相接）
//     墨迹上没有变量、没有 λ、没有「封包装」；封是某一圈的性质（围住锚点）。
//   程序项 P（施法层，不可画；是施法者的动作，不在墨迹上）：
//     x | λx. P | P P | let x = P in P | if Q then P else P | f(P,…,P) | 字面量；图式项 S 是 P 的子集。
//     v1.7 补上控制流：for i in lo..hi do P（有界，≤64 步）| seq(P, P) | 算术 + - * / | count(x, dial)。
//   逻辑 Q（程序层的条件）：holds(x, 公式) | Q ∧ Q | Q ∨ Q | ¬Q —— 公式写在读数上。
//   v1.6：图式项 S 本身也能当公式读（satTerm）：原子 = 任意图 P，v ⊒ prof(P)（五个拓扑读数逐项 ≥）；
//     not/and/or 就是 ¬ ∧ ∨。所以 holds(x, Seal(Loop)) 与 holds(x, atom('seal','>=',1/3) ∧ …) 是同一件事；
//     协议（guardProto）也接受图式项 —— 划 / 交 / 触 画在墨迹上，就是在写条件。
//   v1.7：if 在程序层（分支是时间，不是结构）；for 的次数可以来自法阵（count(v,'fold') = 瓣数 A）——
//     条件是划/交/触，次数是 rep 的 m；分支与迭代本身不上墨迹。
// 值：sigil（图式项 + 读数 + 参数）/ field / event / batch（事件批，run 按序交世界）/ closure；带墨迹测量的值还带 M（Measure）
// 参数（dials）：v1.18 墨迹推出相态 5 数 —— 墨迹给 26 维（拓扑 5 + 形态 16 + 墨迹推出的热/键/晶/浆/流）；
//   量 / 粒 / 纯 / 时（mass/grain/purity/age）仍属世界（plot.base；之后由逻辑语法的法阵模块推出）。
//   拓扑 5（rings/flow/depth/fold/seal，法阵 = 满刻度）→ 能力（协议）
//   形态 16（fill/bend/spin/stretch/spread/drift + h1..h8 + cont + seed）→ 场的样子（不决定物质，§22）
//   相态 5（heat/bond/crystal/plasma/fluid）：墨迹自己推出（measureInk 的几何判据）→ 法阵调到对应数就代表对应物质
//   世界 9 数（plot.base：地形给基底，也可直接设）：带世界的 dials(prof, M, st) 先并入世界 9 数、再并入墨迹 26 维
//   → 30 键（相态 5 键由墨迹覆盖世界；mass/grain/purity/age 仍世界）。
//   没有 M 时只有拓扑 5 维（readParams 在 index.html）；没有世界时 dials 只有 26 维。
// 公式（L）：atom(dial, cmp, k) | and | or | not —— 协议与逻辑条件是同一种公式；
//   法阵是让公式真或假的模型（atom 就是法阵上的一个读数事实）。
// 标准库：manifest / generate / alter / move / destroy / ward / temper（LIB 里的普通函数，核心 ev 不认识它们）
//   v1.11：库 = 命名空间 lib.field / lib.plant / lib.ward / lib.element（LIB.plant.generate 或
//   call('lib.plant.generate', …)）；扁平别名 LIB.generate / call('generate') 照旧；库名不符 → no such spell。
// 命名层（v1.11，§14，仅展示）：名字不是类型 —— 元素 = 5 个连续数；nameOf(state, eps) 把它投到 B⁵
//   （α=η=heat、β=plasma、γ=crystal、ε=地形偏移），六通道高斯软权重（σ_G = 0.25）；世界与场都不读它。
// 世界是数据：CATALOG（法术 = 一行）、TERRAINS（基底 9 数 = 数据）。没有物品表：temper 不匹配名字。
//   temper(v, pay)：state = base × clamp(pay) —— 世界设 9 个数（plot.base）；荷 = 耦合强度
//   （荷 1 = 完整反映、荷 0 = 无；量 = 荷、时 = 0 新生）；元素 = 这 9 个连续数，不是名字；
//   法阵自己推出相态 5 数（v1.18），但不改世界（temper 的基底仍是世界 plot.base）。
// 求值是纯的；效果只发生在 run() 里（把事件交给 World.receive）。
// 金标：① 29 条墨迹 → 图式项 → prof == measureInk（C/P/N/A/S）
//       ② 29 条可画（封对包含向上封闭） ③ 29 条 pretty ↔ 项互逆
//       ④ 组合子定律（含 S 可 > N） ⑤ 协议守卫（公式） ⑥ 世界规则 ⑦ 程序层抽象
//       ⑧ 参数：dials(prof, M) / phaseOf / temperState / temper（无测量 → no measure） ⑨ 逻辑语句：sat / guardFormula / if
//       ⑩ 逻辑拓扑：图式项当公式（satTerm / guardTerm；划 ¬ 交 ∧ 触 ∨）
//       ⑪ 控制流：for（有界）/ seq / 算术 / count（次数读自法阵）→ 事件批按序交世界
//       ⑫ 命名层：B⁵ 软权重（toB5 / nameWeights / nameOf / terrainEps，仅展示）
//       ⑬ 多个库 / 命名空间：LIB.field / plant / ward / element，点号名解析（lib.plant.generate）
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
  if: (cond, a, b) => ({ op: 'if', cond, a, b }),
  call: (name, ...args) => ({ op: 'call', name, args }),
  lit: v => ({ op: 'lit', v }),
  // v1.7 控制流与算术（仍然有界、总函数）
  for: (x, lo, hi, body) => ({ op: 'for', x, lo, hi, body }),   // for i in lo..hi do body
  seq: (a, b) => ({ op: 'seq', a, b }),                         // 先 a 后 b（事件按序交世界）
  bin: (f, a, b) => ({ op: 'bin', f, a, b }),                   // + - * /
  count: (x, dial) => ({ op: 'count', x, dial }),               // 读数还原成整数（瓣 / 圈 / 臂 / 层 / 封）
};

// 逻辑语句（程序层的条件）：对绑定在环境里的图式值断言一条公式（公式写在读数上）
const Q = {
  holds: (x, f) => ({ op: 'holds', x, f }),
  and: (...xs) => ({ op: 'and', xs }),
  or: (...xs) => ({ op: 'or', xs }),
  not: x => ({ op: 'not', x }),
};
function holds(q, env) {
  switch (q.op) {
    case 'holds': {
      const v = env[q.x];
      if (!v || v.shape !== 'sigil') throw new Refused('not a diagram');
      return sat(q.f, v.dials || dials(v.prof));
    }
    case 'and': return q.xs.every(x => holds(x, env));
    case 'or': return q.xs.some(x => holds(x, env));
    case 'not': return !holds(q.x, env);
    default: throw new Error('bad condition: ' + q.op);
  }
}

// ---------------------------------------------------------------- 求值（纯）
const MAX_ITER = 64;   // 有界迭代的燃料：总函数，不会转死
function asNum(v, t) {
  if (typeof v !== 'number' || !isFinite(v)) throw new Refused('not a number', t);
  return v;
}
// 把一步的值收进事件批：事件 → 追加；批 → 摊平；其余忽略
function collect(v, items) {
  if (v && v.shape === 'event') items.push(v);
  else if (v && v.shape === 'batch') items.push.apply(items, v.items);
}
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
    case 'if':
      return holds(t.cond, env) ? ev(t.a, env) : ev(t.b, env);
    case 'call': {
      const f = callable(t.name);
      if (typeof f !== 'function') throw new Refused('no such spell: ' + t.name, t);
      return f.apply(null, t.args.map(a => ev(a, env)));
    }
    case 'lit': return t.v;
    // v1.7：有界迭代。lo / hi 求值成数，整数化（lo 向上、hi 向下）；上界来自读数时用 count。
    // 体是事件 → 收成批（run 按序交世界）；否则返回最后一步的值；0 次 → null。
    case 'for': {
      const lo = Math.ceil(asNum(ev(t.lo, env), t)), hi = Math.floor(asNum(ev(t.hi, env), t));
      if (hi - lo + 1 > MAX_ITER) throw new Refused('too many iterations', t);
      const items = []; let last = null;
      for (let i = lo; i <= hi; i++) {
        const v = ev(t.body, Object.assign({}, env, { [t.x]: i }));
        collect(v, items); last = v;
      }
      return items.length ? { shape: 'batch', items } : last;
    }
    // v1.7：顺序。a 先、b 后；两者的事件收成批（按序），否则返回 b 的值。
    case 'seq': {
      const items = [];
      const a = ev(t.a, env), b = ev(t.b, env);
      collect(a, items); collect(b, items);
      return items.length ? { shape: 'batch', items } : b;
    }
    // v1.7：算术（只对数字；除零拒收）
    case 'bin': {
      const a = asNum(ev(t.a, env), t), b = asNum(ev(t.b, env), t);
      switch (t.f) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/':
          if (b === 0) throw new Refused('division by zero', t);
          return a / b;
        default: throw new Error('bad op: ' + t.f);
      }
    }
    // v1.7：读数 → 整数。count(v, 'fold') = A（瓣数）、'rings' = C、'flow' = P、'depth' = N、'seal' = S。
    // 这是 for 的上界来源：次数是法阵自己的读数，不是施法者写的字面量。
    case 'count': {
      const v = env[t.x];
      if (!v || v.shape !== 'sigil') throw new Refused('not a diagram', t);
      if (!Object.prototype.hasOwnProperty.call(FULL, t.dial)) throw new Refused('no such count: ' + t.dial, t);
      const d = v.dials || dials(v.prof);
      return Math.round(d[t.dial] * FULL[t.dial]);
    }
    default: throw new Error('bad term: ' + t.op);
  }
}
// 图式项 → 值：先查可画性（几何律），再算读数与调参
function evalSigil(t) {
  const why = ST.unrealizable(t);
  if (why) throw new Refused('unrealizable: ' + why, t);
  const p = ST.prof(t);
  return { shape: 'sigil', term: t, prof: p, dials: dials(p) };
}

// ---------------------------------------------------------------- 调参（dials）：法阵 = 一组参数
// 五个读数归一成五个参数；单位 = 法阵（满刻度 1.00）：
//   rings = C/3   flow = P/8   depth = N/3   fold = A/8   seal = S/3
const FULL = { rings: 3, flow: 8, depth: 3, fold: 8, seal: 3 };
const DIAL_OF = { rings: 'C', flow: 'P', depth: 'N', fold: 'A', seal: 'S' };
// 拓扑五维永远有；带测量 M 时并入 readParams(M) 的形态 16 维 + 墨迹推出的相态 5 数（26 维）；
// 带世界 9 数 st 时先并入世界 9 数、再并入墨迹（相态 5 键由墨迹覆盖世界，量/粒/纯/时 仍世界）→ 30 维（v1.18）。
function dials(prof, M, st) {
  const d = {};
  for (const k of Object.keys(FULL)) d[k] = prof[DIAL_OF[k]] / FULL[k];
  if (st) Object.assign(d, matterOf(st));
  if (M && F.readParams) Object.assign(d, F.readParams(M));
  return d;
}

// 逻辑语句（公式）：原子 = 法阵上的一个几何事实（读数 vs 阈值）；连接词 ∧ ∨ ¬。
//   atom('flow', '>=', 0.25)  ↔ 至少两条开放笔；atom('fold', '>=', 0.375) ↔ 至少三折。
// 协议（类型）与物品规格是同一种公式 —— 法阵是让公式真或假的模型。
const EPS = 1e-9;
const CMP = {
  '=': (a, b) => Math.abs(a - b) < EPS,
  '>': (a, b) => a > b + EPS,
  '>=': (a, b) => a >= b - EPS,
  '<': (a, b) => a < b - EPS,
  '<=': (a, b) => a <= b + EPS,
};
const L = {
  atom: (d, cmp, k, code) => ({ op: 'atom', d, cmp, k, code: code || null }),
  and: (...xs) => ({ op: 'and', xs }),
  or: (...xs) => ({ op: 'or', xs }),
  not: (x, code) => ({ op: 'not', x, code: code || null }),
};
function sat(f, d) {
  if (ST.isSigil(f)) return satTerm(f, d);   // v1.6：图式项本身也是公式（划 / 交 / 触）
  switch (f.op) {
    case 'atom': return CMP[f.cmp](d[f.d], f.k);
    case 'and': return f.xs.every(x => sat(x, d));
    case 'or': return f.xs.some(x => sat(x, d));
    case 'not': return !sat(f.x, d);
    default: throw new Error('bad formula: ' + f.op);
  }
}
// 守卫：公式里第一个不成立的原子 → 它的拒收码（次序 = 公式里写的次序）
function guardFormula(f, d, name) {
  if (ST.isSigil(f)) return guardTerm(f, d, name);   // 图式项当协议：拒收码 = 第一个不成立的图
  switch (f.op) {
    case 'atom': return sat(f, d) ? null : (f.code || 'not satisfied').replace('{name}', name);
    case 'and': {
      for (const x of f.xs) { const r = guardFormula(x, d, name); if (r) return r; }
      return null;
    }
    case 'or': {
      for (const x of f.xs) if (guardFormula(x, d, name) === null) return null;
      return f.xs.length ? guardFormula(f.xs[0], d, name) : 'no match';
    }
    case 'not': return guardFormula(f.x, d, name) === null ? (f.code || 'not satisfied').replace('{name}', name) : null;
    default: throw new Error('bad formula: ' + f.op);
  }
}

// ---------------------------------------------------------------- 逻辑拓扑（v1.6）：图式项 = 公式
// 原子 = 任意图 P（样本）：v ⊒ prof(P) —— 五个拓扑读数逐项 ≥（v 的能力至少盖住 P）。
//   Seal(Loop) 真 ⇔ 有圈且封；Rep(3, Seal(Loop)) 真 ⇔ 圈、封、折数 ≥ 3；
//   Loop ⊗ Loop 真 ⇔ C ≥ 2（不要求嵌套）；Port×2 真 ⇔ P ≥ 2。
// 划 not(A) = ¬A；交 and(A, B) = A ∧ B；触 or(A, B) = A ∨ B；接 join(A, B) = A ∧ B（与 ⊗ 同读数，
// 当公式时与 and 同义：两条通路都要成立）。
const PROF_DIAL = { C: 'rings', P: 'flow', N: 'depth', A: 'fold', S: 'seal' };
function satTerm(t, d) {
  switch (t.op) {
    case 'not': return !satTerm(t.a, d);
    case 'and': case 'join': return satTerm(t.a, d) && satTerm(t.b, d);
    case 'or': return satTerm(t.a, d) || satTerm(t.b, d);
    default: {
      const p = ST.prof(t);
      for (const k of Object.keys(PROF_DIAL)) {
        const v = d[PROF_DIAL[k]];
        if (v === undefined) throw new Error('satTerm: no dial ' + PROF_DIAL[k]);
        if (!(v + EPS >= p[k] / FULL[PROF_DIAL[k]])) return false;
      }
      return true;
    }
  }
}
// 守卫：第一个不成立的图（按写的次序）；拒收码 'not satisfied: <pretty>'
function guardTerm(t, d, name) {
  switch (t.op) {
    case 'not': return satTerm(t.a, d) ? 'not satisfied: ' + ST.pretty(t) : null;
    case 'and': case 'join': {
      for (const x of [t.a, t.b]) { const r = guardTerm(x, d, name); if (r) return r; }
      return null;
    }
    case 'or': {
      for (const x of [t.a, t.b]) if (guardTerm(x, d, name) === null) return null;
      return guardTerm(t.a, d, name);
    }
    default: return satTerm(t, d) ? null : 'not satisfied: ' + ST.pretty(t);
  }
}

// 协议 = 公式（阈值同 v1.1；次序固定，与 Core CanGenerate 一致）
const PROTOS = {
  Cradle: L.and(
    L.atom('flow', '>=', 2 / 8, 'circle needs more strokes'),
    L.atom('rings', '>=', 2 / 3, 'circle needs closed rings'),
    L.atom('depth', '>=', 2 / 3, 'circle needs rings within rings'),
    L.atom('fold', '>=', 3 / 8, 'no fold')),
  Sealable: L.atom('seal', '>=', 1 / 3, 'kind {name}'),
};
function guardProto(proto, v, name) {
  if (!v || v.shape !== 'sigil') throw new Refused('not a diagram');
  if (!proto) return;
  const f = typeof proto === 'string' ? PROTOS[proto] : proto;   // 名字或公式本身都可以
  if (!f) throw new Error('bad protocol: ' + proto);
  const why = guardFormula(f, v.dials || dials(v.prof), name);
  if (why) throw new Refused(why);
}

// ---------------------------------------------------------------- 世界 9 数（相态 5 + 量 / 形 / 质 / 时）与基底（数据）
// 元素不改变形态（§22）：世界 9 数不读拓扑 5 维（能做什么）与形态 16 维（长什么样）；没有物品表、没有名字匹配。
// v1.16 / v1.17：这 9 个数属于世界（`plot.base`：地形给基底 TERRAINS，也可直接设）；法阵的读数 = 它所在世界的 9 数。
//   相态 5：heat / bond / crystal / plasma / fluid（物质 × 相）
//   量 1：mass（有多少；0 没有 .. 1 满；temper 后 mass = 荷 —— 原 fuel 并入）
//   形 1：grain（颗粒；0 光滑 .. 1 颗粒）
//   质 1：purity（纯度；0 杂 .. 1 纯）
//   时 1：age（存在多久；0 新生 .. 1 成熟）
const PHASE_KEYS = ['heat', 'bond', 'crystal', 'plasma', 'fluid'];
const WORLD_KEYS = ['heat', 'bond', 'crystal', 'plasma', 'fluid', 'mass', 'grain', 'purity', 'age'];
const TERRAINS = {
  earth: { heat: 0.25, bond: 0.65, crystal: 0.70, plasma: 0.10, fluid: 0.20, mass: 1.00, grain: 0.55, purity: 0.60, age: 0.00 },
  water: { heat: 0.35, bond: 0.25, crystal: 0.10, plasma: 0.05, fluid: 0.85, mass: 1.00, grain: 0.08, purity: 0.85, age: 0.00 },
  ember: { heat: 0.80, bond: 0.20, crystal: 0.05, plasma: 0.60, fluid: 0.35, mass: 1.00, grain: 0.70, purity: 0.40, age: 0.00 },
};
function phaseOf(d) {
  const o = {};
  for (const k of PHASE_KEYS) o[k] = d[k];
  return o;
}
function matterOf(d) {
  const o = {};
  for (const k of WORLD_KEYS) o[k] = d[k];
  return o;
}
// 调质：state = 世界 9 数 × clamp(pay)（荷 = 耦合强度：荷 1 完整反映、荷 0 无；地形 age = 0 ⇒ 新生物 age = 0）
function temperState(base, pay) {
  const k = Math.max(0, Math.min(1, Number(pay) || 0));
  const o = {};
  for (const q of WORLD_KEYS) o[q] = base[q] * k;
  return o;
}

// ---------------------------------------------------------------- 命名层（§14，v1.11）：B⁵ 软权重，仅展示
// 名字不是类型：元素 = 5 个连续数；名字是 B⁵ 里的一个软区域（高斯权重，σ_G = 0.25）。
// 投影（展示层选择，不是定律；§15：六通道 = 两根物质轴 Heat/Bond + 两根魔力轴 β/γ）：
//   α = heat（相/热能）  β = plasma（击穿）  γ = crystal（中性 / 纯结构）  η = heat（火 ↔ 冰）
//   ε = 地形偏移（基底 heat − 0.5）
// 没有任何逻辑读它：元素本身（5 个数）就是类型；名字只给展示用（主通道 = argmax，分布才是答案）。
const B5_CHANNELS = {
  fire: [0.9, 0.3, 0.2, 0.9], ice: [0.1, 0.2, 0.2, 0.1], water: [0.4, 0.15, 0.2, 0.4],
  lightning: [0.5, 0.9, 0.2, 0.5], arcane: [0.5, 0.5, 0.9, 0.5], steam: [0.55, 0.4, 0.5, 0.7],
};
const B5_SIGMA = 0.25;
function toB5(st, eps) {
  const c = v => Math.max(0, Math.min(1, Number(v) || 0));
  const h = c(st && st.heat), be = c(st && st.plasma), g = c(st && st.crystal);
  return [h, be, g, h, Number(eps) || 0];
}
function nameWeights(st, eps) {
  const b = toB5(st, eps);
  const q = [b[0] + b[4], b[1], b[2], b[3]];
  const w = {}; let sum = 0;
  for (const k of Object.keys(B5_CHANNELS)) {
    const c = B5_CHANNELS[k];
    let d2 = 0;
    for (let i = 0; i < 4; i++) d2 += (q[i] - c[i]) * (q[i] - c[i]);
    const v = Math.exp(-d2 / (2 * B5_SIGMA * B5_SIGMA));
    w[k] = v; sum += v;
  }
  for (const k of Object.keys(w)) w[k] /= sum;
  return w;
}
function nameOf(st, eps) {
  const w = nameWeights(st, eps);
  let best = null, bw = -1;
  for (const k of Object.keys(w)) if (w[k] > bw) { bw = w[k]; best = k; }
  return best;
}
function terrainEps(t) {
  const b = (t && typeof t === 'object') ? t : (TERRAINS[t] || TERRAINS.earth);
  return b.heat - 0.5;
}

// ---------------------------------------------------------------- 名录（数据）：法术 = 一行
// 一行 = { proto, need, args, steps, reply }：
//   proto  协议名（PROTOS 的键；null = 任何图式值）
//   need   世界里的哪个槽必须先有东西（null = 不需要）
//   args   调用参数名（按位置绑定到步骤上下文）
//   steps  世界原语的序列：guard（[op, …]）或 op（spawn / set / add / move / burn / if）
//   reply  成功时的回复（字面量，或 { 字段: '$路径' }）
// 加一个法术 = 加一行；加一种基底 = TERRAINS 加一行；世界与核心一行不改。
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
  Temper: {
    proto: null, need: null, args: ['payload'],
    steps: [
      ['temperState', 'no measure'],
      ['payload>0', 'no payload'],
      ['absent', 'element', 'occupied'],
      ['spawn', 'element', { heat: '$state.heat', bond: '$state.bond', crystal: '$state.crystal',
                             plasma: '$state.plasma', fluid: '$state.fluid', mass: '$state.mass',
                             grain: '$state.grain', purity: '$state.purity', age: '$state.age', seed: '$M.seed' }],
    ],
    reply: { heat: '$state.heat', bond: '$state.bond', crystal: '$state.crystal',
             plasma: '$state.plasma', fluid: '$state.fluid', mass: '$state.mass',
             grain: '$state.grain', purity: '$state.purity', age: '$state.age' },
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
// v1.11：名字可带库命名空间：'generate' | 'plant.generate' | 'lib.plant.generate'
//   （库名与法术不符 / 未知库 / 未知法术 → no such spell: <原名>）
const SPELL_LIB = {
  Generate: 'plant', Alter: 'plant', Move: 'plant', Destroy: 'plant',
  Ward: 'ward', Temper: 'element',
};
const capName = s => s.charAt(0).toUpperCase() + s.slice(1);
function spellName(name) {
  const parts = String(name).split('.');
  if (parts.length > 3 || (parts.length === 3 && parts[0] !== 'lib')) return null;
  const key = capName(parts[parts.length - 1]);
  if (!Object.prototype.hasOwnProperty.call(CATALOG, key)) return null;
  if (parts.length === 1) return key;
  const lib = parts.length === 3 ? parts[1] : parts[0];
  return SPELL_LIB[key] === lib ? key : null;
}
function cast(name, v, ...args) {
  const key = spellName(name);
  if (!key) throw new Refused('no such spell: ' + name);
  const entry = CATALOG[key];
  guardProto(entry.proto, v, key);
  return { shape: 'event', kind: key, prof: v.prof, M: v.M || null, args: args };
}
function spellOf(name) {
  const key = spellName(name);
  if (!key) return null;
  return (v, ...args) => cast(key, v, ...args);
}
const LIB = {
  manifest: v => { if (!v || !v.prof) throw new Refused('not a diagram'); return { shape: 'field', prof: v.prof, content: v }; },
};
for (const name of Object.keys(CATALOG)) {
  LIB[name.charAt(0).toLowerCase() + name.slice(1)] = (v, ...args) => cast(name, v, ...args);
}
// v1.11：库 = 命名空间（每组一张表）。扁平别名保留（LIB.generate / call('generate') 照旧）。
//   lib.field.manifest · lib.plant.generate/alter/move/destroy · lib.ward.ward · lib.element.temper
// 'ward' 既是扁平动词也是库名：函数本身就是命名空间（LIB.ward(v) 与 LIB.ward.ward(v) 同一函数）。
LIB.field = { manifest: LIB.manifest };
LIB.plant = { generate: LIB.generate, alter: LIB.alter, move: LIB.move, destroy: LIB.destroy };
LIB.element = { temper: LIB.temper };
LIB.ward.ward = LIB.ward;

// 名字 → 可调用（v1.11）：扁平（'generate'）| 库命名空间（'plant.generate' / 'lib.plant.generate'）| 名录动态行（spellOf）
function callable(name) {
  const parts = String(name).split('.');
  if (parts.length === 1) return typeof LIB[name] === 'function' ? LIB[name] : spellOf(name);
  const lib = parts.length === 3 && parts[0] === 'lib' ? parts[1] : (parts.length === 2 ? parts[0] : null);
  if (lib === null) return null;
  const group = LIB[lib];
  const verb = parts[parts.length - 1];
  return group && typeof group[verb] === 'function' ? group[verb] : null;
}

// ---------------------------------------------------------------- 世界 = REPL（堆 + 账本）
// 世界只认「槽 + 属性」和几个原语（spawn / set / add / move / burn）；它不认识法术名。
class World {
  constructor(terrain = 'earth') {
    const base = TERRAINS[terrain] || TERRAINS.earth;
    this.plot = { x: 0, z: 0, r: 0.90, threshold: 0.30, burned: false, warded: false,
                  terrain: TERRAINS[terrain] ? terrain : 'earth', base: Object.assign({}, base) };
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
    const ctx = { prof: ev.prof, M: ev.M || null, dials: dials(ev.prof, ev.M || null, this.plot.base),
                  plot: this.plot, plant: this.plant, element: this.element };
    (entry.args || []).forEach((k, i) => { ctx[k] = ev.args[i]; });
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
      case 'temperState': {
        // 调质（v1.16）：世界 5 数（plot.base）× 荷 —— 法阵只反映世界，不自设相态（不匹配名字、不查表）
        if (!ctx.M) throw new Refused(st[1]);   // 调质是法阵的事件：要墨迹测量
        ctx.state = temperState(ctx.plot.base, ctx.payload);
        return;
      }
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
// 跑一个值：一个程序项 = 一个值；事件交给世界（按序），批 = 多个事件依次交；场不写账本
function run(v, W) {
  if (!v) return [];
  if (v.shape === 'event') return [W.receive(v)];
  if (v.shape === 'batch') return v.items.map(e => W.receive(e));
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
// v1.4：从夹具墨迹构造带测量的值（参数 = 拓扑 + 几何 + 谱 + 物质 + 材质）
function inkVal(name, st) {
  const c = cases.find(x => x[0] === name) || cases.find(x => x[0].includes(name));
  if (!c) throw new Error('no fixture: ' + name);
  const M = F.measureInk(c[1]);
  const r = parseSigil(c[1], M);
  const prof = ST.prof(r.term);
  // 缺省世界 = 土（与运行时的默认 plot.base 一致）：世界 9 数读的是世界（反映），不是墨迹
  return { shape: 'sigil', term: r.term, prof, M, dials: dials(prof, M, st || TERRAINS.earth) };
}
const iv = (name, st) => P.lit(inkVal(name, st));   // 把带测量的值当程序层字面量（可带世界 5 数）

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
  check('36 条墨迹 → 图式项 → 值：prof == 测量（' + match + '/' + total + '）', match === total && total === 36);
  check('36 条图式项都可画（封对包含向上封闭：' + wf + '/' + total + '）', wf === total && total === 36);
  check('36 条 pretty ↔ 项互逆（tree 是项的打印，不是第二套语法：' + rt + '/' + total + '）', rt === total && total === 36);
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

console.log('== F. 参数 = 测量读数：拓扑 5（能力）+ 形态 16（场）；世界 9 数属世界（反映，v1.16 / v1.17）==');
{
  const v法阵 = inkVal('法阵'), v环 = inkVal('环'), v焰 = inkVal('焰'), v盘 = inkVal('盘'), v涡 = inkVal('涡');
  const d法阵 = v法阵.dials, d焰 = v焰.dials;
  check('法阵 = 拓扑满刻度：rings / flow / depth / fold / seal 全 1.00',
    ['rings', 'flow', 'depth', 'fold', 'seal'].every(k => Math.abs(d法阵[k] - 1) < 1e-12));
  check('v1.18 墨迹参数向量 26 维 = 拓扑 5 + 形态 16 + 墨迹推出的相态 5 数（热 / 键 / 晶 / 浆 / 流）',
    Object.keys(dials(v法阵.prof, v法阵.M)).length === 26 &&
    ['fill', 'bend', 'spin', 'stretch', 'spread', 'drift', 'cont', 'h1', 'h8', 'seed'].every(k => typeof d法阵[k] === 'number') &&
    PHASE_KEYS.every(k => typeof dials(v法阵.prof, v法阵.M)[k] === 'number') &&
    Math.abs(d法阵.heat - 0.5315) < 1e-3 && Math.abs(d法阵.bond - 0.15) < 1e-12 &&
    Math.abs(d法阵.crystal - 1) < 1e-12 && d法阵.plasma === 0 && d法阵.fluid === 0);
  check('v1.18/v1.19 带世界 9 数 → 30 维 = 26 墨迹 + 4 世界（量 1.00 / 粒 .55 / 纯 .60 / 时 0 = 土）；相态 5 键 = 墨迹推出（法阵 热 .5315 / 键 .15 / 晶 1 / 浆 0 / 流 0），不是世界的 热 .25 / 键 .65 / 晶 .70',
    Object.keys(d法阵).length === 30 &&
    ['mass', 'grain', 'purity', 'age'].every(k => Math.abs(d法阵[k] - TERRAINS.earth[k]) < 1e-12) &&
    Math.abs(d法阵.heat - 0.5315) < 1e-3 && Math.abs(d法阵.bond - 0.15) < 1e-12 &&
    Math.abs(d法阵.crystal - 1) < 1e-12 && d法阵.plasma === 0 && d法阵.fluid === 0 &&
    Math.abs(d法阵.mass - 1.00) < 1e-12 && Math.abs(d法阵.grain - 0.55) < 1e-12 &&
    Math.abs(d法阵.purity - 0.60) < 1e-12 && d法阵.age === 0);
  check('没有墨迹测量 ⇒ 只有拓扑 5 维（dials(prof) 没有 fill / h3 / heat）',
    Object.keys(dials(E('法阵').prof)).length === 5 && dials(E('法阵').prof).fill === undefined &&
    dials(E('法阵').prof).heat === undefined);
  check('盘 / 涡 / 焰 的拓扑五维完全相同（0, 1/8, 0, 0, 0）—— 拓扑不参与相态',
    [v盘, v涡, v焰].every(v => ['rings', 'flow', 'depth', 'fold', 'seal'].every(k => Math.abs(v.dials[k] - d焰[k]) < 1e-12)));
  check('几何分开它们：焰 fill 1.00 · bend 0.88 · cont 0.01；盘 fill 1.00 · bend 0.71；涡 fill 0.21 · bend 0.73 · cont 0.55',
    Math.abs(d焰.fill - 1) < 1e-9 && d焰.bend > 0.85 && d焰.cont < 0.05 &&
    Math.abs(v盘.dials.fill - 1) < 1e-9 && v盘.dials.bend < 0.8 &&
    v涡.dials.fill < 0.3 && v涡.dials.cont > 0.4);
  check('谱分开三瓣与椭圆：三瓣 h3 0.375（h6 0.093）、椭圆 h2 0.344（h4 0.081）',
    inkVal('三瓣').dials.h3 > 0.3 && inkVal('三瓣').dials.h6 > 0.05 &&
    inkVal('椭圆').dials.h2 > 0.3 && inkVal('椭圆').dials.h4 > 0.05);
  check('谱读法阵的 8 折：h8 0.264、其余低（整条谱，不是只取 argmax）',
    d法阵.h8 > 0.2 && d法阵.h3 < 0.05 && d法阵.h4 < 0.05);
  check('stretch 读羽流（3.10 → 0.512）；spin 带符号（羽流手性 −1 → −0.039，焰 +0.885）',
    inkVal('羽流').dials.stretch > 0.4 && inkVal('羽流').dials.spin < 0 && d焰.spin > 0.8);

  // —— 相态 5 数由墨迹推出（v1.18）；量 / 粒 / 纯 / 时仍属世界 ——
  check('v1.18/v1.19 相态 5 数由墨迹推出（不是世界）：环 晶 1 / 盘 流 1 / 焰 流 1 热 .897 / 法阵 晶 1 热 .5315 / 羽流 浆 .499 流 .501 / 涡 浆 1',
    Math.abs(v环.dials.crystal - 1) < 1e-12 && v环.dials.fluid === 0 &&
    Math.abs(v盘.dials.fluid - 1) < 1e-12 && v盘.dials.crystal === 0 &&
    Math.abs(v焰.dials.fluid - 1) < 1e-12 && Math.abs(v焰.dials.heat - 0.897) < 1e-3 &&
    Math.abs(v法阵.dials.crystal - 1) < 1e-12 && Math.abs(v法阵.dials.heat - 0.5315) < 1e-3 &&
    Math.abs(inkVal('羽流').dials.plasma - 0.4991) < 1e-3 && Math.abs(inkVal('羽流').dials.fluid - 0.5009) < 1e-3 &&
    Math.abs(v涡.dials.plasma - 1) < 1e-2);
  check('v1.18 换世界不改墨迹推出的相态 5 数（焰 流 1 在土 / 水 / 余烬都一样）；量 / 粒 / 纯 / 时跟着世界变：土 粒 .55 纯 .60 / 水 粒 .08 纯 .85 / 余烬 粒 .70 纯 .40',
    PHASE_KEYS.every(k => inkVal('焰', TERRAINS.water).dials[k] === inkVal('焰', TERRAINS.earth).dials[k] &&
      inkVal('焰', TERRAINS.ember).dials[k] === inkVal('焰', TERRAINS.earth).dials[k]) &&
    Math.abs(inkVal('焰', TERRAINS.water).dials.grain - 0.08) < 1e-12 &&
    Math.abs(inkVal('焰', TERRAINS.ember).dials.purity - 0.40) < 1e-12 &&
    Math.abs(inkVal('法阵', TERRAINS.water).dials.grain - 0.08) < 1e-12);
  check('相态只有 5 个键（heat / bond / crystal / plasma / fluid）—— 拓扑 5 与形态 16 不在 phaseOf 里',
    Object.keys(phaseOf(TERRAINS.ember)).join(',') === 'heat,bond,crystal,plasma,fluid' &&
    ['rings', 'flow', 'depth', 'fold', 'seal', 'fill', 'bend', 'cont', 'h3'].every(k => !(k in phaseOf(TERRAINS.ember))));
  check('世界 9 数 = 相态 5 + 量 mass + 形 grain + 质 purity + 时 age（matterOf 9 个键，顺序固定）',
    Object.keys(matterOf(TERRAINS.ember)).join(',') === 'heat,bond,crystal,plasma,fluid,mass,grain,purity,age' &&
    Object.keys(matterOf(TERRAINS.ember)).length === 9);
  check('v1.18 世界的 4 数（量 / 粒 / 纯 / 时）同世界逐位相同（焰 / 环 / 法阵 / 盘）；换世界 grain / purity 跟着变：土 粒 .55 纯 .60 / 水 粒 .08 纯 .85 / 余烬 粒 .70 纯 .40',
    ['mass', 'grain', 'purity', 'age'].every(k => [v焰, v环, v法阵, v盘].every(v => v.dials[k] === v焰.dials[k])) &&
    ['mass', 'grain', 'purity', 'age'].every(k => inkVal('焰', TERRAINS.water).dials[k] === TERRAINS.water[k] &&
      inkVal('焰', TERRAINS.ember).dials[k] === TERRAINS.ember[k]) &&
    Math.abs(inkVal('焰', TERRAINS.earth).dials.grain - 0.55) < 1e-12 &&
    Math.abs(inkVal('焰', TERRAINS.ember).dials.purity - 0.40) < 1e-12 &&
    Math.abs(inkVal('法阵', TERRAINS.water).dials.grain - 0.08) < 1e-12);

  // —— 调质：temper(v, pay) → state = 世界 5 数 × clamp(pay)（荷 = 耦合强度）——
  const base = TERRAINS.earth;
  const s焰 = temperState(base, 0.6);
  check('temperState(base, pay) = base × clamp(pay) 对 9 数统一成立：土 × 0.6 = 热 .15 / 键 .39 / 晶 .42 / 浆 .06 / 流 .12 / 量 .60 / 粒 .33 / 纯 .36 / 时 0；pay ≥ 1 → 基底、pay 0 → 0',
    WORLD_KEYS.every(k => Math.abs(s焰[k] - base[k] * 0.6) < 1e-12) &&
    Math.abs(s焰.heat - 0.15) < 1e-12 && Math.abs(s焰.bond - 0.39) < 1e-12 &&
    Math.abs(s焰.crystal - 0.42) < 1e-12 && Math.abs(s焰.plasma - 0.06) < 1e-12 && Math.abs(s焰.fluid - 0.12) < 1e-12 &&
    Math.abs(s焰.mass - 0.60) < 1e-12 && Math.abs(s焰.grain - 0.33) < 1e-12 &&
    Math.abs(s焰.purity - 0.36) < 1e-12 && s焰.age === 0 &&
    WORLD_KEYS.every(k => Math.abs(temperState(base, 2)[k] - base[k]) < 1e-12) &&
    WORLD_KEYS.every(k => Math.abs(temperState(base, 0)[k]) < 1e-12));
  const c = LIB.temper(v焰, 0.6);
  check('temper(焰, 0.6) → 事件 Temper（不带名字）', c.shape === 'event' && c.kind === 'Temper');
  const W = new World();
  const r = run(ev(P.call('temper', iv('焰'), P.lit(0.6))), W);
  check('土基底 temper(焰, 0.6) → element = 世界 9 数 × 0.6（热 .15 / 键 .39 / 晶 .42 / 浆 .06 / 流 .12 / 量 .60 / 粒 .33 / 纯 .36 / 时 0），没有 kind、没有 fuel 字段',
    r[0].ok && W.element && !('kind' in W.element) && !('fuel' in W.element) &&
    Math.abs(W.element.heat - 0.15) < 1e-12 && Math.abs(W.element.bond - 0.39) < 1e-12 &&
    Math.abs(W.element.crystal - 0.42) < 1e-12 && Math.abs(W.element.plasma - 0.06) < 1e-12 &&
    Math.abs(W.element.fluid - 0.12) < 1e-12 && Math.abs(W.element.mass - 0.60) < 1e-12 &&
    Math.abs(W.element.grain - 0.33) < 1e-12 && Math.abs(W.element.purity - 0.36) < 1e-12 &&
    W.element.age === 0 && W.element.seed === W.element.seed);
  const W2 = new World();
  run(ev(P.call('temper', iv('盘'), P.lit(0.6))), W2);
  const W环 = new World();
  run(ev(P.call('temper', iv('环'), P.lit(0.6))), W环);
  const W法 = new World();
  const r法 = run(ev(P.call('temper', iv('法阵'), P.lit(0.6))), W法);
  check('法阵不设相态：temper(盘 / 环 / 法阵, 0.6) @ 土 与 temper(焰, 0.6) 逐位相同（法阵只反映世界）',
    r法[0].ok && [W2, W环, W法].every(Wx => WORLD_KEYS.every(k => Math.abs(Wx.element[k] - W.element[k]) < 1e-12)));
  const W水 = new World('water'), W烬 = new World('ember');
  run(ev(P.call('temper', iv('环'), P.lit(0.6))), W水);
  run(ev(P.call('temper', iv('环'), P.lit(0.6))), W烬);
  check('世界设成什么，调质物就是什么 × 荷：土 热 .15 / 水 .21 / 余烬 .48（同一张环；晶 土 .42 / 水 .06 / 余烬 .03；粒 水 .048 / 余烬 .42；纯 水 .51 / 余烬 .24）',
    Math.abs(W环.element.heat - 0.15) < 1e-12 && Math.abs(W水.element.heat - 0.21) < 1e-12 &&
    Math.abs(W烬.element.heat - 0.48) < 1e-12 &&
    Math.abs(W水.element.crystal - 0.06) < 1e-12 && Math.abs(W烬.element.crystal - 0.03) < 1e-12 &&
    Math.abs(W水.element.grain - 0.048) < 1e-12 && Math.abs(W烬.element.grain - 0.42) < 1e-12 &&
    Math.abs(W水.element.purity - 0.51) < 1e-12 && Math.abs(W烬.element.purity - 0.24) < 1e-12);
  check('没有墨迹测量的图式值 temper → no measure（调质是法阵的事件，要墨迹测量）',
    run(ev(P.call('temper', ST.port, P.lit(0.6))), new World())[0].code === 'no measure');
  check('同地块再 temper → occupied', run(ev(P.call('temper', iv('焰'), P.lit(0.6))), W)[0].code === 'occupied');
  check('荷 0 → no payload', run(ev(P.call('temper', iv('焰'), P.lit(0))), new World())[0].code === 'no payload');
  check('let 焰 = — in temper(焰, 0.6) → 程序层同一件事',
    ev(P.let('焰', ST.port, P.call('temper', P.v('焰'), P.lit(0.6)))).kind === 'Temper');

  const Wb = new World();
  run(ev(P.call('generate', V.法阵)), Wb);
  run(ev(P.call('destroy', V.环, P.lit(0.6))), Wb);
  check('burned 后 temper → burned',
    run(ev(P.call('temper', iv('焰'), P.lit(0.6))), Wb)[0].code === 'burned');
}

console.log('== G. 名录是数据：加一个法术 = 加一行 ==');
{
  check('六个法术都是名录里的数据行（Generate / Alter / Move / Destroy / Ward / Temper）',
    ['Generate', 'Alter', 'Move', 'Destroy', 'Ward', 'Temper'].every(k => CATALOG[k] && Array.isArray(CATALOG[k].steps)));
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

console.log('== H. 逻辑语句：公式写在读数上（协议 / 相态（读世界）/ if）==');
{
  const d = v => v.dials;
  const Q_or = L.or(L.atom('fold', '>=', 0.375), L.atom('flow', '>=', 0.5));
  const Q_not = L.not(L.atom('flow', '>=', 0.25));
  check('Cradle 是公式：法阵真、环假',
    sat(PROTOS.Cradle, d(E('法阵'))) === true && sat(PROTOS.Cradle, d(E('环'))) === false);
  check('∧：Cradle 的四个原子逐个成立（flow≥1/4 ∧ rings≥2/3 ∧ depth≥2/3 ∧ fold≥3/8）',
    sat(L.atom('flow', '>=', 0.25), d(E('法阵'))) && sat(L.atom('rings', '>=', 2 / 3), d(E('法阵'))) &&
    sat(L.atom('depth', '>=', 2 / 3), d(E('法阵'))) && sat(L.atom('fold', '>=', 0.375), d(E('法阵'))));
  check('∨：fold≥3/8 ∨ flow≥1/2 —— 三瓣真、羽流真、环假',
    sat(Q_or, d(E('三瓣'))) && sat(Q_or, d(E('羽流'))) && !sat(Q_or, d(E('环'))));
  check('¬：¬(flow ≥ 1/4) —— 环真、法阵假',
    sat(Q_not, d(E('环'))) && !sat(Q_not, d(E('法阵'))));
  const HOT = L.atom('heat', '>=', 0.8);
  check('v1.18 热也是公式（读墨迹推出的热）：heat ≥ 0.8 —— 焰（.897）/ 盘（.897）真；法阵（.166）/ 环（.396）假；换世界（余烬）不变',
    sat(HOT, d(inkVal('焰'))) === true && sat(HOT, d(inkVal('盘'))) === true &&
    sat(HOT, d(inkVal('法阵'))) === false && sat(HOT, d(inkVal('环'))) === false &&
    sat(HOT, d(inkVal('焰', TERRAINS.ember))) === true && sat(HOT, d(inkVal('法阵', TERRAINS.ember))) === false);
  const MASSY = L.atom('mass', '>=', 0.5);
  const AGED = L.atom('age', '>=', 0.5);
  check('量 / 时也是公式（读世界，v1.17）：mass ≥ 0.5 —— 土（量 1.00）真、世界量 0.30 假；age ≥ 0.5 —— 土（时 0）假、世界时 0.80 真',
    sat(MASSY, d(inkVal('焰'))) === true && sat(MASSY, d(inkVal('焰', Object.assign({}, TERRAINS.earth, { mass: 0.30 })))) === false &&
    sat(AGED, d(inkVal('焰'))) === false && sat(AGED, d(inkVal('焰', Object.assign({}, TERRAINS.earth, { age: 0.80 })))) === true);
  check('谱也是公式：h8 ≥ 0.2 —— 法阵真、环假；h3 ≥ 0.3 —— 三瓣真、椭圆假',
    sat(L.atom('h8', '>=', 0.2), d(inkVal('法阵'))) && !sat(L.atom('h8', '>=', 0.2), d(inkVal('环'))) &&
    sat(L.atom('h3', '>=', 0.3), d(inkVal('三瓣'))) && !sat(L.atom('h3', '>=', 0.3), d(inkVal('椭圆'))));
  const genOrMan = v => P.let('v', v, P.if(Q.holds('v', PROTOS.Cradle), P.call('generate', P.v('v')), P.call('manifest', P.v('v'))));
  check('if holds(v, Cradle) then generate(v) else manifest(v)：法阵 → 事件 Generate',
    ev(genOrMan(V.法阵)).shape === 'event' && ev(genOrMan(V.法阵)).kind === 'Generate');
  check('同一程序换成环 → manifest（场，不写世界）', ev(genOrMan(V.环)).shape === 'field');
  const hotOrMan = v => P.let('v', v, P.if(Q.holds('v', HOT), P.call('temper', P.v('v'), P.lit(0.6)), P.call('manifest', P.v('v'))));
  check('v1.18 if holds(v, heat ≥ 0.8) then temper(v, 0.6) else manifest(v) 读墨迹推出的热：焰（.897）→ Temper；法阵（.166）→ manifest；世界设余烬（热 .80）也一样',
    ev(hotOrMan(iv('焰'))).shape === 'event' && ev(hotOrMan(iv('焰'))).kind === 'Temper' &&
    ev(hotOrMan(iv('法阵'))).shape === 'field' &&
    ev(hotOrMan(iv('焰', TERRAINS.ember))).kind === 'Temper' &&
    ev(hotOrMan(iv('法阵', TERRAINS.ember))).shape === 'field');
  const W = new World('ember');
  const r = run(ev(hotOrMan(iv('焰', TERRAINS.ember))), W);
  check('这条 if 在世界里（余烬）→ element = 余烬 × 0.6：heat 0.48（不是名字）', r[0].ok && Math.abs(W.element.heat - 0.48) < 1e-12);
  const anyOf = v => P.let('v', v, P.if(Q.or(Q.holds('v', PROTOS.Cradle), Q.holds('v', HOT)), P.lit(1), P.lit(0)));
  check('v1.18 ∨：holds(v, Cradle) ∨ holds(v, heat ≥ 0.8) —— 土世界：法阵 1（Cradle）、焰 1（热 .897）、环 0；余烬世界：焰 1、法阵 1',
    ev(anyOf(P.lit(inkVal('法阵')))) === 1 && ev(anyOf(P.lit(inkVal('焰')))) === 1 &&
    ev(anyOf(P.lit(inkVal('环')))) === 0 &&
    ev(anyOf(P.lit(inkVal('焰', TERRAINS.ember)))) === 1 && ev(anyOf(P.lit(inkVal('法阵', TERRAINS.ember)))) === 1);
  const notCradle = v => P.let('v', v, P.if(Q.not(Q.holds('v', PROTOS.Cradle)), P.call('manifest', P.v('v')), P.call('generate', P.v('v'))));
  check('¬：if ¬holds(v, Cradle) then manifest else generate —— 环走 manifest、法阵走 generate',
    ev(notCradle(V.环)).shape === 'field' && ev(notCradle(V.法阵)).kind === 'Generate');
}

console.log('== I. 逻辑拓扑：图式项本身是公式（划 ¬ / 交 ∧ / 触 ∨）==');
{
  const d = v => v.dials;
  const NOT_SEAL = ST.not(ST.sealed);                       // 划：一条穿圈的开放笔
  const AND = ST.and(ST.sealed, ST.rep(3, ST.sealed));      // 交：Seal(Loop) ∧ Rep(3, Seal(Loop))
  const OR = ST.or(ST.sealed, ST.rep(3, ST.sealed));        // 触：Seal(Loop) ∨ Rep(3, Seal(Loop))
  // —— 原子 = 图样本：v ⊒ prof(P)，五个拓扑读数逐项 ≥ ——
  check('原子 = 图样本：Seal(Loop) 真 ⇔ rings≥1/3 ∧ seal≥1/3（法阵 / 环真、盘假）',
    satTerm(ST.sealed, d(E('法阵'))) === true && satTerm(ST.sealed, d(E('环'))) === true &&
    satTerm(ST.sealed, d(E('盘'))) === false);
  check('原子与 L 公式是同一件事：36 条夹具上 satTerm(Seal(Loop)) == sat(rings≥1/3 ∧ seal≥1/3)',
    cases.every(c => {
      const v = inkVal(c[0]), dd = d(v);
      return satTerm(ST.sealed, dd) === sat(L.and(L.atom('rings', '>=', 1 / 3), L.atom('seal', '>=', 1 / 3)), dd);
    }));
  check('原子读整张谱之外的结构：Rep(3, Seal(Loop)) 真 ⇔ 圈、封、折数 ≥ 3（三瓣真、环假）',
    satTerm(ST.rep(3, ST.sealed), d(E('三瓣'))) === true && satTerm(ST.rep(3, ST.sealed), d(E('环'))) === false &&
    satTerm(ST.tensor(ST.loop, ST.loop), d(E('双子'))) === true && satTerm(ST.tensor(ST.loop, ST.loop), d(E('环'))) === false);
  // —— 划 ¬ ——
  check('划 ¬：Not(Seal(Loop)) 对 环 假（有封）、对 羽流 真（无圈无封）、对 法阵 假',
    sat(NOT_SEAL, d(E('环'))) === false && sat(NOT_SEAL, d(E('羽流'))) === true && sat(NOT_SEAL, d(E('法阵'))) === false);
  check('划的读数：prof(Not(Seal(Loop))) = C1 P1 N1 A0 S1（多一条开放笔，其余不变）',
    profStr(ev(ST.not(ST.sealed)).prof) === 'C1 P1 N1 A0 S1');
  // —— 交 ∧ / 触 ∨ ——
  check('交 ∧：And(Seal(Loop), Rep(3, Seal(Loop))) 对 三瓣 / 法阵 真，对 环 假（缺第二项）',
    sat(AND, d(E('三瓣'))) === true && sat(AND, d(E('法阵'))) === true && sat(AND, d(E('环'))) === false);
  check('触 ∨：Or(Seal(Loop), Rep(3, Seal(Loop))) 对 环 / 三瓣 真，对 羽流 假（两项都假）',
    sat(OR, d(E('环'))) === true && sat(OR, d(E('三瓣'))) === true && sat(OR, d(E('羽流'))) === false);
  check('交 / 触的读数与 ⊗ 同：And(Seal(Loop), Rep(3, Seal(Loop))) = C2 P0 N1 A3 S2；Or(Seal(Loop), Loop) = C2 P0 N1 A0 S1',
    profStr(ev(AND).prof) === 'C2 P0 N1 A3 S2' && profStr(ev(ST.or(ST.sealed, ST.loop)).prof) === 'C2 P0 N1 A0 S1');
  // —— 协议：guardProto 接受图式项 ——
  check('协议 = 图式项：guardProto(Seal(Loop), 环) 通过；guardProto(Seal(Loop), 羽流) → not satisfied: Seal(Loop)',
    refuseOf(() => guardProto(ST.sealed, E('环'))) === null &&
    refuseOf(() => guardProto(ST.sealed, E('羽流'))) === 'not satisfied: Seal(Loop)');
  check('交的拒收码 = 第一个不成立的图：guardProto(And(…), 环) → not satisfied: Rep(3, Seal(Loop))',
    refuseOf(() => guardProto(AND, E('环'))) === 'not satisfied: Rep(3, Seal(Loop))' &&
    refuseOf(() => guardProto(OR, E('环'))) === null);
  // —— 程序层：if holds(v, 图式项) ——
  const notSealOrWard = v => P.let('v', P.lit(v), P.if(Q.holds('v', NOT_SEAL), P.call('manifest', P.v('v')), P.call('ward', P.v('v'))));
  check('if holds(v, Not(Seal(Loop))) then manifest(v) else ward(v)：羽流 → 场；环 → 事件 Ward',
    ev(notSealOrWard(E('羽流'))).shape === 'field' && ev(notSealOrWard(E('环'))).kind === 'Ward');
  const andOrWard = v => P.let('v', P.lit(v), P.if(Q.holds('v', AND), P.call('ward', P.v('v')), P.call('manifest', P.v('v'))));
  check('if holds(v, And(Seal(Loop), Rep(3, Seal(Loop)))) then ward(v) else manifest(v)：三瓣 → Ward；环 → 场',
    ev(andOrWard(E('三瓣'))).kind === 'Ward' && ev(andOrWard(E('环'))).shape === 'field');
  // —— 可画性：逻辑构造子也要求它的内层有圈 ——
  check('not(port) 不可画：not needs a loop；and(sealed, port) 不可画：and needs two loops',
    refuseOf(() => ev(ST.not(ST.port))) === 'unrealizable: not needs a loop' &&
    refuseOf(() => ev(ST.and(ST.sealed, ST.port))) === 'unrealizable: and needs two loops' &&
    refuseOf(() => ev(ST.or(ST.port, ST.sealed))) === 'unrealizable: or needs two loops');
  // —— 墨迹 → 项：三个逻辑夹具解析出的就是 not / and / or ——
  check('墨迹夹具：划 → Not(Seal(Loop))、交 → And(Seal(Loop), Seal(Loop))、触 → Or(Seal(Loop), Loop)',
    inkVal('划').term.op === 'not' && inkVal('交').term.op === 'and' && inkVal('触').term.op === 'or' &&
    ST.pretty(inkVal('划').term) === 'Not(Seal(Loop))' &&
    ST.pretty(inkVal('交').term) === 'And(Seal(Loop), Seal(Loop))' &&
    ST.pretty(inkVal('触').term) === 'Or(Seal(Loop), Loop)');
  // —— 接（v1.9）：Join(A, B) = 两条开放笔端点相接（一笔两段）——
  const J = ST.join(ST.port, ST.port);
  check('接：prof(Join(Port, Port)) = C0 P2 N0 A0 S0（与 ⊗ 同：接是关系不是数量）',
    profStr(ev(J).prof) === 'C0 P2 N0 A0 S0' && profStr(ev(ST.tensor(ST.port, ST.port)).prof) === profStr(ev(J).prof));
  check('接的可画性：join 两边都要有端口 —— join(◎, —) / join(—, ◎) → join needs two ports',
    refuseOf(() => ev(ST.join(ST.sealed, ST.port))) === 'unrealizable: join needs two ports' &&
    refuseOf(() => ev(ST.join(ST.port, ST.sealed))) === 'unrealizable: join needs two ports');
  check('接当公式：Join(A, B) 与 and 同义（A ∧ B）—— Join(Port, Port) 对 羽流 / 盘 真、对 环 假；36 条夹具上 == sat(flow ≥ 1/8)；拒收码 = 第一个不成立的图（not satisfied: Port）',
    sat(J, d(E('羽流'))) === true && sat(J, d(E('盘'))) === true && sat(J, d(E('环'))) === false &&
    cases.every(c => sat(J, d(inkVal(c[0]))) === sat(L.atom('flow', '>=', 1 / 8), d(inkVal(c[0])))) &&
    guardTerm(J, d(E('环')), 'x') === 'not satisfied: Port');
  check('墨迹夹具：一圈切成两段半圆（端点相接）→ Join(Port, Port)；羽流 5 笔根部相近但不同向 → 仍是 Port×5',
    inkVal('连接').term.op === 'join' && ST.pretty(inkVal('连接').term) === 'Join(Port, Port)' &&
    ST.pretty(inkVal('羽流').term) === 'Rep(4, Port×5)');
  // —— rep 的真 n 重积（v1.9）：把环切成 m 段弧（fold(m)）→ 读数折叠成 A=m、C 仍 1 ——
  check('真 n 重积 = 把环切成 m 段弧（fold(3..8)）：A=m、C 仍 1、S 仍 1 —— rep 是折叠后的读数，不是 m 份拷贝',
    [3, 4, 5, 6, 7, 8].every(m => {
      const t = inkVal('重积 fold(' + m + ')').term;
      const p = ST.prof(t);
      return p.A === m && p.C === 1 && p.S === 1 && ST.pretty(t) === 'Rep(' + m + ', Seal(Loop))';
    }) && profStr(ST.prof(ST.rep(3, ST.sealed))) === 'C1 P0 N1 A3 S1' &&
    profStr(ST.prof(ST.tensor(ST.sealed, ST.tensor(ST.sealed, ST.sealed)))) === 'C3 P0 N1 A0 S3');
}

console.log('== J. 程序层补全：if 已有 / for（有界）/ seq / 算术 / count（次数读自法阵）==');
{
  const withV = (v, body) => ev(P.let('v', P.lit(v), body));
  const cnt = (v, dial) => withV(v, P.count('v', dial));
  // —— count：读数 → 整数（瓣 / 圈 / 臂 / 层 / 封）——
  check('count(v, dial) 还原整数：三瓣 fold=3；法阵 rings=3 flow=8 depth=3 fold=8 seal=3；羽流 flow=5；环 fold=0',
    cnt(E('三瓣'), 'fold') === 3 && cnt(E('法阵'), 'rings') === 3 && cnt(E('法阵'), 'flow') === 8 &&
    cnt(E('法阵'), 'depth') === 3 && cnt(E('法阵'), 'fold') === 8 && cnt(E('法阵'), 'seal') === 3 &&
    cnt(E('羽流'), 'flow') === 5 && cnt(E('环'), 'fold') === 0);
  check('count 的拒收：不存在的读数 → no such count: nope；不是图 → not a diagram',
    refuseOf(() => withV(E('环'), P.count('v', 'nope'))) === 'no such count: nope' &&
    refuseOf(() => withV(P.lit(3), P.count('v', 'fold'))) === 'not a diagram');
  // —— 算术 ——
  check('算术：1 + 2*3 = 7；8 / 2 = 4；8 / 0 → division by zero；1 + "x" → not a number',
    ev(P.bin('+', P.lit(1), P.bin('*', P.lit(2), P.lit(3)))) === 7 &&
    ev(P.bin('/', P.lit(8), P.lit(2))) === 4 &&
    refuseOf(() => ev(P.bin('/', P.lit(8), P.lit(0)))) === 'division by zero' &&
    refuseOf(() => ev(P.bin('+', P.lit(1), P.lit('x')))) === 'not a number');
  // —— for：字面量界 ——
  const threeAlters = P.let('v', P.lit(E('环')), P.for('i', P.lit(1), P.lit(3), P.call('alter', P.v('v'), P.lit(0.2))));
  check('for i in 1..3 do alter(v, 0.2) → 事件批 3 条（都是 Alter）',
    ev(threeAlters).shape === 'batch' && ev(threeAlters).items.length === 3 &&
    ev(threeAlters).items.every(e => e.shape === 'event' && e.kind === 'Alter'));
  {
    const W = new World(); run(ev(P.call('generate', V.法阵)), W);
    const rs = run(ev(threeAlters), W);
    check('run(批) 按序交世界：generate + 3×alter(0.2) → 3 条都 ok，age = 4.8（= 8·0.2·3）',
      rs.length === 3 && rs.every(r => r.ok) && Math.abs(W.plant.age - 4.8) < 1e-9);
  }
  // —— for 的界读自法阵：三瓣 3 次、环 0 次 ——
  const petals = v => P.let('v', P.lit(v), P.for('i', P.lit(1), P.count('v', 'fold'), P.call('alter', P.v('v'), P.lit(0.2))));
  check('for i in 1..count(v, fold) do alter(v, 0.2)：三瓣 → 3 条 Alter；环（fold=0）→ 0 次（null，run → []）',
    ev(petals(E('三瓣'))).shape === 'batch' && ev(petals(E('三瓣'))).items.length === 3 &&
    ev(petals(E('环'))) === null && run(ev(petals(E('环'))), new World()).length === 0);
  check('圈数也是界：for i in 1..count(v, rings) do ward(v) 法阵 → 3 条 Ward',
    (() => { const b = ev(P.let('v', P.lit(E('法阵')), P.for('i', P.lit(1), P.count('v', 'rings'), P.call('ward', P.v('v')))));
      return b.shape === 'batch' && b.items.length === 3; })());
  // —— 计数器可用：alter(v, 0.1*i) → 0.8 + 1.6 + 2.4 = 4.8 ——
  {
    const W = new World(); run(ev(P.call('generate', V.法阵)), W);
    run(ev(P.let('v', P.lit(E('环')), P.for('i', P.lit(1), P.lit(3), P.call('alter', P.v('v'), P.bin('*', P.lit(0.1), P.v('i')))))), W);
    check('循环变量可用：alter(v, 0.1*i) i=1..3 → age = 0.8+1.6+2.4 = 4.8', Math.abs(W.plant.age - 4.8) < 1e-9);
  }
  // —— 嵌套 / 零次 / 非整数界 / 燃料 ——
  {
    const nested = ev(P.for('i', P.lit(1), P.lit(2), P.for('j', P.lit(1), P.lit(2), P.call('ward', V.环))));
    check('嵌套 for 摊平：2×2 → 4 条 Ward', nested.shape === 'batch' && nested.items.length === 4);
    check('for 的界：5..1 → 0 次（null）；1.5..3 → 2..3 两次；1..100 → too many iterations（燃料 64）',
      ev(P.for('i', P.lit(5), P.lit(1), P.lit(0))) === null &&
      (() => { const b = ev(P.for('i', P.lit(1.5), P.lit(3), P.call('ward', V.环))); return b.shape === 'batch' && b.items.length === 2; })() &&
      refuseOf(() => ev(P.for('i', P.lit(1), P.lit(100), P.lit(0)))) === 'too many iterations');
  }
  // —— seq：先 a 后 b ——
  {
    const W = new World();
    const sq = ev(P.seq(P.call('generate', V.法阵), P.call('ward', V.环)));
    const rs = run(sq, W);
    check('seq(generate, ward) → 批 2 条，run 按序：plant 在、plot.warded 真',
      sq.shape === 'batch' && sq.items.length === 2 && rs.every(r => r.ok) && !!W.plant && W.plot.warded === true);
    check('seq 无事件时返回 b 的值：seq(1, 2) = 2；seq(manifest(法阵), 5) = 5',
      ev(P.seq(P.lit(1), P.lit(2))) === 2 && ev(P.seq(P.call('manifest', V.法阵), P.lit(5))) === 5);
  }
  // —— if（已有）选 for / manifest：三瓣 → 3 次 alter；羽流 → 场 ——
  {
    const W = new World(); run(ev(P.call('generate', V.法阵)), W);
    const prog = v => P.let('v', P.lit(v), P.if(Q.holds('v', ST.sealed),
      P.for('i', P.lit(1), P.count('v', 'fold'), P.call('alter', P.v('v'), P.lit(0.2))),
      P.call('manifest', P.v('v'))));
    const rs = run(ev(prog(E('三瓣'))), W);
    check('if holds(v, Seal(Loop)) then for i in 1..count(v,fold) do alter(v,0.2) else manifest(v)：三瓣 → 3 条 Alter（age 4.8）；羽流 → 场',
      rs.length === 3 && rs.every(r => r.ok) && Math.abs(W.plant.age - 4.8) < 1e-9 &&
      ev(prog(E('羽流'))).shape === 'field');
  }
}

console.log('== K. 命名层：B⁵ 软权重（§14，仅展示）==');
{
  const fire = { heat: 0.9, bond: 0.3, crystal: 0.05, plasma: 0.55, fluid: 0.35 };
  const ice = { heat: 0.1, bond: 0.7, crystal: 0.85, plasma: 0.0, fluid: 0.15 };
  const water = { heat: 0.35, bond: 0.25, crystal: 0.0, plasma: 0.0, fluid: 1.0 };
  const bolt = { heat: 0.5, bond: 0.2, crystal: 0.0, plasma: 1.0, fluid: 0.0 };
  const arcane = { heat: 0.5, bond: 0.5, crystal: 1.0, plasma: 0.0, fluid: 0.0 };
  const steam = { heat: 0.7, bond: 0.5, crystal: 0.3, plasma: 0.4, fluid: 0.3 };
  const wf = nameWeights(fire);
  check('六通道软权重：六个通道都在，Σ = 1',
    Object.keys(wf).length === 6 && Math.abs(Object.values(wf).reduce((a, b) => a + b, 0) - 1) < 1e-12);
  check('主通道（argmax，仅展示）：火 / 冰 / 水 / 雷 / 奥术 / 蒸汽各归其位',
    nameOf(fire) === 'fire' && nameOf(ice) === 'ice' && nameOf(water) === 'water' &&
    nameOf(bolt) === 'lightning' && nameOf(arcane) === 'arcane' && nameOf(steam) === 'steam');
  const b = toB5(fire, 0);
  check('B⁵ 投影：α = η = heat、β = plasma、γ = crystal、ε = 环境偏移',
    b.length === 5 && b[0] === 0.9 && b[1] === 0.55 && b[2] === 0.05 && b[3] === 0.9 && b[4] === 0);
  check('地形偏移 ε：土 −0.25 / 水 −0.15 / 余烬 +0.30',
    Math.abs(terrainEps('earth') + 0.25) < 1e-12 && Math.abs(terrainEps('water') + 0.15) < 1e-12 &&
    Math.abs(terrainEps('ember') - 0.30) < 1e-12);
  const w0 = nameWeights({ heat: 0.50, bond: 0.5, crystal: 0.3, plasma: 0.2, fluid: 0.5 });
  const w1 = nameWeights({ heat: 0.51, bond: 0.5, crystal: 0.3, plasma: 0.2, fluid: 0.5 });
  check('软权重连续：heat 0.50 → 0.51 各通道变化 < 0.02（没有阈值跳变）',
    Object.keys(w0).every(k => Math.abs(w1[k] - w0[k]) < 0.02));
  check('同一状态：余烬上 fire 权重 > 土上 fire 权重（ε 只平移，不改通道几何）',
    nameWeights(fire, terrainEps('ember')).fire > nameWeights(fire, terrainEps('earth')).fire + 0.05);
  const W = new World();
  run(ev(P.call('temper', iv('法阵'), P.lit(0.6))), W);
  check('世界元素（temper 后）= 9 数（相态 5 + 量 / 粒 / 纯 / 时），没有名字字段；名字由 nameOf 现算（展示）',
    !!W.element && W.element.name === undefined && typeof nameOf(W.element, terrainEps('earth')) === 'string' &&
    nameOf(W.element, terrainEps('earth')) === nameOf(W.element, terrainEps('earth')));
}

console.log('== L. 多个库 / 命名空间：lib.field · lib.plant · lib.ward · lib.element ==');
{
  check('库分组：LIB.plant 有 generate/alter/move/destroy；LIB.ward.ward；LIB.element.temper；LIB.field.manifest',
    ['generate', 'alter', 'move', 'destroy'].every(k => typeof LIB.plant[k] === 'function') &&
    typeof LIB.ward.ward === 'function' && typeof LIB.element.temper === 'function' &&
    typeof LIB.field.manifest === 'function');
  check('扁平别名保留：LIB.generate === LIB.plant.generate、LIB.ward === LIB.ward.ward、LIB.temper === LIB.element.temper、LIB.manifest === LIB.field.manifest',
    LIB.generate === LIB.plant.generate && LIB.ward === LIB.ward.ward && LIB.temper === LIB.element.temper &&
    LIB.manifest === LIB.field.manifest);
  check('点号调用：LIB.plant.generate(法阵) → Generate；LIB.ward.ward(环) → Ward；LIB.element.temper(焰, 0.6) → Temper',
    LIB.plant.generate(E('法阵')).kind === 'Generate' && LIB.ward.ward(E('环')).kind === 'Ward' &&
    LIB.element.temper(inkVal('焰'), 0.6).kind === 'Temper');
  check('程序层点号名：call("lib.plant.generate", 法阵) → Generate；call("plant.alter", 环, 0.6) → Alter',
    ev(P.call('lib.plant.generate', V.法阵)).kind === 'Generate' &&
    ev(P.call('plant.alter', V.环, P.lit(0.6))).kind === 'Alter');
  check('lib.field.manifest(法阵) → 场（不写世界）；call("lib.field.manifest", 法阵) → field',
    LIB.field.manifest(E('法阵')).shape === 'field' && ev(P.call('lib.field.manifest', V.法阵)).shape === 'field');
  check('库名与法术不符 / 未知库 / 未知法术 → no such spell: <原名>',
    refuseOf(() => cast('plant.ward', E('环'))) === 'no such spell: plant.ward' &&
    refuseOf(() => ev(P.call('lib.ward.generate', V.法阵))) === 'no such spell: lib.ward.generate' &&
    refuseOf(() => ev(P.call('lib.plant.nope', V.法阵))) === 'no such spell: lib.plant.nope' &&
    refuseOf(() => ev(P.call('nope', V.环))) === 'no such spell: nope');
  check('点号名也走协议守卫：cast("lib.plant.alter", loop, 0.6) → kind Alter（不是 no such spell）',
    refuseOf(() => cast('lib.plant.alter', ev(ST.loop), 0.6)) === 'kind Alter');
  const W = new World();
  run(ev(P.call('lib.plant.generate', V.法阵)), W);
  const rs = run(ev(P.call('lib.plant.alter', V.环, P.lit(0.6))), W);
  check('点号名在世界里：generate → alter 0.6 荷 → ok，age = 4.8',
    rs[0].ok && Math.abs(W.plant.age - 4.8) < 1e-9);
}

console.log('');
if (bad) {
  console.log('[FAIL] ' + bad + ' 条不符：' + fails.join(' | '));
  process.exitCode = 1;
} else {
  console.log('[SIGIL_CORE] ALL GREEN — ' + ok + ' 条');
}
