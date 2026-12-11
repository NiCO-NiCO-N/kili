"""横流那一列值多少：u_r 是 m=1 偶极，那就给它一条偶极列。

`spine_modes.py` 的结论：绕脊线后 u_y 是 89% m=0（能拟合），
u_r 是 85.7% m=1 —— 纯偶极。而六旋钮基里每一列关于轴都是 m=0，
所以 u（占目标能量 46%）在任何配置下误差都接近 100%，怎么挪原点都没用。

偶极最省的表达就是**一条带包络的横流**：
    v = x̂ · exp(−rc²/s²) · (1−u)^p
它的径向分量正是 A·cosθ·env —— 和实测的 m=1 同形。

这个脚本单独量 u 这一分量：只拟合 u，扫横流宽度 s 与纵剖面 p，
看残差能降到多少、最优宽度与射流宽度差多少。
如果最优 s 明显大于射流宽度，那就说明「横流不是射流带的」，
必须是**独立的一列**（自己的包络），不能复用射流那条。
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__))))

from flowbasis_test import PTS, flat, lstsq, rel
from fluid3d_eval import Field
from fluid3d_fit import sample_vec
from spine_fit import bands, polyfit, polyfn, peak_of

YT = 1.10


def env_col(s, p, spine, comp):
    """v = comp · exp(−rc²/s²) · (1−u)^p，rc/u 都相对脊线。"""
    out = []
    for (x, y, z) in PTS:
        sx, sz = spine(y)
        rc2 = (x - sx) ** 2 + (z - sz) ** 2
        u = max(0.0, min(1.0, y / YT))
        a = math.exp(-rc2 / (s * s)) * (1.0 - u) ** p
        out.append((a, 0.0, 0.0) if comp == 'x' else (0.0, a, 0.0))
    return out


def fit_comp(f, spine, comp):
    v3 = sample_vec(f, PTS)
    d = 0 if comp == 'x' else 1
    tgt = [v[d] for v in v3]
    nt = math.sqrt(sum(t * t for t in tgt)) or 1.0
    best = (9.9, None)
    for s in (0.20, 0.28, 0.36, 0.45, 0.55, 0.68, 0.82, 0.98):
        for p in (0.0, 0.4, 0.8, 1.4, 2.2):
            col = [c[d] for c in env_col(s, p, spine, comp)]
            cc = sum(a * b for a, b in zip(col, tgt)) / max(sum(a * a for a in col), 1e-12)
            res = math.sqrt(sum((t - cc * a) ** 2 for t, a in zip(tgt, col))) / nt
            if res < best[0]:
                best = (res, (s, p, cc))
    return best, nt


def main():
    names = sys.argv[1:] or ['_c_0.15_0', '_c_0_0']
    for nm in names:
        f = Field('_shots/%s.bin' % nm)
        cut = peak_of(f) * 0.08
        bs = bands(f, cut, nb=10)
        sp = polyfn(polyfit(bs, 2, 1), polyfit(bs, 2, 2))
        print('=== %s' % nm)
        for comp, label in (('x', 'u_x（横流）'), ('y', 'u_y（射流）')):
            (res, par), nt = fit_comp(f, sp, comp)
            print('    %-12s 单列最优残差 %6.2f%%   s=%.2f p=%.1f  系数 %+.3f   |目标|=%.3f'
                  % (label, 100 * res, par[0], par[1], par[2], nt))
        print()


if __name__ == '__main__':
    main()
