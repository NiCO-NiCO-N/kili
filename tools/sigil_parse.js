// SIGIL_LANG.md §7 P1：离线 parser —— 墨迹 → AST → 能力集合 → lowering（不动运行时）
//
// 输入：墨迹（与 index.html 里同一批预设生成器）+ measureInk 的读数；
// 输出：语法树（Loop / Port / Nest / Rep / Fill / Flip）、能力计数 C / P / A、
//       能力集合 caps ⊆ {Manifest, Generate}、lowering 摘要。
// 金标：九预设 + 16 条变体（与 sigil_probe 同一套）+ 1 条边界（两并排圆 + 两臂）= 26 条逐项对齐；
//       与 index.html 的 sigilCaps / generateCharter 是同一套计数（同一段字符串抠出来）。
// 用法：node tools/sigil_parse.js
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
  'wGrowth', 'flowerTraits', 'sigilCaps', 'generateCharter'];
const block = NAMES.map(grab).join('\n\n') + '\n\n' + grabConst('WRULES') + '\n' + grabConst('GENERATE_MIN');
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
function renderLoop(n) {
  if (!n.children.length) return 'Loop';
  if (n.children.length === 1) {
    const c = renderLoop(n.children[0]);
    if (c === 'Loop') return 'Nest(2, Loop)';
    const m = /^Nest\((\d+), Loop\)$/.exec(c);
    if (m) return 'Nest(' + (Number(m[1]) + 1) + ', Loop)';
    return 'Nest(Loop, ' + c + ')';
  }
  return 'Nest(Loop, ' + n.children.map(renderLoop).join(' ⊗ ') + ')';
}

