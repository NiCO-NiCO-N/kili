"""弯曲射流：真 3D 数据指出的第一个新原语。

横风下的羽流不是「线性剪切」也不是「直射流」——它的轴是一条曲线，
速度沿切线。P4 的 shear 是 `vx += s·y`（沿高度线性增加的水平速度），
那描述的是**平行剪切流**，不是**弯曲的射流**：前者速度场处处平行于 x，
后者的速度方向随高度旋转，而且中心线会偏移。

这里只回答一个问题：加一列弯曲射流，横风场的误差降多少。
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__))))

from flowbasis_test import PTS, M, flat, lstsq, rel, col_jet, col_vortex_fl, col_src, col_ring, col_shear
from fluid3d_eval import Field
from fluid3d_fit import sample_vec


def _clamp(v, a=0.0, b=1.0):
    return a if v < a else (b if v > b else v)


def col_bent(sr, spread, p, bend, ytop=1.10):
    """弯曲射流：轴 x_c(y) = bend·u²，速度沿切线，剖面跟着轴走。

    bend 是顶端的总偏移量（以域宽为单位）。bend=0 时退化成直射流 ——
    所以它不会让自然场变差（最小二乘会给 0 系数）。
    """
    out = []
    for (x, y, z) in PTS:
        u = _clamp(y / ytop)
        xc = bend * u * u
        dx = x - xc
        rc2 = dx * dx + z * z
        s = sr * (1.0 + spread * u)
        a = math.exp(-rc2 / (s * s)) * max(0.0, 1.0 - u) ** p
        dxc = 2.0 * bend * u / ytop          # d(x_c)/dy，切线的水平分量
        n = math.sqrt(1.0 + dxc * dxc)
        out.append((a * dxc / n, a / n, 0.0))
    return out


def fit(cols, y):
    c = lstsq([flat(k) for k in cols], y)
    out = [0.0] * len(y)
    for j, k in enumerate(cols):
        if c[j] != 0.0:
            fk = flat(k)
            for i in range(len(out)):
                out[i] += c[j] * fk[i]
    fitv = [(out[3 * i], out[3 * i + 1], out[3 * i + 2]) for i in range(M)]
    tgt = [(y[3 * i], y[3 * i + 1], y[3 * i + 2]) for i in range(M)]
    return rel(tgt, fitv), c


def base_cols(jet=(0.22, 0.0, 'cone'), swirl=(0.40, 0.4), ring=(0.40, 0.55, 0.42), src=0.75):
    return [col_jet(jet[0], jet[1], mode=jet[2]), col_vortex_fl(*swirl),
            col_src(src), col_ring(*ring), col_shear('x')]


def main():
    names = sys.argv[1:] or ['_c_0_0', '_c_0.15_0', '_c_0.35_0']
    BENDS = [0.0, 0.15, 0.30, 0.50, 0.80]
    for nm in names:
        f = Field('_shots/%s.bin' % nm)
        y = flat(sample_vec(f, PTS))
        cols = base_cols()
        e0, c0 = fit(cols, y)
        best = (1e9, None, None)
        for b in BENDS:
            for sr, sp in ((0.26, 0.4), (0.40, 0.8)):
                e, c = fit(cols + [col_bent(sr, sp, 0.7, b)], y)
                if e < best[0]:
                    best = (e, c, (sr, sp, b))
        print('%-12s  5 列 %6.2f%%  +弯曲射流 %6.2f%%  (−%.1fpp)  bend=%.2f sr=%.2f sp=%.1f  c_bent=%+.2f'
              % (nm, 100 * e0, 100 * best[0], 100 * (e0 - best[0]),
                 best[2][2], best[2][0], best[2][1], best[1][-1]))


if __name__ == '__main__':
    main()
