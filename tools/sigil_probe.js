// 生成门槛的结构性验证（v9.1 / P21.2 理论，§7.7；v9.2 加第四条嵌套）：
//   2 闭（界 + 内里：至少两条自身闭合的笔）
//   2 开（流：进 / 出；P = StrokeCount − ClosedLoops ≥ 2 —— v9.1 起门槛直接查开放笔，不再查总笔数 ≥ 4）
//   2 嵌套（界里的界：NestDepth ≥ 2 —— v9.2 / P2.5；两并排圆 = 1，被拒「rings within rings」）
//   1 折（分化：角向主导阶 m ≥ 3）
// 封（SealCount ≥ 1）是另一条能力（Alter / Move / Destroy），不属于生成门槛。
// 少任何一条 → 按对应拒收码拒收；满足门槛的手绘变体（不同圈数 / 臂数 / 半径 / 旋转 / 缩放 / 抖动）→ 接收，瓣数 = 臂数。
// 用法：node tools/sigil_probe.js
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

const NAMES = ['clamp', 'sm01', 'topSpec', 'cholSolve', 'resampleStroke', 'inkLogic', 'inkTerm', 'sigPretty', 'measureInk',
  'ringPts', 'starPts', 'wGrowth', 'flowerTraits', 'sigilCaps', 'generateCharter'];
const block = NAMES.map(grab).join('\n\n') + '\n\n' + grabConst('WRULES') + '\n' + grabConst('GENERATE_MIN') +
  '\n' + grabConst('TERRAINS');

const QS = { get: k => (k === 'nl' ? '5' : k === 'jit' ? '0' : null) };
const P = { texW: 1.0 };
const F = new Function('QS', 'P', block + '\nreturn {' + NAMES.join(', ') + ', WRULES, GENERATE_MIN};')(QS, P);

function line(x0, y0, x1, y1, n) {
  n = n || 24;
  const p = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    p.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t });
  }
  return p;
}

// 确定性抖动（不用 Math.random，表可复现）
function lcg(seed) {
  let v = (seed >>> 0) || 1;
  return () => {
    v = (Math.imul(v, 1664525) + 1013904223) >>> 0;
    return v / 4294967296;
  };
}

// 2 圈 + 一个被切成两段半圆的开口弧：C=2 / P=2 / A=0（「no fold」的合法对照 —— 不是 4 圈圆环）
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

// 两并排圆 + 两臂（v9.2 / P2.5 边界）：C=2 / P=2 / A=4 但 NestDepth=1、SealCount=0
// → 拒绝「界里的界」（refused: circle needs rings within rings）；树 Loop ⊗ Loop（无 Nest、无 Seal）。
function sideBySide() {
  const shift = (pts, dx) => pts.map(p => ({ x: p.x + dx, y: p.y }));
  return [
    { pts: shift(F.ringPts(0.42), -0.50) },
    { pts: shift(F.ringPts(0.42), 0.50) },
    { pts: line(-0.50, 0.42, -0.50, 0.80) },
    { pts: line(0.50, 0.42, 0.50, 0.80) },
  ];
}

// 通用法阵：rings 圈 + arms 根辐条（从最内圈到最外圈）
// opts: radii 自定义半径表 / rot 旋转 / scale 缩放 / jit 手绘抖动 / short 辐条只伸到内圈的 short 比例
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

const cases = [
  ['法阵 3圈+8臂（基线）', sigil(3, 8), true],
  ['2圈+3臂', sigil(2, 3), true],
  ['2圈+4臂', sigil(2, 4), true],
  ['2圈+5臂', sigil(2, 5), true],
  ['2圈+2臂（最小：2闭+2开；m=2 的二次谐波读成 4 瓣）', sigil(2, 2), true],
  ['1圈+8臂（无内里）', sigil(1, 8), false],
  ['3圈+0臂（无流/无折）', sigil(3, 0), false],
  ['2圈+1笔三瓣（形有、无开笔）', sigil(2, 0).concat([{ pts: F.starPts(0.68, 3) }]), false],
  ['3圈+1笔闭三瓣（4笔4回路0开放笔；旧门槛「总笔数≥4」会误收）', sigil(3, 0).concat([{ pts: F.starPts(0.68, 3) }]), false],
  ['2圈+2半圆开口弧（2闭+2开、无折）', noFold(), false],
  ['法阵 转 0.37 rad', sigil(3, 8, { rot: 0.37 }), true],
  ['法阵 缩 0.70', sigil(3, 8, { scale: 0.70 }), true],
  ['法阵 手绘抖动 0.012', sigil(3, 8, { jit: 0.012, seed: 11 }), true],
  ['2圈+3臂 半径比不同 [0.85, 0.25]', sigil(2, 3, { radii: [0.85, 0.25] }), true],
  ['2圈+3臂 短臂（只伸 30%；短开笔不算回路）', sigil(2, 3, { short: 0.30 }), true],
  ['4圈圆环（有界无分化）', sigil(4, 0, { radii: [0.78, 0.54, 0.36, 0.18] }), false],
  ['两并排圆+两臂（并排非嵌套 → rings within rings）', sideBySide(), false],
];

const cols = ['case', 'loops', 'open', 'strokes', 'N', 'S', 'petals', 'bestA', 'canGen', 'miss', 'pred'];
console.log(cols.join('\t'));
let bad = 0;
for (const [name, ink, pred] of cases) {
  const M = F.measureInk(ink);
  const tr = F.flowerTraits(M);
  const ch = F.generateCharter(M);
  const open = M.strokeCount - M.loops;
  const row = {
    case: name, loops: M.loops, open, strokes: M.strokeCount,
    N: M.nestDepth || 0, S: M.sealCount || 0, petals: tr.petals,
    bestA: tr.bestA, canGen: ch.ok ? 'YES' : 'no', miss: ch.missing.join(' / ') || '—',
    pred: pred === null ? '?' : (pred ? 'YES' : 'no'),
  };
  if (pred !== null && ((pred && !ch.ok) || (!pred && ch.ok))) bad++;
  console.log(cols.map(c => typeof row[c] === 'number' ? row[c].toFixed(3) : String(row[c])).join('\t'));
}
console.log('\n不符预测: ' + bad + ' / ' + cases.filter(c => c[2] !== null).length);
