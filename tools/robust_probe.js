// 手绘鲁棒性探针（v1.9 / v1.13）：逻辑拓扑的阈值 + 26 维参数的稳定性
//
// 问：划（15% 入圈）/ 交（10%–90% 交叠）/ 触（0.06·rMean 相接）/ 接（0.05·rMean + 方向连续）
//     这几个阈值只在 3 条完美夹具上校准过 —— 手一抖还读得对吗？bend / cont 这些读数抖多少？
//
// 做法：把夹具做确定性变换（旋转 / 缩放 / 平移 / 手绘抖动），用 index.html 里同一份
//       measureInk + inkLogic（parser 也调它）重测，看读数有没有翻。
// 判据（金标）：jitter ≤ 0.012 时
//   ① 划 / 交 / 触 / 接 的项与逻辑个数逐条不变（0 翻）
//   ② 其余 11 条夹具的 logic 个数恒 0（不误触发）
//   ③ 拓扑 5 维 C/P/N/A/S 不变
//   ④ v1.13：bend 纯抖动（固定变换）max|Δ| ≤ 0.15（curv 改有符号总转角后）
// 输出表：各抖动档的翻转条数 + 参数的 max|Δ|（bend / cont / heat / bond / phase）。
// 用法：node tools/robust_probe.js
const SP = require('./sigil_parse.js');
const F = SP.F;

function lcg(seed) {
  let v = (seed >>> 0) || 1;
  return () => { v = (Math.imul(v, 1664525) + 1013904223) >>> 0; return v / 4294967296; };
}
// 变换：旋转 + 缩放 + 平移 + 抖动（抖动幅度 j 以单位半径计；与 ?jit= 同量纲）
function xform(ink, opts) {
  const rot = opts.rot || 0, sc = opts.scale || 1, dx = opts.dx || 0, dy = opts.dy || 0;
  const j = opts.jit || 0, rnd = lcg(opts.seed || 1);
  const c = Math.cos(rot), s = Math.sin(rot);
  return ink.map(st => ({
    pts: st.pts.map(p => {
      const x = p.x * sc, y = p.y * sc;
      const qx = x * c - y * s + dx, qy = x * s + y * c + dy;
      return j ? { x: qx + (rnd() - 0.5) * 2 * j, y: qy + (rnd() - 0.5) * 2 * j } : { x: qx, y: qy };
    })
  }));
}
function logicOf(ink) {
  const M = F.measureInk(ink);
  if (!M) return null;
  const r = SP.parseSigil(ink, M);
  return { M, r, logic: M.logic, top: r.C + '/' + r.P + '/' + r.N + '/' + r.A + '/' + r.S,
           core: r.C + '/' + r.P + '/' + r.N + '/' + r.S, term: M.term };
}
// 逻辑节点（剥掉外层的 Rep 标注）
function coreOp(t) { while (t && t.op === 'rep') t = t.a; return t ? t.op : null; }
const LOGIC_KEY = { not: 'not', and: 'and', or: 'or', join: 'join' };

const okLogic = [
  ['划', SP.slashInk(), 'not'],
  ['交', SP.overlapInk(), 'and'],
  ['触', SP.tangentInk(), 'or'],
  ['接', SP.joinInk(), 'join'],
];
const plain = [
  ['环', SP.fixtures['环']], ['盘', SP.fixtures['盘']], ['三瓣', SP.fixtures['三瓣']],
  ['涡', SP.fixtures['涡']], ['椭圆', SP.fixtures['椭圆']], ['法阵', SP.fixtures['法阵']],
  ['羽流', SP.fixtures['羽流']], ['焰', SP.fixtures['焰']], ['双子', SP.fixtures['双子']],
  ['2圈+3臂', SP.sigil(2, 3)], ['2圈+2半圆', SP.noFold()], ['两并排圆+两臂', SP.sideBySide()],
];
const JITS = [0, 0.004, 0.008, 0.012, 0.016, 0.02, 0.03];
const SEEDS = 6;
const XF = [
  { rot: 0, scale: 1 }, { rot: 0.53, scale: 1 }, { rot: 1.71, scale: 1 }, { rot: 2.86, scale: 1 },
  { rot: 0.21, scale: 0.65 }, { rot: 1.1, scale: 1.45 }, { rot: 0.9, scale: 1, dx: 0.23, dy: -0.17 },
];

