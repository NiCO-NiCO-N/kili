"""八个预设「长得有多不一样」—— 给「变化太少」一个数字。

用户的原话：「特效不像魔法，而且变化太少」。
「不像魔法」可以拆成五条代理量（见 PLAN_magic.md §5），但「变化太少」
必须先有度量，否则改完只能靠感觉判断有没有变好。

这个工具把每个墨迹**按当前模型的低频形状**体素化（32³），然后算两两距离：

  1. 形状距离  d = 1 − <f_a, f_b> / (|f_a||f_b|)，场先按自身 L2 归一
  2. 尺度距离  d_s —— 先把两个场按各自密度加权半径缩放到同一尺度，再比
     （区分「只是大小不同」和「形状真的不同」）
  3. 球距离    d_ball —— 与「一个纯球壳」的距离
     这是最直接的一问：**这个预设是不是只是一个球？**

低频近似只保留：3 个同心高斯壳（半径/宽度/权重来自 Abel 峰）+ 角向谱
（墨迹平面内的 m=1…16 阶复系数，映射到 3D 的方位角 θ=atan2(z,x)）。
**故意忽略** DCT 剖面、极向带、各向异性、柱模式、脊线 —— 这些都是
「同心壳」的变体，忽略它们只会让距离更小，也就是让「变化少」的结论更保守。

用法：python tools/variety.py
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ink_prof as ip                                     # noqa: E402
import delta_probe as dp                                  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

N = 32


def stroke_pts(strokes):
    P = np.concatenate([np.asarray(s, float) for s in strokes], axis=0)
    sw = ip.stroke_weights(strokes)
    Wv = np.concatenate([w for _, w, _ in sw])
    return P, Wv


def spectrum(strokes, M=16):
    """墨迹平面内的角向谱。与 measureInk 同一件事：Σ w·e^{−imθ} 归一。
    3D 里 θ_ink 被当成方位角 atan2(z,x) 用 —— 所以这条谱就是「绕轴怎么分布」。"""
    P, W = stroke_pts(strokes)
    c = (P * W[:, None]).sum(0) / W.sum()
    th = np.arctan2(P[:, 1] - c[1], P[:, 0] - c[0])
    A = np.zeros(M + 1)
    Ph = np.zeros(M + 1)
    for m in range(1, M + 1):
        z = (W * np.exp(-1j * m * th)).sum() / W.sum()
        A[m] = abs(z)
        Ph[m] = np.angle(z)
    # 归一：让「一圈均匀」= 0，「一根辐条」≈ 0.5（与 measureInk 的感知一致）
    n = max(A[1:].max(), 1e-9)
    return A / n, Ph


def shells(strokes):
    """当前实装的近似：Abel 峰当壳；实心（径向离散大）走旧三层公式。"""
    P, W = stroke_pts(strokes)
    c = (P * W[:, None]).sum(0) / W.sum()
    r = np.linalg.norm(P - c, axis=1)
    rmean = (W * r).sum() / W.sum()
    rstd = math.sqrt(max(0.0, (W * r * r).sum() / W.sum() - rmean ** 2))
    nSt = len(strokes)

    if rstd / max(rmean, 1e-9) > 0.25:                    # 实心：旧公式 + 填满
        rho0 = min(0.80, max(0.15, rmean * 1.05))
        spread = min(0.40, max(0.10, 0.10 + rstd * 0.85))
        rhos = [rho0 + i * spread for i in range(3)]
        return rhos, [0.052, 0.045, 0.038], [1.0, 0.78, 0.55], 0.85

    pk = ip.peaks_of(*dp.profile(strokes), thr=0.10)[:clamp_i(nSt, 1, 3)]
    if not pk:
        rho0 = min(0.80, max(0.15, rmean * 1.05))
        return [rho0, rho0 + 0.2, rho0 + 0.4], [0.052, 0.045, 0.038], [1, 0.78, 0.55], 0.0
    keep = pk[-3:]
    amax = max(k[2] for k in keep)
    rhos = [k[0] for k in keep]
    wids = [max(0.010, k[1] / 0.7165) for k in keep]
    wgts = [k[2] / amax for k in keep]
    return rhos, wids, wgts, 0.0


def clamp_i(v, a, b):
    return max(a, min(b, int(v)))


def voxel(strokes, n=N, scale=1.0):
    """低频场：Σ_b w_b·exp(−1.35·((r−ρ_b)/w_b)²) · ang(θ)。
    ang = max(1 + Σ A_m cos(mθ + P_m), 0)，与 shader 的 ang 同构。
    scale > 1 时采样坐标被放大 ⇒ 画面里的场缩小（用于尺度对齐）。"""
    A, Ph = spectrum(strokes)
    rhos, wids, wgts, fill = shells(strokes)

    g = np.linspace(-1.05, 1.05, n) * scale
    X, Y, Z = np.meshgrid(g, g, g, indexing='ij')
    # 墨迹是 z=0 平面上的；3D 方位角绕 y 轴
    r = np.sqrt(X * X + Y * Y + Z * Z)
    th = np.arctan2(Z, X)
    ang = np.ones_like(r)
    for m in range(1, 17):
        ang += A[m] * np.cos(m * th + Ph[m])
    ang = np.maximum(ang, 0.0) ** 2

    f = np.zeros_like(r)
    for rho, wid, wgt in zip(rhos, wids, wgts):
        x = (r - rho) / max(wid, 1e-3)
        f += wgt * np.exp(-x * x * 1.35)
    f = f * ang
    if fill > 0:
        f = np.where(r < rhos[0], f + fill, f)
    return f, r


def dist(a, b):
    na, nb = np.linalg.norm(a), np.linalg.norm(b)
    if na < 1e-12 or nb < 1e-12:
        return 1.0
    return float(1.0 - float((a.ravel() @ b.ravel()) / (na * nb)))


def rms_radius(f, r):
    w = np.maximum(f, 0.0)
    s = w.sum()
    return float(math.sqrt(max((w * r * r).sum() / max(s, 1e-12), 0.0)))


def main():
    ink = json.load(open(os.path.join(HERE, '_ink.json'), encoding='utf-8'))
    names = list(ink.keys())

    fields, radii = {}, {}
    for k in names:
        f, r = voxel(ink[k])
        fields[k] = f / max(np.linalg.norm(f), 1e-12)
        radii[k] = r

    # 尺度对齐：按各自「密度加权半径」缩放回 0.65，再体素化一次。
    # 不做这一步，两个半径不同的薄壳在体素空间里几乎不重叠 ⇒ 距离一律 ≈1，
    # 量到的是「大小不同」而不是「形状不同」（第一版就是这么错的）。
    ali = {}
    for k in names:
        f, r = voxel(ink[k])
        r0 = rms_radius(f, r)
        sc = r0 / 0.65
        fa, _ = voxel(ink[k], scale=sc)
        ali[k] = fa / max(np.linalg.norm(fa), 1e-12)

    print('=== 与「一个纯球壳」的距离（尺度对齐后）===')
    _, rr = voxel(ink[names[0]])
    ball = np.exp(-((rr - 0.60) / 0.08) ** 2)
    ball /= np.linalg.norm(ball)
    for k in names:
        d = dist(ali[k], ball)
        print('  %-4s  d_ball %.3f  %s' % (k, d, '← 就是个球' if d < 0.15 else ''))

    print('\n=== 两两形状距离 ===')
    print('  原始（含尺度差异）：')
    print('  ' + rows(names, fields))
    print('  尺度对齐后（纯形状）：')
    print('  ' + rows(names, ali))

    v = np.array([dist(ali[a], ali[b]) for i, a in enumerate(names)
                  for b in names[i + 1:]])
    print('\n=== 判据 ===')
    print('  对齐后两两距离：均值 %.3f  中位 %.3f  最小 %.3f  最大 %.3f'
          % (v.mean(), np.median(v), v.min(), v.max()))
    print('  距离 < 0.08 的对数：%d/%d = %.0f%%（这些对是同一个形状）'
          % ((v < 0.08).sum(), len(v), 100 * (v < 0.08).mean()))
    print('  结论：' + (
        '几何本身高度共线 —— 八个预设确实是同一类形状。'
        if v.mean() < 0.25 else
        '**几何已经分得开**，画面却看着一样 ⇒ 抹平发生在着色/构图，不在几何。'))


def rows(names, fs):
    out = ''
    for i, a in enumerate(names):
        out += '%-5s ' % a
        for j, b in enumerate(names):
            out += '%-7.3f' % (dist(fs[a], fs[b]) if i != j else 0.0)
        if i < len(names) - 1:
            out += '\n  '
    return out


if __name__ == '__main__':
    main()
