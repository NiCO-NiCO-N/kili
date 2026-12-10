"""真 3D 场 → 六旋钮基拟合。

两个数最重要：
  1. 3D 场直接拟合的误差（不压成旋转体）
  2. 同一个场先沿 θ 平均、再拟合的误差（= P4 的 62.70% 那条路）

如果两者差不多，说明「把 3D 压成旋转体」不是误差的主要来源；
如果差很多，说明轴对称假设本身就是最大的误差项。
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__))))

from flowbasis_test import PTS, flat, rel, lstsq
from flowtune import tune
from fluid3d_eval import Field


def sample_vec(f, pts):
    out = []
    for (x, y, z) in pts:
        out.append((f.at(f.u, x, y, z), f.at(f.v, x, y, z), f.at(f.w, x, y, z)))
    return out


def axisym_vec(f, pts, ntheta=32):
    """沿 θ 平均后的旋转体：v = (v_r(r,y)·x/r, v_y(r,y), v_r·z/r)。"""
    out = []
    for (x, y, z) in pts:
        r = math.hypot(x, z)
        th = math.atan2(z, x)
        ar = ay = 0.0
        for q in range(ntheta):
            a = 2 * math.pi * q / ntheta
            vr, vy, _ = f.cyl(r, a, y)
            ar += vr; ay += vy
        ar /= ntheta; ay /= ntheta
        if r > 1e-6:
            out.append((ar * x / r, ay, ar * z / r))
        else:
            out.append((0.0, ay, 0.0))
    return out


def main():
    names = sys.argv[1:] or ['_c_0_0', '_c_0.15_0', '_c_0.35_0']
    print('%-14s %10s %10s %8s' % ('场', '3D 直接拟合', '轴对称后拟合', '差'))
    for nm in names:
        f = Field('_shots/%s.bin' % nm)
        v3 = sample_vec(f, PTS)
        va = axisym_vec(f, PTS)
        e3, c3, p3 = tune(flat(v3), rounds=2)
        ea, ca, pa = tune(flat(va), rounds=2)
        print('%-14s %9.2f%% %9.2f%% %7.1fpp   jet=%.2f/%.1f/%s swirl=%.2f/%.1f ring=%.2f/%.2f/%.2f src=%.2f'
              % (nm, 100 * e3, 100 * ea, 100 * (e3 - ea),
                 p3['jet'][0], p3['jet'][1], p3['jet'][2],
                 p3['swirl'][0], p3['swirl'][1],
                 p3['ring'][0], p3['ring'][1], p3['ring'][2], p3['src']))


if __name__ == '__main__':
    main()
