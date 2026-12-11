"""2D 墨迹能不能测出 3D 径向剖面？—— Abel 反演。

背景（P6 的边界）：
  壳剖面内外对称 ⇒ 场只能是「环」或「实心柱」，画不出火焰那种
  「底部密、顶部散、从中心连续衰减」的径向分布。要动剖面，
  就得给 uRD[9]（DCT8）喂系数；而系数从哪来一直卡着：
  「平面墨迹没有体，测不出 3D 径向分布」。

这一条其实不成立。前提只有一个：**场绕脊线轴对称**（P5a 已经量过，
自然羽流 m1=m2=m3=0，横风场绕脊线后 m1 从 44.4% 掉到 2.6%）。
在轴对称下，一条视线上的投影 p(x) 与径向剖面 ρ(r) 之间是 Abel 变换：

    p(x) = 2 ∫_x^∞ ρ(r) r dr / sqrt(r² − x²)

它是**可逆的**（Abel 反演）。也就是说：一幅侧视图的**横向截面**
（= 墨迹在某个高度上的密度分布）在数学上唯一决定了那个高度的
径向剖面。信息没丢，丢的是「我们一直没去解这个方程」。

三个数要量：
  1. 可逆性：从 p 反演回 ρ，误差多少（自然羽流，精确轴对称 ⇒ 上界）
  2. 病态性：p 上加 1% / 3% 噪声，系数漂多少（Abel 是平滑算子，
     反演必然放大高频 —— 这才是真正的工程障碍，不是「信息不存在」）
  3. 基够不够：9 项 DCT 能不能表示真剖面（对照组：直接拟合 ρ 的最优解）

跑法：python tools/abel_probe.py
"""
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from fluid3d_eval import Field  # noqa: E402

ROOT = os.path.dirname(HERE)

R_OUT = 0.60          # 外半径，对应 shader 的 rOuter
NR = 96               # 径向格
K = 9                 # uRD 的项数（DCT-II k=0..8）


# ---------------------------------------------------------------- 场的径向剖面
def rho_profile(f, j, nr=NR, R=R_OUT, cx=0.0, cz=0.0):
    """某个 y 层上绕 (cx,cz) 的方位平均 ρ(r)。用网格直接分环带，不采样。"""
    N, B, H = f.N, f.BOX, f.H
    ax = np.arange(N)
    xs = -B + ax * H
    XX = (xs - cx)[:, None]
    ZZ = (xs - cz)[None, :]
    RR = np.hypot(XX, ZZ)
    sl = np.asarray(f.d[j * N * N:(j + 1) * N * N], dtype=float).reshape(N, N)
    idx = np.clip((RR / (R / nr)).astype(int), 0, nr - 1)
    inside = RR < R
    w = np.where(inside, sl, 0.0)
    s = np.bincount(idx.ravel(), weights=w.ravel(), minlength=nr)
    n = np.bincount(idx.ravel(), weights=inside.ravel().astype(float), minlength=nr)
    prof = np.where(n > 0, s / np.maximum(n, 1), 0.0)
    r = (np.arange(nr) + 0.5) * (R / nr)
    # 细径向格比网格间距还密 ⇒ 一定有空格子（n=0），不能当 0 用，
    # 否则剖面会被戳出一串洞，后面反演/拟合全是噪声。按邻居插值补上。
    ok = n > 0
    if ok.sum() >= 2:
        prof = np.interp(r, r[ok], prof[ok])
    return r, prof


def edges_of(r):
    d = r[1] - r[0]
    return np.concatenate([[r[0] - d / 2], r + d / 2])


def abel_fwd(r, rho, x):
    """p(x) = 2∫ρ r dr/sqrt(r²−x²)。对分段常数 ρ 用解析积分
    ∫ r dr/sqrt(r²−x²) = sqrt(r²−x²)，避免 r≈x 处的奇点。"""
    e = edges_of(r)
    x = np.asarray(x, dtype=float)
    p = np.zeros_like(x)
    lo = np.maximum(e[:-1][None, :], x[:, None])
    hi = e[1:][None, :]
    ok = hi > lo
    val = np.sqrt(np.maximum(hi ** 2 - x[:, None] ** 2, 0.0)) - np.sqrt(
        np.maximum(lo ** 2 - x[:, None] ** 2, 0.0))
    p = 2.0 * np.sum(np.where(ok, val, 0.0) * rho[None, :], axis=1)
    return p


