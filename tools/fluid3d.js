'use strict';
/*
 * 真 3D 流场：35³ stable fluids。
 *
 * 为什么要有这个：前面所有目标都是「2D 子午面切片按轴对称铺回 3D」。
 * 那个假设本身就是一种基 —— 它假设场里只有 m=0（轴对称）分量。
 * 真实浮力羽流有涡环脱落（puffing）和螺旋摆动（helical instability），
 * 那些全是 m≥1。**如果 m≥1 的能量不可忽略，那前面拟合的误差里有一部分
 * 根本不是「基不够」，是「目标被压成了旋转体」。**
 *
 * 用 node 而不是 Python：35³ × 420 步 × 投影迭代，纯标准库 Python 要几十分钟。
 *
 * 输出：_shots/fluid3d_<mode>.bin
 *   int32 N, float32 BOX, 然后 u,v,w,d,t 各 N³ 个 float32
 *   索引 I(i,j,k) = (j*N + i)*N + k   ⇒ 步长 di=N, dj=N*N, dk=1
 */

const fs = require('fs');
const path = require('path');

const N = parseInt(process.env.N3 || '35', 10);
const BOX = 1.15;
const H = 2 * BOX / (N - 1);
const DT = parseFloat(process.env.DT || '0.02');
const STEPS = parseInt(process.env.STEPS || '420', 10);
const MODE = process.env.MODE || 'sym';       // sym = 纯轴对称初值；pert = 加弱随机扰动
const VORT = parseFloat(process.env.VORT || '0.35');
const PROJ = parseInt(process.env.PIT || '18', 10);
const NOISE = parseFloat(process.env.NOISE || '0.02');
// 源区**持续**的随机横向速度。真实火焰的摆动不是初值扰动放大（低 Re 下几步就耗散掉，
// 实测初值扰动 800 步后与无扰动组只差 0.004%），而是燃烧噪声持续注入后被涡量约束组织起来。
// 这不是「我编一个正弦摆动」—— 频率和形态都由场自己选。
const SRC_N = parseFloat(process.env.SRCN || '0');
const ADV = process.env.ADV || 'sl';
// 横风：喷口给一个水平速度。用来做**脉冲响应测试** ——
// 如果模拟器连强制的 m=1 都保持不住，那「自然场里 m1 很小」就不能当成物理结论。
const CROSS = parseFloat(process.env.CROSS || '0');
// 旋流：喷口给切向速度。这是**唯一**能让轴对称驱动长出 m=1 的办法 ——
// 重力竖直 + 正圆喷口，两个驱动都绕 y 轴不变，场就只能绕 y 轴不变。
// 加多少分辨率都没用（81³ 实测四方位仍然逐像素一致）。
const SWIRL = parseFloat(process.env.SWIRL || '0');

// COOL 0.15 时温度 6.7 秒就掉一半，羽流升不到域高的一半 —— 2D 版同样是弱羽流，
// 只是当时用密度上色看不出来。改成 0.06（时间常数 16 秒），终端速度 1.5/3.5 = 0.43。
const BUOY = parseFloat(process.env.BUOY || '1.5');
// DRAG 3.5 ⇒ 阻尼时间常数 0.29 秒，等于把亚格湍流耗散开到最大，
// 场被压成干净的层流（这就是「像几个 2D 切面」的另一半原因）。
// 真实火焰没有这个线性阻尼，它只是数值稳定性的拐杖。降到 1.2 才留得住涡。
const DRAG = parseFloat(process.env.DRAG || '3.5'), COOL = parseFloat(process.env.COOL || '0.06'), DISS = parseFloat(process.env.DISS || '0.30');
const SRC_R = parseFloat(process.env.SRCR || '0.19'), SRC_T = 1.0, SRC_V = 0.55, SRC_D = 1.0;
const Y0 = -BOX + 0.12;                        // 源中心高度
const NN = N * N * N;
const DI = N, DJ = N * N, DK = 1;
const C = (N - 1) / 2;                         // 中心格坐标（域对称，x=z=0）

const I = (i, j, k) => (j * N + i) * N + k;

