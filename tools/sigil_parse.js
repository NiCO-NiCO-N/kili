// SIGIL_LANG.md §7 P1：离线 parser —— 墨迹 → AST → 能力集合 → lowering（不动运行时）
//
// 输入：墨迹（与 index.html 里同一批预设生成器）+ measureInk 的读数；
// 输出：语法树（Loop / Port / Nest / Rep / Fill / Flip）、能力计数 C / P / A、
//       能力集合 caps ⊆ {Manifest, Generate}、lowering 摘要。
// 金标：9 条夹具墨迹 + 16 条变体（与 sigil_probe 同一套）+ 1 条边界（两并排圆 + 两臂）= 26 条逐项对齐；
//       与 index.html 的 sigilCaps / generateCharter 是同一套计数（同一段字符串抠出来）。
// 用法：node tools/sigil_parse.js
const fs = require('fs');
const path = require('path');
const ST = require('./sigil_term.js');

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

const NAMES = ['clamp', 'sm01', 'topSpec', 'cholSolve', 'resampleStroke', 'inkLogic', 'inkTerm', 'sigPretty', 'measureInk',
  'twinPts', 'ringPts', 'starPts', 'spiralPts', 'ellPts', 'discPts', 'plumePts', 'sigilPts', 'emberPts',
  'wGrowth', 'flowerTraits', 'sigilCaps', 'readParams', 'generateCharter'];
const block = NAMES.map(grab).join('\n\n') + '\n\n' + grabConst('WRULES') + '\n' + grabConst('GENERATE_MIN') +
  '\n' + grabConst('TERRAINS');
const QS = { get: k => (k === 'nl' ? '5' : k === 'jit' ? '0' : null) };
const P = { texW: 1.0 };
const F = new Function('QS', 'P', block + '\nreturn {' + NAMES.join(', ') + ', WRULES, GENERATE_MIN};')(QS, P);

// ---------------------------------------------------------------- 语法（SIGIL_LANG §2）
// 闭合判据与 measureInk 第 5 节逐字一致：g < 0.30·rMean && g < 0.5·len
function isClosed(ps, rMean) {
  let len = 0;
  for (let i = 1; i < ps.length; i++) len += Math.hypot(ps[i].x - ps[i - 1].x, ps[i].y - ps[i - 1].y);
  const g = Math.hypot(ps[ps.length - 1].x - ps[0].x, ps[ps.length - 1].y - ps[0].y);
  return g < 0.30 * rMean && g < 0.5 * len;
}
function polyArea(ps) {
  let a = 0;
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) a += ps[j].x * ps[i].y - ps[i].x * ps[j].y;
  return Math.abs(a) * 0.5;
}
function inside(pt, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > pt.y) !== (b.y > pt.y) &&
        pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
function contains(outer, inner) {
  let n = 0;
  for (const p of inner.pts) if (inside(p, outer.pts)) n++;
  return n / inner.pts.length >= 0.8;
}
function distToPoly(pt, poly) {
  let best = 1e9;
  for (const q of poly) {
    const d = Math.hypot(q.x - pt.x, q.y - pt.y);
    if (d < best) best = d;
  }
  return best;
}
// 渲染：单链 → Nest(k, Loop)；分叉 → Nest(Loop, child ⊗ child)
// v9.2（P4）：围住锚点的闭合笔是 Seal —— 封是某一圈的性质（v1.1：`sealed` 环），不是包装。
// v1.1：parser 直接产出 sigil_term.js 的图式项（S），tree 只是它的 pretty-print。
function termOfLoop(n) {
  const ring = n.seal ? ST.sealed : ST.loop;
  if (!n.children.length) return ring;
  return ST.nest(ring, termOfForest(n.children));
}
function termOfForest(list) {
  return list.map(termOfLoop).reduce((a, b) => ST.tensor(a, b));
}

