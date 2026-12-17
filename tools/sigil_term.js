// SIGIL_CORE.md v1.1：图式项（可画层 S）—— parser 与核心共用的唯一语法
//
// 语法（与 SIGIL_LANG §2.1 的可画子集逐条对应；每个构造子都是墨迹上的一件事）：
//   S ::= ○            loop    一条不围锚点的闭合笔
//       | ◎            sealed  一条围住锚点的闭合笔（封）
//       | —            port    一条开放笔
//       | S ⊗ S        tensor  同一层的并置（兄弟：谁也不包含谁；可以相交）
//       | nest(r, S)   nest    r ∈ {○, ◎}：在 S 外面加一圈（r 自己是不是封）
//       | rep(m, S)    rep     角向占优阶读数标注（m 由角向谱量出；不是复制）
//       | not(A)       not     划：一条开放笔穿过 A 的圈（两端在外、笔身入圈）→ 否定
//       | and(A, B)    and     交：两个圈的区域交叠（互不包含、彼此 10%–90% 在对方内）→ 合取
//       | or(A, B)     or      触：两个圈的边界相接（互入 < 10%、最近距离 < 0.06·rMean）→ 析取
//       | join(A, B)   join    接：两条开放笔的端点相接（一笔画成两段；端点距 < 0.05·rMean、
//                              接点度 = 2（只有这两条笔的端点）、向外切线反向 dot < −0.5）→ 通路
//
// 逻辑构造子是 v1.6 加进图式层的：图式项本身可当公式读（sigil_core.js 的 satTerm）——
//   原子 = 任意图 P（样本）：v ⊒ prof(P)（五个拓扑读数逐项 ≥）；not/and/or 按 ∧ ∨ ¬ 组合。
// 没有 dot（零长笔不是闭合笔）、没有 seal(e) 包装（封是某一圈的性质）、
// 没有 seal₁（v1.0 的字符串 hack）、没有变量（墨迹是闭项）。
//
// 几何律（可画性）：封对包含向上封闭 —— 内圈围住锚点 ⇒ 包含它的外圈也围住锚点。
//   所以 nest(○, S) 要求 S 里没有封；nest(◎, S) 任意；⊗ 两边都可以有封（两圈相交即可）。
//   由此 S ≤ C，但 S 可以 > N（2 圈 + 1 笔三瓣：S=3、N=2）。
//
// 读数代数（prof）：C/P 可加、N 取 max、A 取 max（rep）、S 累加、nest 加一圈（C+1, N+1, S+[r 封]）；
//   关系构造子（交 / 触 / 接）与 ⊗ 同组：C/P/S 相加，N/A 取 max（关系不是数量）。
'use strict';

const loop = { op: 'loop', sealed: false };
const sealed = { op: 'loop', sealed: true };
const port = { op: 'port' };
const tensor = (a, b) => ({ op: 'tensor', a, b });
const nest = (ring, inner) => ({ op: 'nest', ring, inner });
const rep = (n, a) => ({ op: 'rep', n, a });
// v1.6 逻辑构造子（可画；拓扑 = 划 / 交 / 触）
const not = a => ({ op: 'not', a });
const and = (a, b) => ({ op: 'and', a, b });
const or = (a, b) => ({ op: 'or', a, b });
// v1.9 连接构造子（可画；拓扑 = 接）：两条开放笔端点相接 → 一笔两段（关系，不是数量）
const join = (a, b) => ({ op: 'join', a, b });
// 外圈：loop → 自己；nest → 它的 ring；rep → 里面那层的外圈；别的（port / tensor / 逻辑）→ null
function outerRing(t) {
  if (!t) return null;
  if (t.op === 'loop') return t;
  if (t.op === 'nest') return t.ring;
  if (t.op === 'rep') return outerRing(t.a);
  return null;
}
// 端口：port → 自己；rep → 里面那层的端口；别的（loop / nest / tensor / 逻辑）→ null
function outerPort(t) {
  if (!t) return null;
  if (t.op === 'port') return t;
  if (t.op === 'rep') return outerPort(t.a);
  return null;
}
function ports(n) { let t = port; for (let i = 1; i < n; i++) t = tensor(t, port); return t; }
function nestN(n, inner) { let t = inner; for (let i = 0; i < n; i++) t = nest(loop, t); return t; }

function isRing(t) { return t && t.op === 'loop'; }
function isSigil(t) {
  if (!t) return false;
  switch (t.op) {
    case 'loop': case 'port': case 'tensor': case 'nest': case 'rep': return true;
    case 'not': return isSigil(t.a);
    case 'and': case 'or': case 'join': return isSigil(t.a) && isSigil(t.b);
    default: return false;
  }
}
function isSealedRing(r) { return isRing(r) && r.sealed; }