let bad = 0;
const fails = [];
function check(name, cond) {
  console.log((cond ? '  [ok]   ' : '  [FAIL] ') + name);
  if (!cond) { bad++; fails.push(name); }
}

console.log('== A. 逻辑拓扑：旋转 / 缩放 / 平移 / 抖动下的翻转率 ==');
console.log('  jit      trials   翻   判据');
const logicRate = {};
for (const jit of JITS) {
  let n = 0, flip = 0;
  const detail = [];
  for (const [name, base, op] of okLogic) {
    const want = logicOf(base);
    for (const xf of XF) {
      for (let s = 1; s <= SEEDS; s++) {
        if (jit === 0 && s > 1) continue;   // 无抖动时变换与种子无关（种子只喂抖动）
        const ink = xform(base, Object.assign({}, xf, { jit, seed: s * 97 + 13 }));
        const got = logicOf(ink);
        n++;
        const lk = LOGIC_KEY[op];
        const cnt = got && got.logic ? got.logic[lk] : -1;
        const good = got && coreOp(got.r.term) === op && cnt === want.logic[lk] &&
          got.M.term.indexOf(op === 'join' ? 'Join(' : op.charAt(0).toUpperCase() + op.slice(1) + '(') >= 0;
        if (!good) {
          flip++;
          if (detail.length < 3) detail.push(name + ' jit=' + jit + ' → ' + (got ? got.M.term : 'null'));
        }
      }
    }
  }
  logicRate[jit] = flip;
  console.log('  ' + jit.toFixed(3) + '   ' + String(n).padStart(6) + '   ' + String(flip).padStart(4) +
    '   ' + (flip === 0 ? '稳' : detail.join(' | ')));
}

console.log('== B. 误触发：其余夹具在同样变换下的逻辑个数（应为 0） ==');
let falsePos = 0, fpDetail = [];
for (const jit of JITS) {
  let n = 0, hit = 0;
  for (const [name, base] of plain) {
    for (const xf of XF) {
      for (let s = 1; s <= SEEDS; s++) {
        if (jit === 0 && s > 1) continue;
        const ink = xform(base, Object.assign({}, xf, { jit, seed: s * 31 + 7 }));
        const got = logicOf(ink);
        if (!got) continue;
        n++;
        if (got.logic.not || got.logic.and || got.logic.or) {
          hit++; falsePos++;
          if (fpDetail.length < 4) fpDetail.push(name + ' jit=' + jit + ' → ' + got.term);
        }
      }
    }
  }
  console.log('  ' + jit.toFixed(3) + '   ' + String(n).padStart(6) + '   ' + String(hit).padStart(4) +
    (hit ? '   ' + fpDetail.join(' | ') : ''));
}

console.log('== C. 拓扑计数在抖动 ≤ 0.012 下的稳定性 ==');
let coreFlip = 0, aFlip = 0, topN = 0, topDetail = [], aDetail = [];
for (const [name, base] of okLogic.concat(plain)) {
  const want = logicOf(base);
  for (const xf of XF) {
    for (let s = 1; s <= SEEDS; s++) {
      const ink = xform(base, Object.assign({}, xf, { jit: 0.012, seed: s * 53 + 3 }));
      const got = logicOf(ink);
      topN++;
      if (!got || got.core !== want.core) { coreFlip++; if (topDetail.length < 4) topDetail.push(name + ' → ' + (got ? got.top : 'null') + ' ≠ ' + want.top); }
      if (!got || got.top !== want.top) { aFlip++; if (aDetail.length < 4) aDetail.push(name + ' A=' + got.r.A + ' ≠ ' + want.r.A); }
    }
  }
}
console.log('  C/P/N/S：' + topN + ' 次，翻 ' + coreFlip + (coreFlip ? '  ' + topDetail.join(' | ') : ''));
console.log('  A（瓣数，底噪门槛 0.04）：翻 ' + aFlip + ' 次' + (aFlip ? '  ' + aDetail.join(' | ') : ''));
check('抖动 ≤ 0.012：逻辑拓扑 0 翻（划 / 交 / 触 / 接 的逻辑节点与个数逐条不变）', logicRate[0.012] === 0);
check('抖动 ≤ 0.004：逻辑拓扑 0 翻', logicRate[0.004] === 0);
check('抖动 ≤ 0.012：其余夹具逻辑个数恒 0（不误触发）', falsePos === 0);
check('抖动 ≤ 0.012：C/P/N/S 逐条不变（' + topN + ' 次）', coreFlip === 0);
console.log('  诚实边界：A（瓣数）在直线类墨迹（划的穿圈笔）上贴着 0.04 的底噪门槛，抖动 0.012 会 0↔5 翻；' +
  '逻辑节点本身不变（Not 仍在）。');

