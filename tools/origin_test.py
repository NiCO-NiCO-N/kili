"""原点诊断：横风场的 m1=45.9% 是「基不够」还是「原点错了」？

上一轮（P4.5）的结论是：横风 0.15 让 m1 从 0% 跳到 45.9%，3D 直接拟合 93.50%、
轴对称后 58.99%（差 34.5pp），加列救不回来（93.17%，Σ|c|=2.4）。
当时的判断是「柱坐标的原点选在轴上，而场偏心了」。

这个脚本直接把那句话量出来，三个数：

  1. 密度重心：整体一个点 + 分高度带各一个点（连起来就是脊线）
  2. 绕轴 (0,0) 的 θ 模态 —— 已知 m1≈45.9%，复现
  3. 绕脊线 / 绕整体重心的 θ 模态

判据很硬：如果绕脊线时 m1 掉回 0 附近，那结论就不是「要换坐标系」，
而是「原点该跟着场走」——代价从「重新设计一套柱坐标基」降到
「每个高度求 2 个数（一条脊线）」，这在 shader 里就是一个 vec2 数组。

反过来，如果 m1 不降，那说明场不是「整根柱子被吹歪」，而是
「同一高度上就有 m=1 结构」（比如涡脱落），原点怎么挪都没用。
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__))))

from fluid3d_eval import Field

NT, NY, NR = 64, 40, 14
R0, R1 = 0.06, 0.62
Y0, Y1 = -0.9, 0.9


def peak_of(f):
    p = 0.0
    for b in range(0, f.N ** 3, 7):
        if f.d[b] > p:
            p = f.d[b]
    return p


def centroid(f, cut, ylo=-9.0, yhi=9.0):
    """密度加权重心（只统计有信号的格子）。"""
    N, H, B = f.N, f.H, f.BOX
    sx = sz = sw = 0.0
    for j in range(N):
        y = -B + j * H
        if y < ylo or y > yhi:
            continue
        for i in range(N):
            x = -B + i * H
            base = (j * N + i) * N
            for k in range(N):
                d = f.d[base + k]
                if d <= cut:
                    continue
                sx += d * x
                sz += d * (-B + k * H)
                sw += d
    if sw <= 0.0:
        return None
    return sx / sw, sz / sw


def modal_off(f, oxf, ozf, cut, ntheta=NT, ny=NY, nr=NR):
    """绕「随高度变化的轴」(oxf(y), ozf(y)) 的 θ 模态能量。"""
    em = [0.0] * 9
    tot = 0.0
    for jy in range(ny):
        y = Y0 + (Y1 - Y0) * jy / (ny - 1.0)
        ox, oz = oxf(y), ozf(y)
        for ir in range(1, nr):
            r = R0 + (R1 - R0) * ir / (nr - 1.0)
            vals = [f.at(f.d, ox + r * math.cos(2 * math.pi * q / ntheta), y,
                         oz + r * math.sin(2 * math.pi * q / ntheta))
                    for q in range(ntheta)]
            m0 = sum(vals) / ntheta
            if m0 < cut:
                continue
            for m in range(1, 9):
                re = im = 0.0
                for q in range(ntheta):
                    a = 2 * math.pi * m * q / ntheta
                    re += vals[q] * math.cos(a)
                    im -= vals[q] * math.sin(a)
                # 单边幅度：|c_m|^2，m0 项按 (2/ntheta)^2 归一后可直接比
                em[m] += (re * re + im * im) * (2.0 / ntheta) ** 2
            em[0] += m0 * m0
            tot += m0 * m0
    return em, tot


def show(tag, em, tot):
    s = sum(em)
    print('  %-22s m0=%5.1f%% m1=%5.1f%% m2=%5.1f%% m3=%5.1f%%  |m>=1|/tot=%5.1f%%'
          % (tag, 100 * em[0] / tot, 100 * em[1] / tot, 100 * em[2] / tot,
             100 * em[3] / tot, 100 * (s - em[0]) / tot))


def main():
    names = sys.argv[1:] or ['_c_0.15_0', '_c_0_0']
    for nm in names:
        f = Field('_shots/%s.bin' % nm)
        cut = peak_of(f) * 0.08
        print('=== %s  N=%d BOX=%.2f' % (nm, f.N, f.BOX))

        # 1) 重心与脊线
        g = centroid(f, cut)
        print('  整体重心  x=%+.3f z=%+.3f' % g)
        bands = 8
        line = []
        for bi in range(bands):
            lo = -0.9 + 1.8 * bi / bands
            hi = -0.9 + 1.8 * (bi + 1) / bands
            c = centroid(f, cut, lo, hi)
            line.append(c)
            if c is None:
                print('    y[%+.2f,%+.2f] 无信号' % (lo, hi))
            else:
                print('    y[%+.2f,%+.2f] x=%+.3f z=%+.3f' % (lo, hi, c[0], c[1]))

        # 2) 绕轴
        em, tot = modal_off(f, lambda y: 0.0, lambda y: 0.0, cut)
        show('绕轴 (0,0)', em, tot)

        # 3) 绕整体重心（常数偏移）
        em, tot = modal_off(f, lambda y: g[0], lambda y: g[1], cut)
        show('绕整体重心', em, tot)

        # 4) 绕脊线（分高度带重心，线性插值）
        ys, xs, zs = [], [], []
        for bi, c in enumerate(line):
            if c is None:
                continue
            ys.append(-0.9 + 1.8 * (bi + 0.5) / bands)
            xs.append(c[0])
            zs.append(c[1])

        def interp(vals):
            def fn(y):
                if not ys:
                    return 0.0
                if y <= ys[0]:
                    return vals[0]
                if y >= ys[-1]:
                    return vals[-1]
                for t in range(len(ys) - 1):
                    if ys[t] <= y <= ys[t + 1]:
                        w = (y - ys[t]) / (ys[t + 1] - ys[t])
                        return vals[t] * (1 - w) + vals[t + 1] * w
                return vals[-1]
            return fn

        em, tot = modal_off(f, interp(xs), interp(zs), cut)
        show('绕脊线', em, tot)

        # 5) 常数偏移扫描：确认存在真正的最小值，而不是「挪一点就好」
        print('  常数偏移扫描（沿 x）：')
        best = (1e9, 0.0)
        for s in range(0, 11):
            ox = 0.05 * s
            em, tot = modal_off(f, lambda y, ox=ox: ox, lambda y: 0.0, cut)
            frac = (sum(em) - em[0]) / tot
            if frac < best[0]:
                best = (frac, ox)
            print('    ox=%+.2f  m1=%5.1f%%  |m>=1|=%5.1f%%' % (ox, 100 * em[1] / tot, 100 * frac))
        print('  最小 |m>=1| = %.1f%% @ ox=%+.2f' % (100 * best[0], best[1]))
        print()


if __name__ == '__main__':
    main()