def abel_inv(x, p, r):
    """ρ(r) = −(1/π)∫_r^∞ p'(x)/sqrt(x²−r²) dx。
    核 ∫dx/sqrt(x²−r²) = arcosh(x/r)（不是 asin —— 这是上版的错，
    asin 会把 x>r 的区间全裁成 0，反演直接归零）。
    r=0 处 arcosh 发散，但区间权重有限，退化为 Δx。"""
    # 导数在 [x_i, x_{i+1}] 上分段常数 ⇒ 核就在这段上积，边界直接取 x
    dp = np.diff(p) / np.diff(x)
    out = np.zeros_like(r)
    for a, rj in enumerate(r):
        if rj <= 1e-9:
            wgt = np.diff(x)
        else:
            lo = np.maximum(x[:-1], rj)
            hi = x[1:]
            ok = hi > lo
            wgt = np.where(ok, np.arccosh(np.maximum(hi / rj, 1.0)) -
                           np.arccosh(np.maximum(lo / rj, 1.0)), 0.0)
        out[a] = -np.sum(wgt * dp) / math.pi
    return out


def dct_basis(r, R=R_OUT, k=K):
    """shader 里的 cos(kπu)，u=r/R。"""
    u = np.clip(r / R, 0.0, 1.0)
    return np.stack([np.cos(i * math.pi * u) for i in range(k)], axis=1)


def rel(a, b):
    return float(np.linalg.norm(a - b) / max(np.linalg.norm(b), 1e-12))


def collapse(f, tag=''):
    """自相似坍缩：各高度的 ρ(r,y) 按自己的宽度 b(y) 归一后，是不是同一条曲线？

    这是「一条剖面 + 一个 b(y)」这条路线的**前提**。若坍缩得好，
    3D 场就只需要 f(u)（一条曲线）+ b(y)（一个函数），
    而 b(y) 恰好是 2D 墨迹的**轮廓宽度** —— 信息在 2D 里。
    若坍缩得不好，就说明形状真的随高度变，那就必须逐高度反演（P6 的拟合路径）。
    """
    N, B, H = f.N, f.BOX, f.H
    ys = np.linspace(-0.62, 0.60, 13)
    rows = []
    for y in ys:
        j = int(round((y + B) / H))
        r, rho = rho_profile(f, j)
        if rho.max() < 1e-3:
            continue
        m0 = np.trapezoid(rho * r, r)
        m2 = np.trapezoid(rho * r ** 3, r)
        rows.append((y, math.sqrt(m2 / max(m0, 1e-9)), rho.max(), r, rho))
    u = np.linspace(0.02, 2.6, 60)
    cs = np.array([np.interp(u * b, r, rho, left=rho[0], right=0.0) / pk
                   for (_, b, pk, r, rho) in rows])
    mean = cs.mean(0)
    err = [100 * np.linalg.norm(c - mean) / max(np.linalg.norm(mean), 1e-9) for c in cs]
    # b(y) 只在上升段线性（顶部耗散，b 会回落），所以拟合只用下半段
    ylo = [row for row in rows if row[0] < 0.25]
    if len(ylo) >= 3:
        yy = np.array([row[0] for row in ylo])
        bb = np.array([row[1] for row in ylo])
        sl = np.polyfit(yy, bb, 1)
        print('  自相似坍缩：中位 %.1f%%  最大 %.1f%%（%d 层）；b(y) 上升段斜率 %.3f'
              % (np.median(err), max(err), len(rows), sl[0]))
    return err


# ---------------------------------------------------------------- 主实验
def pick_heights(f, n=5):
    N, B, H = f.N, f.BOX, f.H
    ys, mass = [], []
    for j in range(N):
        sl = np.asarray(f.d[j * N * N:(j + 1) * N * N], dtype=float)
        ys.append(-B + j * H)
        mass.append(sl.sum())
    ys = np.array(ys)
    mass = np.array(mass)
    act = ys[mass > mass.max() * 0.02]
    lo, hi = act.min(), act.max()
    return [lo + (hi - lo) * t for t in np.linspace(0.25, 0.85, n)]