// ---------------------------------------------------------------- 读数（结构递归）
function prof(t) {
  switch (t.op) {
    case 'loop': return { C: 1, P: 0, N: 1, A: 0, S: t.sealed ? 1 : 0 };
    case 'port': return { C: 0, P: 1, N: 0, A: 0, S: 0 };
    case 'tensor': {
      const a = prof(t.a), b = prof(t.b);
      return { C: a.C + b.C, P: a.P + b.P, N: Math.max(a.N, b.N), A: Math.max(a.A, b.A), S: a.S + b.S };
    }
    case 'nest': {
      if (!isRing(t.ring)) throw new Error('nest: ring must be loop');
      const c = prof(t.inner);
      return { C: c.C + 1, P: c.P, N: c.N + 1, A: c.A, S: c.S + (t.ring.sealed ? 1 : 0) };
    }
    case 'rep': {
      const c = prof(t.a);
      return { C: c.C, P: c.P, N: c.N, A: t.n >= 3 ? Math.max(c.A, t.n) : c.A, S: c.S };
    }
    // v1.6 逻辑：划 = 多一条开放笔（P+1）；交 / 触 = 两圈并置的读数（与 ⊗ 同：C/P/S 相加，N/A 取 max）
    case 'not': {
      const c = prof(t.a);
      return { C: c.C, P: c.P + 1, N: c.N, A: c.A, S: c.S };
    }
    case 'and': case 'or': case 'join': {
      // 关系构造子（交 / 触 / 接）：与 ⊗ 同一组读数（C/P/S 相加，N/A 取 max）
      const a = prof(t.a), b = prof(t.b);
      return { C: a.C + b.C, P: a.P + b.P, N: Math.max(a.N, b.N), A: Math.max(a.A, b.A), S: a.S + b.S };
    }
    default: throw new Error('not a sigil term: ' + t.op);
  }
}

// 可画性：返回 null 或一句原因。唯一的几何律：封对包含向上封闭。
function unrealizable(t) {
  switch (t.op) {
    case 'loop': case 'port': return null;
    case 'tensor': return unrealizable(t.a) || unrealizable(t.b);
    case 'rep': return unrealizable(t.a);
    case 'not': {
      if (!outerRing(t.a)) return 'not needs a loop';
      return unrealizable(t.a);
    }
    case 'and': case 'or': {
      if (!outerRing(t.a) || !outerRing(t.b)) return t.op + ' needs two loops';
      return unrealizable(t.a) || unrealizable(t.b);
    }
    case 'join': {
      if (!outerPort(t.a) || !outerPort(t.b)) return 'join needs two ports';
      return unrealizable(t.a) || unrealizable(t.b);
    }
    case 'nest': {
      if (!isRing(t.ring)) return 'nest ring must be a loop';
      const w = unrealizable(t.inner);
      if (w) return w;
      if (!t.ring.sealed && prof(t.inner).S > 0) return 'seal inside an unsealed ring';
      return null;
    }
    default: return 'not a sigil term: ' + t.op;
  }
}
function wellFormed(t) { return unrealizable(t) === null; }

// ---------------------------------------------------------------- pretty（v0.3 树字符串）
// 与 v0.3 parser 的 renderLoop 逐字一致：纯链压缩成 Nest(k, Loop) / Seal(Nest(k, Loop))；
// 混合封逐层写 Nest(Seal(Loop), ...) / Nest(Loop, ...)；端口连写压缩成 Port×n。
function flattenTensor(t) {
  const out = [];
  (function walk(x) {
    if (x.op === 'tensor') { walk(x.a); walk(x.b); } else out.push(x);
  })(t);
  return out;
}
function pretty(t) {
  if (t.op === 'rep') return 'Rep(' + t.n + ', ' + pretty(t.a) + ')';
  if (t.op === 'not') return 'Not(' + pretty(t.a) + ')';
  if (t.op === 'and') return 'And(' + pretty(t.a) + ', ' + pretty(t.b) + ')';
  if (t.op === 'or') return 'Or(' + pretty(t.a) + ', ' + pretty(t.b) + ')';
  if (t.op === 'join') return 'Join(' + pretty(t.a) + ', ' + pretty(t.b) + ')';
  if (t.op === 'tensor') {
    const items = flattenTensor(t);
    const parts = [];
    let i = 0;
    while (i < items.length) {
      if (items[i].op === 'port') {
        let j = i;
        while (j < items.length && items[j].op === 'port') j++;
        parts.push('Port' + (j - i > 1 ? '×' + (j - i) : ''));
        i = j;
      } else {
        parts.push(pretty(items[i]));
        i++;
      }
    }
    return parts.join(' ⊗ ');
  }
  if (t.op === 'port') return 'Port';
  if (t.op === 'loop') return t.sealed ? 'Seal(Loop)' : 'Loop';
  if (t.op === 'nest') {
    if (!isRing(t.ring)) throw new Error('nest: ring must be loop');
    const self = t.ring.sealed ? 'Seal(Loop)' : 'Loop';
    const inner = t.inner;
    if (inner.op === 'loop' || inner.op === 'nest') {
      const c = pretty(inner);
      if (!t.ring.sealed && c === 'Loop') return 'Nest(2, Loop)';
      if (t.ring.sealed && c === 'Seal(Loop)') return 'Seal(Nest(2, Loop))';
      const m = /^Nest\((\d+), Loop\)$/.exec(c);
      if (!t.ring.sealed && m) return 'Nest(' + (Number(m[1]) + 1) + ', Loop)';
      const ms = /^Seal\(Nest\((\d+), Loop\)\)$/.exec(c);
      if (t.ring.sealed && ms) return 'Seal(Nest(' + (Number(ms[1]) + 1) + ', Loop))';
      return 'Nest(' + self + ', ' + c + ')';
    }
    return 'Nest(' + self + ', ' + pretty(inner) + ')';
  }
  throw new Error('not a sigil term: ' + t.op);
}