function parseSigil(ink, M) {
  const rMean = M.rMean;
  const loops = [], ports = [], all = [];
  for (const st of ink) {
    const raw = st.pts;
    if (!raw || raw.length < 2) continue;
    const ps = F.resampleStroke(raw, 0.022);
    // 退化笔（重采样后 < 2 点）：measureInk 的 strokeCount 仍数它、loops 不数它 ⇒ 记作一条 Port
    if (ps.length < 2) { ports.push({ pts: raw, degenerate: true }); continue; }
    all.push(ps);
    if (isClosed(ps, rMean)) loops.push({ pts: ps, area: polyArea(ps), children: [], parent: -1, seal: false });
    else ports.push({ pts: ps });
  }
  // 锚点（P4）：墨迹质心 = 施法锚点（与 measureInk 的 pre-multi 质心同一件事：
  // 两并排圆的中点在两圆之间，不在第一簇的质心）。
  let ax = 0, ay = 0, an = 0;
  for (const ps of all) for (const q of ps) { ax += q.x; ay += q.y; an++; }
  if (an) { ax /= an; ay /= an; }
  const anchor = { x: ax, y: ay };
  for (const l of loops) l.seal = inside(anchor, l.pts);
  // 嵌套（Nest）：B 的 ≥ 80% 点落在 A 内 ⇒ 候选父；取面积最小的候选
  for (let i = 0; i < loops.length; i++) {
    let best = -1;
    for (let j = 0; j < loops.length; j++) {
      if (i === j || loops[j].area <= loops[i].area) continue;
      if (!contains(loops[j], loops[i])) continue;
      if (best < 0 || loops[j].area < loops[best].area) best = j;
    }
    loops[i].parent = best;
    if (best >= 0) loops[best].children.push(loops[i]);
  }
  const roots = loops.filter(l => l.parent < 0);
  // 嵌套深度（NestDepth）：包含链最长长度；封（SealCount）：围住锚点的闭合笔数
  const depthOf = l => l.parent < 0 ? 1 : 1 + depthOf(loops[l.parent]);
  let N = 0;
  for (const l of loops) N = Math.max(N, depthOf(l));
  const S = loops.filter(l => l.seal).length;
  // 端口附着（提案）：任一端点离某个 Loop 的采样点 < 0.10·rMean
  let attached = 0;
  if (loops.length) {
    for (const p of ports) {
      if (p.degenerate) continue;
      const e0 = p.pts[0], e1 = p.pts[p.pts.length - 1];
      let ok = false;
      for (const l of loops) {
        if (distToPoly(e0, l.pts) < 0.10 * rMean || distToPoly(e1, l.pts) < 0.10 * rMean) { ok = true; break; }
      }
      if (ok) attached++;
    }
  }

  // ---- 逻辑拓扑（v1.6）：划（not）/ 交（and）/ 触（or）----
  // 判据在 index.html 的 inkLogic 里（运行时 measureInk 与 parser 共用这一份实现）：
  // 划：一条开放笔两端都在圈外、笔身 ≥15% 的点在圈内 → 这个圈被否定（该笔被消耗，P+1）。
  // 交：两个根圈区域交叠（互有 10%–90% 的点在对方内）→ 合取。
  // 触：两个根圈边界相接（互入 <5%、最近边界距 < 0.06·rMean）→ 析取。
  // 返回的 slash / rel 下标与这里的 loops / roots 顺序一致（同一批重采样、同一个闭合判据）。
  const LG = F.inkLogic(ink, rMean);
  const termOfRoot = a => {
    let t = termOfLoop(roots[a]);
    if (LG.slash[LG.roots[a]]) t = ST.not(t);
    return t;
  };
  const rootUsed = new Array(roots.length).fill(false);
  const parts = [];
  for (let a = 0; a < roots.length; a++) {
    if (rootUsed[a]) continue;
    const e = LG.rel.find(r => !rootUsed[r[0]] && !rootUsed[r[1]] && (r[0] === a || r[1] === a));
    rootUsed[a] = true;
    if (e) {
      const b = e[0] === a ? e[1] : e[0];
      rootUsed[b] = true;
      const ta = termOfRoot(a), tb = termOfRoot(b);
      parts.push(e[2] === 'and' ? ST.and(ta, tb) : ST.or(ta, tb));
    } else parts.push(termOfRoot(a));
  }
  const caps = F.sigilCaps(M);
  const C = caps.C, Pp = caps.P, A = caps.A;
  // 图式项（S）：根（含逻辑连接）⊗ 接（Join）⊗ 剩余端口森林，A≥3 时套一层 rep 读数标注
  for (const j of (LG.joins || [])) parts.push(ST.join(ST.port, ST.port));
  let term = parts.length ? parts.reduce((x, y) => ST.tensor(x, y)) : null;
  const leftPorts = LG.leftPorts;
  if (leftPorts) {
    const pt = ST.ports(leftPorts);
    term = term ? ST.tensor(term, pt) : pt;
  }
  if (A >= 3 && term) term = ST.rep(A, term);
  const tree = term ? ST.pretty(term) : '∅';

  // 拒收码（Core 的次序：开放笔 → 回路 → 嵌套 → 折；JS 的 missing 是清单，这里取第一项）
  let miss = '';
  if (!(Pp >= F.GENERATE_MIN.open)) miss = 'more strokes';
  else if (!(C >= F.GENERATE_MIN.loops)) miss = 'closed rings';
  else if (!(N >= F.GENERATE_MIN.nest)) miss = 'rings within rings';
  else if (!(A >= F.GENERATE_MIN.petals)) miss = 'no fold';

  const seal = S >= F.GENERATE_MIN.seal;
  const lower = {
    manifest: 'FieldSpec',
    generate: caps.ok
      ? 'Life(' + A + '瓣, Cap ' + caps.traits.cap.toFixed(2) + ', Size ' + caps.traits.size.toFixed(2) + ')'
      : null,
    seal: seal ? ['Alter', 'Move', 'Destroy'] : [],
  };

  return {
    tree, term, C, P: Pp, N, A, S, attached,
    fillCov: M.fillCov, chir: M.chir,
    params: F.readParams(M),
    gen: caps.ok, seal, miss, traits: caps.traits, caps, lower,
  };
}