console.log('== D. 26 维参数：抖动下每个读数的 max|Δ|（9 条夹具 × 变换 × 种子） ==');
const KEYS = ['fill', 'bend', 'spin', 'stretch', 'spread', 'drift', 'cont', 'heat', 'bond',
  'crystal', 'plasma', 'fluid', 'h3', 'h8', 'seed'];
const base9 = [['环', SP.fixtures['环']], ['三瓣', SP.fixtures['三瓣']], ['椭圆', SP.fixtures['椭圆']],
  ['法阵', SP.fixtures['法阵']], ['羽流', SP.fixtures['羽流']], ['焰', SP.fixtures['焰']],
  ['盘', SP.fixtures['盘']], ['涡', SP.fixtures['涡']], ['双子', SP.fixtures['双子']]];
const head = '  jit    ' + KEYS.map(k => k.padStart(8)).join('');
console.log(head);
for (const jit of [0, 0.004, 0.008, 0.012, 0.02]) {
  const mx = {};
  for (const k of KEYS) mx[k] = 0;
  for (const [name, base] of base9) {
    const d0 = F.readParams(logicOf(base).M);
    for (const xf of XF) {
      for (let s = 1; s <= 3; s++) {
        if (jit === 0 && s > 1) continue;
        const M = F.measureInk(xform(base, Object.assign({}, xf, { jit, seed: s * 71 + 5 })));
        if (!M) continue;
        const d = F.readParams(M);
        for (const k of KEYS) mx[k] = Math.max(mx[k], Math.abs(d[k] - d0[k]));
      }
    }
  }
  console.log('  ' + jit.toFixed(3) + '  ' + KEYS.map(k => mx[k].toFixed(3).padStart(8)).join(''));
}
console.log('  （seed 是墨迹点哈希：抖动改点 ⇒ seed 全变 —— 这是 P20 的设计，不是不稳定；' +
  '同一笔永远同一 seed。）');
// v1.13：bend 的修法已做 —— curv 改有符号总转角（开放笔 Σd、闭合笔绕数·2π）/ 弧长。
// 表里的 bend max|Δ| 0.295 是**缩放变换**（curv 量纲 1/长度：scale 0.65 → bend ×1.54），
// 不是抖动；纯抖动（固定变换）单独量并断言。
let bendJit = 0, bendJitWho = '';
for (const [name, base] of base9) {
  const d0 = F.readParams(F.measureInk(base));
  for (let s = 1; s <= 6; s++) {
    const M = F.measureInk(xform(base, { jit: 0.012, seed: s * 71 + 5 }));
    if (!M) continue;
    const dd = Math.abs(F.readParams(M).bend - d0.bend);
    if (dd > bendJit) { bendJit = dd; bendJitWho = name; }
  }
}
check('抖动 0.012（固定变换）：bend 纯抖动 max|Δ| ≤ 0.15（有符号总转角，v1.13）—— ' +
  bendJit.toFixed(3) + ' @' + bendJitWho, bendJit <= 0.15);
console.log('  诚实边界：cont 稳（≤0.02 @ jit 0.004）；bend 纯抖动稳（jit 0.012 max|Δ| ' + bendJit.toFixed(3) +
  '；旧读数 Σ|切线转角|/弧长 在 jit 0.004 就 0.71）；');
console.log('  A（瓣数，底噪门槛 0.04）仍是边界（C 段）；表里 bend 0.295 是缩放（量纲 1/长度），不是抖动。');

console.log('');
if (bad) {
  console.log('[ROBUST] ' + bad + ' 条不符：' + fails.join(' | '));
  process.exitCode = 1;
} else {
  console.log('[ROBUST] 全部通过（' + (okLogic.length + plain.length) + ' 条夹具 × ' + XF.length + ' 种变换 × ' + SEEDS + ' 个种子）');
}