// ---------------------------------------------------------------- parsePretty（pretty 的逆）
function parsePretty(str) {
  const s = str.replace(/\s+/g, '');
  let i = 0;
  const eat = ch => { if (s[i] !== ch) throw new Error('sigil: expected ' + ch + ' at ' + i + ' in ' + str); i++; };
  const num = () => {
    let j = i;
    while (/[0-9]/.test(s[j] || '')) j++;
    if (j === i) throw new Error('sigil: expected number at ' + i + ' in ' + str);
    const n = Number(s.slice(i, j));
    i = j;
    return n;
  };
  function parseExpr() {
    let left = parseAtom();
    while (s[i] === '⊗') { i++; left = tensor(left, parseAtom()); }
    return left;
  }
  function parseAtom() {
    if (s.startsWith('Not(', i)) {
      i += 4; const a = parseExpr(); eat(')');
      return not(a);
    }
    if (s.startsWith('And(', i)) {
      i += 4; const a = parseExpr(); eat(','); const b = parseExpr(); eat(')');
      return and(a, b);
    }
    if (s.startsWith('Or(', i)) {
      i += 3; const a = parseExpr(); eat(','); const b = parseExpr(); eat(')');
      return or(a, b);
    }
    if (s.startsWith('Join(', i)) {
      i += 5; const a = parseExpr(); eat(','); const b = parseExpr(); eat(')');
      return join(a, b);
    }
    if (s.startsWith('Rep(', i)) {
      i += 4; const n = num(); eat(',');
      const inner = parseExpr(); eat(')');
      return rep(n, inner);
    }
    if (s.startsWith('Seal(', i)) {
      i += 5; const inner = parseExpr(); eat(')');
      return sealAll(inner, str);
    }
    if (s.startsWith('Nest(', i)) {
      i += 5;
      const save = i;
      let n = -1;
      if (/[0-9]/.test(s[i] || '')) { n = num(); }
      if (n >= 0 && s[i] === ',') {
        i++; const inner = parseExpr(); eat(')');
        // Nest(k, X) = k 圈（含 X 自己，当 X 是 Loop 时）；与 v0.3 的 Nest(k, Loop) 一致
        return nestN(n - 1, inner);
      }
      i = save;
      const outer = parseExpr(); eat(',');
      const inner = parseExpr(); eat(')');
      if (!isRing(outer)) throw new Error('sigil: Nest outer must be Loop/Seal(Loop) in ' + str);
      return nest(outer, inner);
    }
    if (s.startsWith('Loop', i)) { i += 4; return loop; }
    if (s.startsWith('Port', i)) {
      i += 4;
      if (s[i] === '×') { i++; return ports(num()); }
      return port;
    }
    throw new Error('sigil: unexpected at ' + i + ' in ' + str);
  }
  const t = parseExpr();
  if (i !== s.length) throw new Error('sigil: trailing at ' + i + ' in ' + str);
  return t;
}
// Seal(X) 只用于 Loop 或纯未封链 Nest(k, Loop)：全部圈都封。
function sealAll(t, str) {
  if (t.op === 'loop') return t.sealed ? t : sealed;
  if (t.op === 'nest' && !t.ring.sealed) {
    if (t.inner.op === 'loop') {
      if (t.inner.sealed) return t;
      return nest(sealed, sealed);
    }
    if (t.inner.op === 'nest') {
      const inner = sealAll(t.inner, str);
      if (inner.op === 'nest') return nest(sealed, inner);
    }
  }
  throw new Error('sigil: Seal(...) only applies to Loop or a pure unsealed chain in ' + str);
}

module.exports = {
  loop, sealed, port, tensor, nest, rep, not, and, or, join, ports, nestN,
  isRing, isSigil, isSealedRing, outerRing, outerPort,
  prof, unrealizable, wellFormed, pretty, parsePretty,
};