// ---------------------------------------------------------------- 墨迹生成器（与 sigil_probe 同一套）
function line(x0, y0, x1, y1, n) {
  n = n || 24;
  const p = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    p.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t });
  }
  return p;
}
function lcg(seed) {
  let v = (seed >>> 0) || 1;
  return () => {
    v = (Math.imul(v, 1664525) + 1013904223) >>> 0;
    return v / 4294967296;
  };
}
function sigil(rings, arms, opts) {
  opts = opts || {};
  const scale = opts.scale || 1;
  const rot = opts.rot || 0;
  let radii = opts.radii;
  if (!radii) {
    radii = [];
    for (let i = 0; i < rings; i++) {
      radii.push(rings === 1 ? 0.78 : 0.78 - (0.78 - 0.30) * i / (rings - 1));
    }
  }
  const rnd = lcg(opts.seed || 7);
  const J = p => {
    const j = opts.jit || 0;
    if (!j) return p;
    return { x: p.x + (rnd() - 0.5) * j * 2, y: p.y + (rnd() - 0.5) * j * 2 };
  };
  const cr = Math.cos(rot), sr = Math.sin(rot);
  const xf = p => {
    const x = p.x * scale, y = p.y * scale;
    return J({ x: x * cr - y * sr, y: x * sr + y * cr });
  };
  const out = [];
  for (let i = 0; i < rings; i++) out.push({ pts: F.ringPts(radii[i]).map(xf) });
  const rIn = radii[rings - 1], rOut = radii[0];
  const rEnd = opts.short ? rIn + (rOut - rIn) * opts.short : rOut;
  for (let k = 0; k < arms; k++) {
    const a = rot + (k / arms) * Math.PI * 2;
    out.push({ pts: line(rIn * Math.cos(a), rIn * Math.sin(a), rEnd * Math.cos(a), rEnd * Math.sin(a)).map(xf) });
  }
  return out;
}
// 边界（SIGIL_LANG §6.2）：两个并排的圆（各 0.42，圆心 ±0.50）+ 各一根臂（向上）
function sideBySide() {
  const sh = (pts, dx) => pts.map(p => ({ x: p.x + dx, y: p.y }));
  return [
    { pts: sh(F.ringPts(0.42), -0.50) },
    { pts: sh(F.ringPts(0.42), 0.50) },
    { pts: line(-0.50, 0.42, -0.50, 0.80) },
    { pts: line(0.50, 0.42, 0.50, 0.80) },
  ];
}
function noFold() {
  const arc = (r, a0, a1) => {
    const p = [];
    for (let i = 0; i <= 32; i++) {
      const a = a0 + (a1 - a0) * i / 32;
      p.push({ x: r * Math.cos(a), y: r * Math.sin(a) });
    }
    return p;
  };
  return [{ pts: F.ringPts(0.78) }, { pts: F.ringPts(0.30) },
    { pts: arc(0.54, 0, Math.PI) }, { pts: arc(0.54, Math.PI, 2 * Math.PI) }];
}