const u = new Float64Array(NN), v = new Float64Array(NN), w = new Float64Array(NN);
const d = new Float64Array(NN), t = new Float64Array(NN);

// ---------------------------------------------------------------- 采样

/** 格坐标 → 三线性，带 clamp。 */
function s3(f, gx, gy, gz) {
  if (gx < 0) gx = 0; else if (gx > N - 1.001) gx = N - 1.001;
  if (gy < 0) gy = 0; else if (gy > N - 1.001) gy = N - 1.001;
  if (gz < 0) gz = 0; else if (gz > N - 1.001) gz = N - 1.001;
  const i = gx | 0, j = gy | 0, k = gz | 0;
  const fx = gx - i, fy = gy - j, fz = gz - k;
  const b = (j * N + i) * N + k;
  const a000 = f[b], a100 = f[b + DI], a010 = f[b + DJ], a110 = f[b + DI + DJ];
  const a001 = f[b + DK], a101 = f[b + DI + DK], a011 = f[b + DJ + DK];
  const a111 = f[b + DI + DJ + DK];
  const c00 = a000 + (a100 - a000) * fx, c10 = a010 + (a110 - a010) * fx;
  const c01 = a001 + (a101 - a001) * fx, c11 = a011 + (a111 - a011) * fx;
  const c0 = c00 + (c10 - c00) * fy, c1 = c01 + (c11 - c01) * fy;
  return c0 + (c1 - c0) * fz;
}

// ---------------------------------------------------------------- 算子

/** 单场平流（用当前速度场）。dt 可为负 —— MacCormack 的回溯步需要。 */
function advect(f, dt) {
  const out = new Float64Array(NN);
  const inv = dt / H;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      for (let k = 0; k < N; k++) {
        const b = I(i, j, k);
        out[b] = s3(f, i - inv * u[b], j - inv * v[b], k - inv * w[b]);
      }
    }
  }
  return out;
}

/** 泊松投影：解 Σ_nb(p) − 6p = div，Jacobi。 */
function project(iters) {
  const div = new Float64Array(NN);
  for (let j = 1; j < N - 1; j++) {
    for (let i = 1; i < N - 1; i++) {
      for (let k = 1; k < N - 1; k++) {
        const b = I(i, j, k);
        div[b] = -0.5 * H * (
          (u[b + DI] - u[b - DI]) +
          (v[b + DJ] - v[b - DJ]) +
          (w[b + DK] - w[b - DK]));
      }
    }
  }
  let p = new Float64Array(NN), q = new Float64Array(NN);
  for (let it = 0; it < iters; it++) {
    for (let j = 1; j < N - 1; j++) {
      for (let i = 1; i < N - 1; i++) {
        const row = (j * N + i) * N;
        for (let k = 1; k < N - 1; k++) {
          const b = row + k;
          q[b] = (p[b - DI] + p[b + DI] + p[b - DJ] + p[b + DJ] +
                  p[b - DK] + p[b + DK] + div[b]) / 6;
        }
      }
    }
    const tmp = p; p = q; q = tmp;
  }
  for (let j = 1; j < N - 1; j++) {
    for (let i = 1; i < N - 1; i++) {
      for (let k = 1; k < N - 1; k++) {
        const b = I(i, j, k);
        u[b] -= 0.5 * (p[b + DI] - p[b - DI]) / H;
        v[b] -= 0.5 * (p[b + DJ] - p[b - DJ]) / H;
        w[b] -= 0.5 * (p[b + DK] - p[b - DK]) / H;
      }
    }
  }

  // 边界：x、z 为固壁，y=0 为地面，y=顶 为自由出流
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const b0 = I(i, j, 0), b1 = I(i, j, N - 1);
      w[b0] = 0; w[b1] = 0;
      u[b0] = u[b0 + DK]; u[b1] = u[b1 - DK];
      v[b0] = v[b0 + DK]; v[b1] = v[b1 - DK];
    }
  }
  for (let j = 0; j < N; j++) {
    for (let k = 0; k < N; k++) {
      const b0 = I(0, j, k), b1 = I(N - 1, j, k);
      u[b0] = 0; u[b1] = 0;
      v[b0] = v[b0 + DI]; v[b1] = v[b1 - DI];
      w[b0] = w[b0 + DI]; w[b1] = w[b1 - DI];
    }
  }
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < N; k++) {
      const b = I(i, 0, k);
      v[b] = 0;
      u[b] = u[b + DJ]; w[b] = w[b + DJ];
    }
  }
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < N; k++) {
      const b = I(i, N - 1, k);
      u[b] = u[b - DJ]; v[b] = v[b - DJ]; w[b] = w[b - DJ];
    }
  }
}