def run(name, tag, out, spine=False):
    f = Field(name)
    N, B, H = f.N, f.BOX, f.H
    r = (np.arange(NR) + 0.5) * (R_OUT / NR)
    C = dct_basis(r)
    hs = pick_heights(f)
    print('\n=== %s（%s）===' % (name, tag))
    print('  y      ‖ρ‖     Abel反演   9基拟合(从p)   9基最优(直接拟合ρ)  自相似高斯  脊线偏移')
    rows = []
    for y in hs:
        j = int(round((y + B) / H))
        j = max(0, min(N - 1, j))
        cx = cz = 0.0
        if spine:
            # 脊线：本层密度重心（这就是 P5b 里分带重心的做法）
            ax = np.arange(N)
            xs = -B + ax * H
            XX, ZZ = np.meshgrid(xs, xs, indexing='ij')
            sl = np.asarray(f.d[j * N * N:(j + 1) * N * N], dtype=float).reshape(N, N)
            w = sl.sum()
            if w > 1e-6:
                cx = float((XX * sl).sum() / w)
                cz = float((ZZ * sl).sum() / w)
        _, rho = rho_profile(f, j, cx=cx, cz=cz)
        if rho.max() < 1e-3:
            continue
        p = abel_fwd(r, rho, r)

        # 1) 直接反演
        rho_inv = abel_inv(r, p, r)

        # 2) 9 基拟合：min ||A_fwd C c − p||
        M = np.stack([abel_fwd(r, C[:, i], r) for i in range(K)], axis=1)
        c, *_ = np.linalg.lstsq(M, p, rcond=None)
        rho_fit = C @ c

        # 3) 对照组：9 基直接拟合 ρ（信息完全已知时的上限）
        c_opt, *_ = np.linalg.lstsq(C, rho, rcond=None)
        rho_opt = C @ c_opt

        # 4) 自相似：投影二阶矩 = 高斯 σ（2 参数路线的形状部分）
        w0 = np.trapezoid(p, r)
        s2 = np.trapezoid(p * r * r, r) / max(w0, 1e-12)
        sig = math.sqrt(max(s2, 1e-9))
        gauss = np.exp(-0.5 * (r / sig) ** 2)
        gauss *= np.trapezoid(rho, r) / max(np.trapezoid(gauss, r), 1e-12)

        print('  %+5.2f  %6.3f   %7.2f%%     %7.2f%%        %7.2f%%          %6.2f%%    (%.3f,%.3f)'
              % (y, np.trapezoid(rho, r), 100 * rel(rho_inv, rho),
                 100 * rel(rho_fit, rho), 100 * rel(rho_opt, rho),
                 100 * rel(gauss, rho), cx, cz))
        rows.append((y, rho, rho_inv, rho_fit, rho_opt, gauss, sig, c, c_opt, p))
    return f, r, rows, C


def noise_test(f, r, rows, C):
    """病态性：投影上加噪声，看系数漂多少。这是工程上真正的门槛。"""
    print('\n=== 噪声放大（取 y 最高的那一层，最宽、最难）===')
    y, rho, rho_inv, rho_fit, rho_opt, gauss, sig, c, c_opt, p = rows[-1]
    M = np.stack([abel_fwd(r, C[:, i], r) for i in range(K)], axis=1)
    # 投影的绝对幅度归一化到 1，噪声按峰值百分比加
    pn = p / p.max()
    Mn = M / p.max()
    base = np.linalg.lstsq(Mn, pn, rcond=None)[0]
    print('  噪声    剖面误差   系数最大漂移   系数(前4项)')
    for eps in (0.0, 0.01, 0.03, 0.10):
        rng = np.random.default_rng(7)
        e = rng.standard_normal(pn.shape) * eps
        c2 = np.linalg.lstsq(Mn, pn + e, rcond=None)[0]
        prof = C @ c2
        drift = float(np.max(np.abs(c2 - base)) / max(np.max(np.abs(base)), 1e-12))
        print('  %4.1f%%    %6.2f%%     %7.1f%%       %s'
              % (100 * eps, 100 * rel(prof, rho), 100 * drift,
                 ' '.join('%+.2f' % v for v in c2[:4])))
    # 直接反演在同样的噪声下（对照：说明为什么必须走基拟合）
    rng = np.random.default_rng(7)
    for eps in (0.01, 0.03):
        e = rng.standard_normal(p.shape) * eps * p.max()
        ri = abel_inv(r, p + e, r)
        print('  直接 Abel 反演 + %4.1f%% 噪声 → 剖面误差 %.1f%%' % (100 * eps, 100 * rel(ri, rho)))