// 逻辑拓扑夹具（v1.6）：划 / 交 / 触
function slashInk() {   // 划：一圈 + 一条穿过它的开放笔（两端在圈外、笔身入圈）→ Not(Seal(Loop))
  return [{ pts: F.ringPts(0.60) }, { pts: line(-0.7, 0.15, 0.7, 0.15) }];
}
function overlapInk() { // 交：两个交叠的圈 → And(Seal(Loop), Seal(Loop))
  const sh = (pts, dx) => pts.map(p => ({ x: p.x + dx, y: p.y }));
  return [{ pts: sh(F.ringPts(0.50), -0.25) }, { pts: sh(F.ringPts(0.50), 0.25) }];
}
function tangentInk() { // 触：一大一小两个相切的圈（质心在大圈里）→ Or(Seal(Loop), Loop)
  const sh = (pts, dx) => pts.map(p => ({ x: p.x + dx, y: p.y }));
  return [{ pts: sh(F.ringPts(0.40), -0.40) }, { pts: sh(F.ringPts(0.30), 0.30) }];
}
function foldInk(m) {   // rep 的真 n 重积（v1.9）：一圈按 m 阶调半径（把环切成 m 段弧）→ A=m、C=1
  return [{ pts: F.starPts(0.68, m) }];
}
function joinInk() {    // 接（v1.9）：一圈切成两段半圆、端点相接（一笔画成两段）→ Join(Port, Port)
  const arc = (r, a0, a1) => {
    const p = [];
    for (let i = 0; i <= 32; i++) {
      const a = a0 + (a1 - a0) * i / 32;
      p.push({ x: r * Math.cos(a), y: r * Math.sin(a) });
    }
    return p;
  };
  return [{ pts: arc(0.60, 0, Math.PI) }, { pts: arc(0.60, Math.PI, 2 * Math.PI) }];
}