/** 涡量约束：v += ε·dt·H·(∇|ω|/|∇|ω||) × ω。3D 里这是涡环与螺旋的来源。 */
function vortexConfine(eps) {
  if (eps <= 0) return;
  const wx = new Float64Array(NN), wy = new Float64Array(NN), wz = new Float64Array(NN);
  const aw = new Float64Array(NN);
  const a = 0.5 / H;
  for (let j = 1; j < N - 1; j++) {
    for (let i = 1; i < N - 1; i++) {
      for (let k = 1; k < N - 1; k++) {
        const b = I(i, j, k);
        wx[b] = a * ((w[b + DJ] - w[b - DJ]) - (v[b + DK] - v[b - DK]));
        wy[b] = a * ((u[b + DK] - u[b - DK]) - (w[b + DI] - w[b - DI]));
        wz[b] = a * ((v[b + DI] - v[b - DI]) - (u[b + DJ] - u[b - DJ]));
        aw[b] = Math.abs(wx[b]) + Math.abs(wy[b]) + Math.abs(wz[b]);
      }
    }
  }
  const s = eps * DT * H;
  for (let j = 1; j < N - 1; j++) {
    for (let i = 1; i < N - 1; i++) {
      for (let k = 1; k < N - 1; k++) {
        const b = I(i, j, k);
        const gx = 0.5 * (aw[b + DI] - aw[b - DI]) / H;
        const gy = 0.5 * (aw[b + DJ] - aw[b - DJ]) / H;
        const gz = 0.5 * (aw[b + DK] - aw[b - DK]) / H;
        const m = Math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-5;
        const nx = gx / m, ny = gy / m, nz = gz / m;
        u[b] += s * (ny * wz[b] - nz * wy[b]);
        v[b] += s * (nz * wx[b] - nx * wz[b]);
        w[b] += s * (nx * wy[b] - ny * wx[b]);
      }
    }
  }
}

// ---------------------------------------------------------------- 主循环

// pert 模式：加一个弱随机场（相对终端速度 0.26 的 ~8%），
// 让它自己决定要不要放大成摆动 —— 不是我编一个正弦摆动。
if (MODE === 'pert') {
  let sd = 12345;
  const rnd = () => ((sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff - 0.5);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      for (let k = 0; k < N; k++) {
        const b = I(i, j, k);
        const env = Math.exp(-((i - C) ** 2) / 30) * Math.exp(-((k - C) ** 2) / 30);
        u[b] = NOISE * env * rnd();
        w[b] = NOISE * env * rnd();
      }
    }
  }
}

const t0 = Date.now();

function check(tag, step) {
  if (process.env.DBG !== '1') return true;
  for (let b = 0; b < NN; b++) {
    if (!isFinite(u[b]) || !isFinite(v[b]) || !isFinite(w[b]) ||
        !isFinite(d[b]) || !isFinite(t[b])) {
      const kk = b % N, ii = ((b - kk) / N) % N, jj = ((b - kk) / N - ii) / N;
      console.log(`  !!! ${tag} step ${step} ijk=(${ii},${jj},${kk}) ` +
                  `u=${u[b]} v=${v[b]} w=${w[b]} d=${d[b]} t=${t[b]}`);
      return false;
    }
  }
  return true;
}