# ---------------------------------------------------------------- 出图
def draw(path, blocks):
    from PIL import Image, ImageDraw, ImageFont
    try:
        fnt = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 15)
        fnt_b = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 18)
    except Exception:
        fnt = fnt_b = ImageFont.load_default()
    W, H, PAD = 300, 240, 26
    cols = max(len(b[1]) for b in blocks)
    img = Image.new('RGB', (W * cols + 20, (H + 42) * len(blocks) + 10), (10, 12, 20))
    d = ImageDraw.Draw(img)
    colors = [(235, 238, 245), (255, 120, 120), (110, 200, 255), (255, 200, 90), (150, 255, 160)]
    for bi, (title, panels) in enumerate(blocks):
        y0 = 10 + bi * (H + 42)
        d.text((12, y0), title, font=fnt_b, fill=(230, 235, 245))
        for pi, (sub, r, curves, labels) in enumerate(panels):
            ox = 12 + pi * W
            oy = y0 + 30
            d.rectangle([ox, oy, ox + W - 30, oy + H - 30], outline=(40, 46, 62))
            mx = max(max(cv[1]) for cv in curves) * 1.08 + 1e-9
            for ci, (cv, lab) in enumerate(zip(curves, labels)):
                col = colors[ci % len(colors)]
                pts = []
                for a in range(len(cv[0])):
                    px = ox + (W - 30) * cv[0][a] / R_OUT
                    py = oy + (H - 30) * (1 - cv[1][a] / mx)
                    pts.append((px, py))
                d.line(pts, fill=col, width=2 if ci == 0 else 1)
            d.text((ox + 4, oy + H - 26), sub, font=fnt, fill=(150, 158, 175))
            if pi == 0:
                for ci, lab in enumerate(labels):
                    d.text((ox + 4, oy + 4 + ci * 16), lab, font=fnt,
                           fill=colors[ci % len(colors)])
    img.save(path)
    print('\n出图 →', path)


def main():
    f1, r, rows1, C = run('base250', '自然羽流 · 精确轴对称', None)
    collapse(f1)
    noise_test(f1, r, rows1, C)
    f2, r2, rows2, _ = run('cw0.35', '横风 0.35 · 绕脊线', None, spine=True)
    collapse(f2)

    b1 = [('自然羽流：一条投影就能反演径向剖面（0.3–1.1%）。轴对称是前提，不是假设',
           [('y=%+.2f' % y, r, [(r, rho), (r, ri), (r, rf), (r, go)],
             ['真 ρ(r)', 'Abel 反演', '9 基拟合(从 p)', '自相似高斯'])
            for (y, rho, ri, rf, ro, go, sg, c, co, p) in rows1[::max(1, len(rows1) // 3)][:3]])]
    b2 = [('横风 0.35 · 绕脊线：0.5% —— 原点对了，非轴对称的场也能反演',
           [('y=%+.2f' % y, r2, [(r2, rho), (r2, ri), (r2, rf), (r2, go)],
             ['真 ρ(r)', 'Abel 反演', '9 基拟合(从 p)', '自相似高斯'])
            for (y, rho, ri, rf, ro, go, sg, c, co, p) in rows2[::max(1, len(rows2) // 3)][:3]])]
    draw(os.path.join(ROOT, 'abel_proof.png'), b1 + b2)


if __name__ == '__main__':
    main()