// ---------------------------------------------------------------- 金标：9 条夹具墨迹 + 16 条变体
// 夹具 = 测试用的墨迹输入（不是产品预设：index.html 里已经没有任何预设）。
const fixtures = {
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

// [名字, 墨迹, 期望 { C, P, N, A, S, tree, gen, seal, miss }]
const cases = [
  ['环', fixtures['环'], { C: 1, P: 0, N: 1, A: 0, S: 1, tree: 'Seal(Loop)', gen: false, seal: true, miss: 'more strokes' }],
  ['盘', fixtures['盘'], { C: 0, P: 1, N: 0, A: 0, S: 0, tree: 'Port', gen: false, seal: false, miss: 'more strokes' }],
  ['三瓣', fixtures['三瓣'], { C: 1, P: 0, N: 1, A: 3, S: 1, tree: 'Rep(3, Seal(Loop))', gen: false, seal: true, miss: 'more strokes' }],
  ['涡', fixtures['涡'], { C: 0, P: 1, N: 0, A: 0, S: 0, tree: 'Port', gen: false, seal: false, miss: 'more strokes' }],
  ['椭圆', fixtures['椭圆'], { C: 1, P: 0, N: 1, A: 4, S: 1, tree: 'Rep(4, Seal(Loop))', gen: false, seal: true, miss: 'more strokes' }],
  ['法阵', fixtures['法阵'], { C: 3, P: 8, N: 3, A: 8, S: 3, tree: 'Rep(8, Seal(Nest(3, Loop)) ⊗ Port×8)', gen: true, seal: true, miss: '' }],
  ['羽流', fixtures['羽流'], { C: 0, P: 5, N: 0, A: 4, S: 0, tree: 'Rep(4, Port×5)', gen: false, seal: false, miss: 'closed rings' }],
  ['焰', fixtures['焰'], { C: 0, P: 1, N: 0, A: 0, S: 0, tree: 'Port', gen: false, seal: false, miss: 'more strokes' }],
  ['双子', fixtures['双子'], { C: 2, P: 0, N: 1, A: 0, S: 0, tree: 'Loop ⊗ Loop', gen: false, seal: false, miss: 'more strokes' }],

  ['变体 3圈+8臂（基线）', sigil(3, 8), { C: 3, P: 8, N: 3, A: 8, S: 3, tree: 'Rep(8, Seal(Nest(3, Loop)) ⊗ Port×8)', gen: true, seal: true, miss: '' }],
  ['变体 2圈+3臂', sigil(2, 3), { C: 2, P: 3, N: 2, A: 3, S: 2, tree: 'Rep(3, Seal(Nest(2, Loop)) ⊗ Port×3)', gen: true, seal: true, miss: '' }],
  ['变体 2圈+4臂', sigil(2, 4), { C: 2, P: 4, N: 2, A: 4, S: 2, tree: 'Rep(4, Seal(Nest(2, Loop)) ⊗ Port×4)', gen: true, seal: true, miss: '' }],
  ['变体 2圈+5臂', sigil(2, 5), { C: 2, P: 5, N: 2, A: 5, S: 2, tree: 'Rep(5, Seal(Nest(2, Loop)) ⊗ Port×5)', gen: true, seal: true, miss: '' }],
  ['变体 2圈+2臂（最小 2闭+2开）', sigil(2, 2), { C: 2, P: 2, N: 2, A: 4, S: 2, tree: 'Rep(4, Seal(Nest(2, Loop)) ⊗ Port×2)', gen: true, seal: true, miss: '' }],
  ['变体 1圈+8臂（无内里）', sigil(1, 8), { C: 1, P: 8, N: 1, A: 0, S: 1, tree: 'Seal(Loop) ⊗ Port×8', gen: false, seal: true, miss: 'closed rings' }],
  ['变体 3圈+0臂（无流/无折）', sigil(3, 0), { C: 3, P: 0, N: 3, A: 0, S: 3, tree: 'Seal(Nest(3, Loop))', gen: false, seal: true, miss: 'more strokes' }],
  ['变体 2圈+1笔三瓣（形有、无开笔）', sigil(2, 0).concat([{ pts: F.starPts(0.68, 3) }]), { C: 3, P: 0, N: 2, A: 3, S: 3, tree: null, gen: false, seal: true, miss: 'more strokes' }],
  ['变体 3圈+1笔闭三瓣（4笔4回路0开：旧门槛误收）', sigil(3, 0).concat([{ pts: F.starPts(0.68, 3) }]), { C: 4, P: 0, N: 3, A: 3, S: 4, tree: null, gen: false, seal: true, miss: 'more strokes' }],
  ['变体 2圈+2半圆开口弧（2闭+2开、无折）', noFold(), { C: 2, P: 2, N: 2, A: 0, S: 2, tree: 'Seal(Nest(2, Loop)) ⊗ Join(Port, Port)', gen: false, seal: true, miss: 'no fold' }],
  ['变体 法阵 转 0.37 rad', sigil(3, 8, { rot: 0.37 }), { C: 3, P: 8, N: 3, A: 8, S: 3, tree: 'Rep(8, Seal(Nest(3, Loop)) ⊗ Port×8)', gen: true, seal: true, miss: '' }],
  ['变体 法阵 缩 0.70', sigil(3, 8, { scale: 0.70 }), { C: 3, P: 8, N: 3, A: 8, S: 3, tree: 'Rep(8, Seal(Nest(3, Loop)) ⊗ Port×8)', gen: true, seal: true, miss: '' }],
  ['变体 法阵 手绘抖动 0.012', sigil(3, 8, { jit: 0.012, seed: 11 }), { C: 3, P: 8, N: 3, A: 8, S: 3, tree: 'Rep(8, Seal(Nest(3, Loop)) ⊗ Port×8)', gen: true, seal: true, miss: '' }],
  ['变体 2圈+3臂 半径比 [0.85, 0.25]', sigil(2, 3, { radii: [0.85, 0.25] }), { C: 2, P: 3, N: 2, A: 3, S: 2, tree: 'Rep(3, Seal(Nest(2, Loop)) ⊗ Port×3)', gen: true, seal: true, miss: '' }],
  ['变体 2圈+3臂 短臂 30%', sigil(2, 3, { short: 0.30 }), { C: 2, P: 3, N: 2, A: 3, S: 2, tree: 'Rep(3, Seal(Nest(2, Loop)) ⊗ Port×3)', gen: true, seal: true, miss: '' }],
  ['变体 4圈圆环（有界无分化）', sigil(4, 0, { radii: [0.78, 0.54, 0.36, 0.18] }), { C: 4, P: 0, N: 4, A: 0, S: 4, tree: 'Seal(Nest(4, Loop))', gen: false, seal: true, miss: 'more strokes' }],
  // 边界（P2.5 起）：两并排圆 + 两臂 = 2 闭 + 2 开 + 4 瓣，但 N=1（无 Nest）、S=0（无 Seal）→ 生成拒收
  ['边界 两并排圆+两臂（无 Nest、无 Seal）', sideBySide(), { C: 2, P: 2, N: 1, A: 4, S: 0, tree: 'Rep(4, Loop ⊗ Loop ⊗ Port×2)', gen: false, seal: false, miss: 'rings within rings' }],
  // 逻辑拓扑（v1.6）：划 / 交 / 触
  ['逻辑 划（¬）', slashInk(), { C: 1, P: 1, N: 1, A: 0, S: 1, tree: 'Not(Seal(Loop))', gen: false, seal: true, miss: 'more strokes' }],
  ['逻辑 交（∧）', overlapInk(), { C: 2, P: 0, N: 1, A: 0, S: 2, tree: 'And(Seal(Loop), Seal(Loop))', gen: false, seal: true, miss: 'more strokes' }],
  ['逻辑 触（∨）', tangentInk(), { C: 2, P: 0, N: 1, A: 0, S: 1, tree: 'Or(Seal(Loop), Loop)', gen: false, seal: true, miss: 'more strokes' }],
  // 连接（v1.9）：两段端点相接的开放笔 → Join(Port, Port)（读数与 ⊗ 同：P=2）
  ['连接 接（Join）', joinInk(), { C: 0, P: 2, N: 0, A: 0, S: 0, tree: 'Join(Port, Port)', gen: false, seal: false, miss: 'closed rings' }],
];
// rep 的真 n 重积（v1.9）：把环切成 m 段弧（半径按 m 阶调制）—— 读数折叠成 A=m，C 仍是 1（不是 m 份拷贝）
for (let m = 3; m <= 8; m++) {
  cases.push(['重积 fold(' + m + ')', foldInk(m),
    { C: 1, P: 0, N: 1, A: m, S: 1, tree: 'Rep(' + m + ', Seal(Loop))', gen: false, seal: true, miss: 'more strokes' }]);
}

if (require.main === module) {
const cols = ['case', 'tree', 'C', 'P', 'N', 'A', 'S', 'att', 'fillCov', 'flip', 'caps', 'lower', 'golden'];
console.log(cols.join('\t'));
let bad = 0, checked = 0;
for (const [name, ink, want] of cases) {
  const M = F.measureInk(ink);
  const r = parseSigil(ink, M);
  const fails = [];
  for (const k of ['C', 'P', 'N', 'A', 'S', 'gen', 'seal', 'miss']) {
    if (r[k] !== want[k]) fails.push(k + ' ' + r[k] + '≠' + want[k]);
  }
  if (want.tree !== null && r.tree !== want.tree) fails.push('tree ' + r.tree + '≠' + want.tree);
  // parser 的 N / S 必须与 measureInk 的读数一致（同一把尺子）
  if (r.N !== M.nestDepth) fails.push('N≠M.nestDepth ' + r.N + '≠' + M.nestDepth);
  if (r.S !== M.sealCount) fails.push('S≠M.sealCount ' + r.S + '≠' + M.sealCount);
  // v1.6：运行时 M.logic（inkLogic 的划 / 交 / 触个数）与项里的 Not / And / Or 个数一致；
  //       M.term（inkTerm 的 pretty）与 parser 的 tree 逐字相同（同一份 inkLogic，29/29）
  const cnt = (re) => (r.tree.match(re) || []).length;
  if (M.logic.not !== cnt(/Not\(/g) || M.logic.and !== cnt(/And\(/g) || M.logic.or !== cnt(/Or\(/g))
    fails.push('logic≠term ' + JSON.stringify(M.logic) + ' vs ' + r.tree);
  if (M.term !== r.tree) fails.push('M.term ' + M.term + '≠' + r.tree);
  if (M.logic.not !== r.caps.not || M.logic.and !== r.caps.and || M.logic.or !== r.caps.or)
    fails.push('caps.logic≠M.logic');
  checked++;
  if (fails.length) bad++;
  const lower = 'FieldSpec' +
    (r.lower.generate ? ' | Generate: ' + r.lower.generate : '') +
    (r.lower.seal.length ? ' | Seal: ' + r.lower.seal.join('/') : '');
  const row = {
    case: name, tree: r.tree, C: r.C, P: r.P, N: r.N, A: r.A, S: r.S, att: r.attached,
    fillCov: r.fillCov.toFixed(2), flip: r.chir < 0 ? '−' : '+',
    caps: 'Manifest' + (r.gen ? '+Generate' : '') + (r.seal ? '+Alter+Move+Destroy' : ''),
    lower,
    golden: fails.length ? 'FAIL ' + fails.join('; ') : 'ok',
  };
  console.log(cols.map(c => String(row[c])).join('\t'));
}
console.log('\nparse 金标: ' + (checked - bad) + ' / ' + checked + ' ok' +
  (bad ? '（' + bad + ' 条不符）' : '') + '；' +
  '能力规则与 sigilCaps 同一段字符串（index.html）');
process.exitCode = bad ? 1 : 0;
}
module.exports = { parseSigil, fixtures, cases, sigil, sideBySide, noFold, slashInk, overlapInk, tangentInk, joinInk, foldInk, F, isClosed, contains };