let _rs = 1;
const rndStep = () => ((_rs = (_rs * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

const j0 = Math.round((Y0 + BOX) / H);
const rr = SRC_R / H;
const rr2 = rr * rr;
const srcLo = Math.max(1, j0 - Math.ceil(rr) - 1);
const srcHi = Math.min(N - 2, j0 + Math.ceil(rr) + 1);
// 多喷口：SRC2 = 两喷口间距（世界单位，沿 x）。间距必须 > 2·SRC_R，
// 否则两个球并成一个椭圆源 —— 那又回到 m=0 了，白做。
// 两个羽流上升时会互相卷吸、缠绕、合并，截面在每个高度都不一样，
// 这才是「不是旋转体」的东西。
const SRC_OFFS = (() => {
  const g = parseFloat(process.env.SRC2 || '0');
  if (!(g > 0)) return [[0.0, 0.0]];
  const gz = parseFloat(process.env.SRC2Z || '0');
  if (gz > 0) return [[-g / 2, -gz / 2], [g / 2, gz / 2]];
  return [[-g / 2, 0.0], [g / 2, 0.0]];
})();

for (let step = 0; step < STEPS; step++) {
  _rs = (step * 7919 + 12345) | 0;
  // 源：贴底的 Dirichlet 温度/密度 + 向上的喷射速度。每个喷口一个球。
  for (const [sx, sz] of SRC_OFFS) {
    const ci = C + sx / H, ck = C + sz / H;
    const iLo = Math.max(1, Math.floor(ci - rr) - 1);
    const iHi = Math.min(N - 2, Math.ceil(ci + rr) + 1);
    const kLo = Math.max(1, Math.floor(ck - rr) - 1);
    const kHi = Math.min(N - 2, Math.ceil(ck + rr) + 1);
    for (let j = srcLo; j <= srcHi; j++) {
      const dy = j - j0;
      for (let i = iLo; i <= iHi; i++) {
        const dx = i - ci;
        const d2 = dx * dx + dy * dy;
        if (d2 > rr2) continue;
        for (let k = kLo; k <= kHi; k++) {
          const dz = k - ck;
          const d3 = d2 + dz * dz;
          if (d3 > rr2) continue;
          const b = I(i, j, k);
          // 抛物线喷口剖面：硬 Dirichlet 常数在球边界上留一圈台阶，
          // 三线性插值后是明显的方块（第一版图上就是）。边缘速度归零才连续。
          // 指数 0.15 让内部接近满值、只在最外一层掉下来。
          // 用 1−d3/rr² 时边缘就是 0，而平流搬走的正是边缘 —— 温度永远出不了源区。
          const q = Math.pow(1.0 - d3 / rr2, 0.15);
          if (q <= t[b]) continue;   // 两源若相邻，取强的那个，别互相覆盖
          // 源区是 Dirichlet 边界 —— 必须**赋值**，不能累加。
          // 原来写 u[b] += CROSS，每步加一次而阻尼只乘 (1−DT·DRAG)=0.982，
          // 平衡值 = CROSS/0.018 ≈ 55×CROSS，旋流 0.5 直接跑到 9.3（CFL 早就爆了）。
          t[b] = SRC_T * q; d[b] = SRC_D * q; v[b] = SRC_V * q;
          let uu = CROSS, ww = 0;
          if (SWIRL !== 0) {
            // 刚体旋转：切向速度 ∝ r，中心为 0（不留 1/r 奇异），涡量均匀。
            uu += SWIRL * q * (-dz / SRC_R);
            ww += SWIRL * q * (dx / SRC_R);
          }
          if (SRC_N > 0) {
            uu += SRC_N * (rndStep() - 0.5);
            ww += SRC_N * (rndStep() - 0.5);
          }
          u[b] = uu; w[b] = ww;
        }
      }
    }
  }
  if (!check('src', step)) break;

  // 浮力 + 阻尼（终端速度 = BUOY·T/DRAG ≈ 0.26，受 CFL 约束）
  for (let b = 0; b < NN; b++) {
    v[b] += DT * (BUOY * t[b] - 0.12 * d[b]);
    const kd = 1 - DT * DRAG;
    v[b] *= kd; u[b] *= kd; w[b] *= kd;
  }
  if (!check('buoy', step)) break;

  vortexConfine(VORT);
  if (!check('vort', step)) break;

  // 平流：sl = 一阶半拉格朗日（耗散强），mac = MacCormack 二阶（耗散低一个量级）
  if (ADV === 'mac') {
    // 所有场必须用**同一套旧速度**平流，所以先算完再统一赋值。
    const news = [];
    for (const f of [u, v, w, d, t]) {
      const f1 = advect(f, DT);
      const f2 = advect(f1, -DT);
      const out = new Float64Array(NN);
      const isScalar = (f === d || f === t);
      for (let b = 0; b < NN; b++) {
        let val = f1[b] + 0.5 * (f[b] - f2[b]);
        // 邻域极值限制：MacCormack 是二阶但会过冲（实测密度被放到 62），
        // 必须 clamp 到旧场的 6 邻域范围。这是标准防振荡步骤，不是调参。
        const kk = b % N;
        if (kk > 0 && kk < N - 1 && b >= DJ && b < NN - DJ) {
          let lo = f[b], hi = f[b];
          let a = f[b - DK]; if (a < lo) lo = a; if (a > hi) hi = a;
          a = f[b + DK]; if (a < lo) lo = a; if (a > hi) hi = a;
          a = f[b - DI]; if (a < lo) lo = a; if (a > hi) hi = a;
          a = f[b + DI]; if (a < lo) lo = a; if (a > hi) hi = a;
          a = f[b - DJ]; if (a < lo) lo = a; if (a > hi) hi = a;
          a = f[b + DJ]; if (a < lo) lo = a; if (a > hi) hi = a;
          if (val < lo) val = lo;
          if (val > hi) val = hi;
        }
        out[b] = isScalar ? (val > 0 ? val : 0) : val;   // 密度/温度不能为负
      }
      news.push(out);
    }
    u.set(news[0]); v.set(news[1]); w.set(news[2]); d.set(news[3]); t.set(news[4]);
  } else {
    const un = new Float64Array(NN), vn = new Float64Array(NN), wn = new Float64Array(NN);
    const dn = new Float64Array(NN), tn = new Float64Array(NN);
    const inv = DT / H;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        for (let k = 0; k < N; k++) {
          const b = I(i, j, k);
          const xb = i - inv * u[b], yb = j - inv * v[b], zb = k - inv * w[b];
          un[b] = s3(u, xb, yb, zb); vn[b] = s3(v, xb, yb, zb); wn[b] = s3(w, xb, yb, zb);
          dn[b] = s3(d, xb, yb, zb); tn[b] = s3(t, xb, yb, zb);
        }
      }
    }
    u.set(un); v.set(vn); w.set(wn); d.set(dn); t.set(tn);
  }
  if (!check('advect', step)) break;

  const ck = 1 - COOL * DT, dk = 1 - DISS * DT;
  for (let b = 0; b < NN; b++) { t[b] *= ck; d[b] *= dk; }

  project(PROJ);
  if (!check('project', step)) break;

  if (step % 60 === 0) {
    let mv = 0, md = 0;
    for (let b = 0; b < NN; b++) {
      const a = Math.abs(v[b]); if (a > mv) mv = a;
      if (d[b] > md) md = d[b];
    }
    console.log(`  step ${step}  max|v|=${mv.toFixed(3)}  max d=${md.toFixed(3)}  ` +
                `${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
}

// ---------------------------------------------------------------- 输出

const root = path.dirname(path.dirname(path.resolve(__filename)));
const out = path.join(root, '_shots', `fluid3d_${MODE}.bin`);
const head = Buffer.alloc(8);
head.writeInt32LE(N, 0); head.writeFloatLE(BOX, 4);
const parts = [head];
for (const arr of [u, v, w, d, t]) parts.push(Buffer.from(new Float32Array(arr).buffer));
fs.writeFileSync(out, Buffer.concat(parts));

let mv = 0, mw = 0, md = 0;
for (let b = 0; b < NN; b++) {
  if (Math.abs(v[b]) > mv) mv = Math.abs(v[b]);
  if (Math.abs(w[b]) > mw) mw = Math.abs(w[b]);
  if (d[b] > md) md = d[b];
}
console.log(`\n${N}³ × ${STEPS} 步 (${MODE})  ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log(`  max|v|=${mv.toFixed(3)}  max|w|=${mw.toFixed(3)}  max d=${md.toFixed(3)}`);
console.log(`  → ${out}`);
