"""脊线之后还剩什么：把速度拆成「绕脊线的 θ 模态」。

`spine_fit.py` 的结果：横风场 93.50% → 绕脊线 76.93% → 加局部系倾斜 69.43%。
但 u（水平分量，占目标能量 46%）在所有配置里误差都接近 100%。
这说明残差的大头不是「原点错」，而是**某一类结构基里根本没有**。

这个脚本回答「是哪一类」：绕脊线做 θ 的 DFT，看 u_r / u_y / u_θ 各自
是 m=0（轴对称，射流/源/环流都能表达）还是 m≥1（偶极/四极，基里没有）。

如果 u_r 是 m=1 主导 —— 那它就是「羽流被吹歪后，两侧的卷吸不对称」，
不是加一列常数或挪原点能解决的，需要一条 m=1 的列（或直接承认它属于湍流地板）。
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__))))

from fluid3d_eval import Field
from spine_fit import bands, polyfit, polyfn, peak_of

NT = 32
NR = (0.12, 0.22, 0.32, 0.44)
NY = 24


def cyl_about(f, r, th, y, sx, sz):
    """绕 (sx, sz) 的柱坐标速度分量 (v_r, v_y, v_θ)。"""
    x, z = sx + r * math.cos(th), sz + r * math.sin(th)
    ux = f.at(f.u, x, y, z)
    vy = f.at(f.v, x, y, z)
    wz = f.at(f.w, x, y, z)
    ct, st = math.cos(th), math.sin(th)
    return ux * ct + wz * st, vy, -ux * st + wz * ct


def modes(f, spine, cut, nmax=4):
    acc = {}     # (comp, m) -> energy
    tot = {}
    for comp in ('r', 'y', 't'):
        tot[comp] = 0.0
    for jy in range(NY):
        y = -0.85 + 1.7 * jy / (NY - 1.0)
        sx, sz = spine(y)
        for r in NR:
            vals = {'r': [], 'y': [], 't': []}
            for q in range(NT):
                th = 2 * math.pi * q / NT
                vr, vy, vt = cyl_about(f, r, th, y, sx, sz)
                vals['r'].append(vr)
                vals['y'].append(vy)
                vals['t'].append(vt)
            # 只统计有信号的带（用速度模长当门限）
            amp = math.sqrt(sum(a * a for a in vals['y']) / NT)
            if amp < cut:
                continue
            for comp in ('r', 'y', 't'):
                v = vals[comp]
                m0 = sum(v) / NT
                acc[(comp, 0)] = acc.get((comp, 0), 0.0) + m0 * m0
                tot[comp] += m0 * m0
                for m in range(1, nmax + 1):
                    re = im = 0.0
                    for q in range(NT):
                        a = 2 * math.pi * m * q / NT
                        re += v[q] * math.cos(a)
                        im -= v[q] * math.sin(a)
                    e = (re * re + im * im) * (2.0 / NT) ** 2
                    acc[(comp, m)] = acc.get((comp, m), 0.0) + e
                    tot[comp] += e
    return acc, tot


def main():
    names = sys.argv[1:] or ['_c_0.15_0', '_c_0_0']
    for nm in names:
        f = Field('_shots/%s.bin' % nm)
        cut = peak_of(f) * 0.08
        bs = bands(f, cut, nb=10)
        cx = polyfit(bs, 2, 1)
        cz = polyfit(bs, 2, 2)
        sp = polyfn(cx, cz)
        # 门限用速度 rms 的一个小比例，避免大片静止区把比例稀释
        vm = 0.0
        for j in range(0, f.N, 3):
            for i in range(0, f.N, 3):
                for k in range(0, f.N, 3):
                    b = (j * f.N + i) * f.N + k
                    vm += f.u[b] ** 2 + f.v[b] ** 2 + f.w[b] ** 2
        n = len(range(0, f.N, 3)) ** 3
        vcut = math.sqrt(vm / n) * 0.10
        acc, tot = modes(f, sp, vcut)
        print('=== %s  绕脊线，速度 rms 门限 %.4f' % (nm, vcut))
        print('    %-4s %8s %8s %8s %8s    m=0 占' % ('分量', 'm0', 'm1', 'm2', 'm3'))
        for comp, label in (('r', 'u_r'), ('y', 'u_y'), ('t', 'u_θ')):
            t = tot[comp] or 1.0
            row = [100 * acc.get((comp, m), 0.0) / t for m in range(4)]
            print('    %-4s %7.1f%% %7.1f%% %7.1f%% %7.1f%%    %.0f%%'
                  % (label, row[0], row[1], row[2], row[3], row[0]))
        print()


if __name__ == '__main__':
    main()