function parseSigil(ink, M) {
  const rMean = M.rMean;
  const loops = [], ports = [];
  for (const st of ink) {
    const raw = st.pts;
    if (!raw || raw.length < 2) continue;
    const ps = F.resampleStroke(raw, 0.022);
    // 退化笔（重采样后 < 2 点）：measureInk 的 strokeCount 仍数它、loops 不数它 ⇒ 记作一条 Port
    if (ps.length < 2) { ports.push({ pts: raw, degenerate: true }); continue; }
    if (isClosed(ps, rMean)) loops.push({ pts: ps, area: polyArea(ps), children: [], parent: -1 });
    else ports.push({ pts: ps });
  }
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

  const caps = F.sigilCaps(M);
  const C = caps.C, Pp = caps.P, A = caps.A;
  const parts = [];
  if (roots.length) parts.push(roots.map(renderLoop).join(' ⊗ '));
  if (ports.length) parts.push('Port' + (ports.length > 1 ? '×' + ports.length : ''));
  let tree = parts.join(' ⊗ ') || '∅';
  if (A >= 3) tree = 'Rep(' + A + ', ' + tree + ')';

  // 拒收码（Core 的次序：开放笔 → 回路 → 折；JS 的 missing 是清单，这里取第一项）
  let miss = '';
  if (!(Pp >= F.GENERATE_MIN.open)) miss = 'more strokes';
  else if (!(C >= F.GENERATE_MIN.loops)) miss = 'closed rings';
  else if (!(A >= F.GENERATE_MIN.petals)) miss = 'no fold';

  return {
    tree, C, P: Pp, A, attached,
    fillCov: M.fillCov, chir: M.chir,
    gen: caps.ok, miss, traits: caps.traits, caps,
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

// ---------------------------------------------------------------- 金标：九预设 + 16 变体
const presets = {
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

// [名字, 墨迹, 期望 { C, P, A, tree, gen, miss }]
const cases = [
  ['环', presets['环'], { C: 1, P: 0, A: 0, tree: 'Loop', gen: false, miss: 'more strokes' }],
  ['盘', presets['盘'], { C: 0, P: 1, A: 0, tree: 'Port', gen: false, miss: 'more strokes' }],
  ['三瓣', presets['三瓣'], { C: 1, P: 0, A: 3, tree: 'Rep(3, Loop)', gen: false, miss: 'more strokes' }],
  ['涡', presets['涡'], { C: 0, P: 1, A: 0, tree: 'Port', gen: false, miss: 'more strokes' }],
  ['椭圆', presets['椭圆'], { C: 1, P: 0, A: 4, tree: 'Rep(4, Loop)', gen: false, miss: 'more strokes' }],
  ['法阵', presets['法阵'], { C: 3, P: 8, A: 8, tree: 'Rep(8, Nest(3, Loop) ⊗ Port×8)', gen: true, miss: '' }],
  ['羽流', presets['羽流'], { C: 0, P: 5, A: 4, tree: 'Rep(4, Port×5)', gen: false, miss: 'closed rings' }],
  ['焰', presets['焰'], { C: 0, P: 1, A: 0, tree: 'Port', gen: false, miss: 'more strokes' }],
  ['双子', presets['双子'], { C: 2, P: 0, A: 0, tree: 'Loop ⊗ Loop', gen: false, miss: 'more strokes' }],

  ['变体 3圈+8臂（基线）', sigil(3, 8), { C: 3, P: 8, A: 8, tree: 'Rep(8, Nest(3, Loop) ⊗ Port×8)', gen: true, miss: '' }],
  ['变体 2圈+3臂', sigil(2, 3), { C: 2, P: 3, A: 3, tree: 'Rep(3, Nest(2, Loop) ⊗ Port×3)', gen: true, miss: '' }],
  ['变体 2圈+4臂', sigil(2, 4), { C: 2, P: 4, A: 4, tree: 'Rep(4, Nest(2, Loop) ⊗ Port×4)', gen: true, miss: '' }],
  ['变体 2圈+5臂', sigil(2, 5), { C: 2, P: 5, A: 5, tree: 'Rep(5, Nest(2, Loop) ⊗ Port×5)', gen: true, miss: '' }],
  ['变体 2圈+2臂（最小 2闭+2开）', sigil(2, 2), { C: 2, P: 2, A: 4, tree: 'Rep(4, Nest(2, Loop) ⊗ Port×2)', gen: true, miss: '' }],
  ['变体 1圈+8臂（无内里）', sigil(1, 8), { C: 1, P: 8, A: 0, tree: 'Loop ⊗ Port×8', gen: false, miss: 'closed rings' }],
  ['变体 3圈+0臂（无流/无折）', sigil(3, 0), { C: 3, P: 0, A: 0, tree: 'Nest(3, Loop)', gen: false, miss: 'more strokes' }],
  ['变体 2圈+1笔三瓣（形有、无开笔）', sigil(2, 0).concat([{ pts: F.starPts(0.68, 3) }]), { C: 3, P: 0, A: 3, tree: null, gen: false, miss: 'more strokes' }],
  ['变体 3圈+1笔闭三瓣（4笔4回路0开：旧门槛误收）', sigil(3, 0).concat([{ pts: F.starPts(0.68, 3) }]), { C: 4, P: 0, A: 3, tree: null, gen: false, miss: 'more strokes' }],
  ['变体 2圈+2半圆开口弧（2闭+2开、无折）', noFold(), { C: 2, P: 2, A: 0, tree: 'Nest(2, Loop) ⊗ Port×2', gen: false, miss: 'no fold' }],
  ['变体 法阵 转 0.37 rad', sigil(3, 8, { rot: 0.37 }), { C: 3, P: 8, A: 8, tree: 'Rep(8, Nest(3, Loop) ⊗ Port×8)', gen: true, miss: '' }],
  ['变体 法阵 缩 0.70', sigil(3, 8, { scale: 0.70 }), { C: 3, P: 8, A: 8, tree: 'Rep(8, Nest(3, Loop) ⊗ Port×8)', gen: true, miss: '' }],
  ['变体 法阵 手绘抖动 0.012', sigil(3, 8, { jit: 0.012, seed: 11 }), { C: 3, P: 8, A: 8, tree: 'Rep(8, Nest(3, Loop) ⊗ Port×8)', gen: true, miss: '' }],
  ['变体 2圈+3臂 半径比 [0.85, 0.25]', sigil(2, 3, { radii: [0.85, 0.25] }), { C: 2, P: 3, A: 3, tree: 'Rep(3, Nest(2, Loop) ⊗ Port×3)', gen: true, miss: '' }],
  ['变体 2圈+3臂 短臂 30%', sigil(2, 3, { short: 0.30 }), { C: 2, P: 3, A: 3, tree: 'Rep(3, Nest(2, Loop) ⊗ Port×3)', gen: true, miss: '' }],
  ['变体 4圈圆环（有界无分化）', sigil(4, 0, { radii: [0.78, 0.54, 0.36, 0.18] }), { C: 4, P: 0, A: 0, tree: 'Nest(4, Loop)', gen: false, miss: 'more strokes' }],
  // 边界（§6.2 实测）：gate 接收，但树里没有 Nest —— C 数的是闭合笔数，不查嵌套（§8.1）
  ['边界 两并排圆+两臂（无 Nest，门槛仍接收）', sideBySide(), { C: 2, P: 2, A: 4, tree: 'Rep(4, Loop ⊗ Loop ⊗ Port×2)', gen: true, miss: '' }],
];

const cols = ['case', 'tree', 'C', 'P', 'A', 'att', 'fillCov', 'flip', 'caps', 'lower', 'golden'];
console.log(cols.join('\t'));
let bad = 0, checked = 0;
for (const [name, ink, want] of cases) {
  const M = F.measureInk(ink);
  const r = parseSigil(ink, M);
  const fails = [];
  for (const k of ['C', 'P', 'A', 'gen', 'miss']) {
    if (r[k] !== want[k]) fails.push(k + ' ' + r[k] + '≠' + want[k]);
  }
  if (want.tree !== null && r.tree !== want.tree) fails.push('tree ' + r.tree + '≠' + want.tree);
  checked++;
  if (fails.length) bad++;
  const lower = r.gen
    ? 'Life(' + r.A + '瓣, Cap ' + r.traits.cap.toFixed(2) + ', Size ' + r.traits.size.toFixed(2) + ')'
    : '—';
  const row = {
    case: name, tree: r.tree, C: r.C, P: r.P, A: r.A, att: r.attached,
    fillCov: r.fillCov.toFixed(2), flip: r.chir < 0 ? '−' : '+',
    caps: r.gen ? 'Manifest+Generate' : 'Manifest', lower,
    golden: fails.length ? 'FAIL ' + fails.join('; ') : 'ok',
  };
  console.log(cols.map(c => String(row[c])).join('\t'));
}
console.log('\nparse 金标: ' + (checked - bad) + ' / ' + checked + ' ok' +
  (bad ? '（' + bad + ' 条不符）' : '') + '；' +
  '能力规则与 sigilCaps 同一段字符串（index.html）');
process.exitCode = bad ? 1 : 0;
