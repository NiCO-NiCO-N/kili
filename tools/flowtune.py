"""形状参数该拟合，不该钉死。

6 旋钮在形状参数固定时是 28.8%，但目标的射流宽度是 0.26→0.81，
基里钉的是 0.45→0.99 —— 这个差距不是"项数不够"，是"参数没给"。

做法：坐标下降。每轮只扫一个原语的形状参数，其余固定，解线性系数。
多起点防局部最优（P1 那次 6 维坐标下降就陷过）。
纯标准库。
"""
import math
import sys

sys.path.insert(0, 'tools')
from flowbasis_test import (PTS, M, TARGETS, EVENTS, flat, lstsq, rel,
                            col_jet, col_vortex_fl, col_src, col_ring, col_shear, basis)


def solve5(p, y):
    """p 是一组形状参数，返回 (误差, 系数, 列)。"""
    jr, jsp, jm = p['jet']
    cols = [col_jet(jr, jsp, mode=jm), col_vortex_fl(*p['swirl']), col_src(p['src']),
            col_ring(*p['ring']), col_shear('x')]
    fc = [flat(c) for c in cols]
    c = lstsq(fc, y)
    fit = []
    n = len(fc[0])
    out = [0.0] * n
    for j, col in enumerate(fc):
        if c[j] != 0.0:
            out = [o + c[j] * v for o, v in zip(out, col)]
    fit = [(out[3 * i], out[3 * i + 1], out[3 * i + 2]) for i in range(M)]
    return rel([(y[3 * i], y[3 * i + 1], y[3 * i + 2]) for i in range(M)], fit), c


JET_SR = [0.22, 0.28, 0.34, 0.42, 0.52, 0.62]
JET_SP = [0.0, 0.6, 1.2, 1.8, 2.6, 3.4]
SW_SIG = [0.24, 0.30, 0.38, 0.48, 0.60]
SW_P = [0.15, 0.35, 0.7, 1.2]
RG_R = [0.40, 0.50, 0.60, 0.72, 0.85]
RG_Y = [0.10, 0.30, 0.55]
SRC_S = [0.28, 0.40, 0.55, 0.75]


def tune(y, rounds=3, verbose=False):
    best = {'jet': (0.45, 1.2, 'cone'), 'swirl': (0.40, 0.4),
            'ring': (0.60, 0.30, 0.25), 'src': 0.55}
    e, c = solve5(best, y)
    for rd in range(rounds):
        moved = False
        # jet
        for sr in JET_SR:
            for sp in JET_SP:
                for mode in ('cone', 'lin'):
                    trial = dict(best); trial['jet'] = (sr, sp, mode)
                    e2, c2 = solve5(trial, y)
                    if e2 < e - 1e-5:
                        e, c, best, moved = e2, c2, trial, True
        # swirl
        for sg in SW_SIG:
            for p in SW_P:
                trial = dict(best); trial['swirl'] = (sg, p)
                e2, c2 = solve5(trial, y)
                if e2 < e - 1e-5:
                    e, c, best, moved = e2, c2, trial, True
        # ring
        for R in RG_R:
            for Y in RG_Y:
                for a in (0.20, 0.30, 0.42):
                    trial = dict(best); trial['ring'] = (R, Y, a)
                    e2, c2 = solve5(trial, y)
                    if e2 < e - 1e-5:
                        e, c, best, moved = e2, c2, trial, True
        # src
        for s in SRC_S:
            trial = dict(best); trial['src'] = s
            e2, c2 = solve5(trial, y)
            if e2 < e - 1e-5:
                e, c, best, moved = e2, c2, trial, True
        if verbose:
            print('    round %d  %.2f%%' % (rd + 1, 100 * e))
        if not moved:
            break
    return e, c, best


def main():
    data = {}
    for k, fn in TARGETS.items():
        org, nz = fn()
        data[k] = flat(org)

    print('5 旋钮 + 形状参数自由（坐标下降）:\n')
    ev = []
    for k in TARGETS:
        e, c, p = tune(data[k], rounds=3)
        print('  %-4s %6.2f%%   jet=%.2f/%.1f/%s  swirl=%.2f/%.1f  ring=%.2f/%.2f/%.2f  src=%.2f'
              % (k, 100 * e, p['jet'][0], p['jet'][1], p['jet'][2],
                 p['swirl'][0], p['swirl'][1], p['ring'][0], p['ring'][1], p['ring'][2], p['src']))
        print('        c = ' + '  '.join('%+.2f' % v for v in c) +
              '   L1=%.2f' % sum(abs(v) for v in c))
        if k in EVENTS:
            ev.append(e)
    print('\n  事件平均 %.2f%%   极差 %.1fpp' % (100 * sum(ev) / len(ev), 100 * (max(ev) - min(ev))))


if __name__ == '__main__':
    main()
