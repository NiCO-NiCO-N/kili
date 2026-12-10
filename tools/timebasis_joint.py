"""
时间基 第二轮：既然 A（现状两段）和 E（加窗切比雪夫）强项互补，就直接测联合。

第一轮（timebasis_test.py）的三个结论：
  1. PLAN 里照字面写的 4 项（exp / t·exp / smoothstep / sin·exp）实测 36.9%，
     **比现状还差**。原因是：exp(−t/τ) 在 t=0 是 1（点火前场必须是 0），
     而唯一的振荡列 sin 相位锁死在 0、又不能取负系数 —— 于是「1+cos」型的
     脉动根本拼不出来（脉动 50.95%）。
  2. DCT8（cos(πk s)）在 s=0 处每一列都是 1，非负系数下 fit(0) 必然 > 0，
     与「点火前为 0」直接冲突（实测 fit(0) = −0.25 … +0.65 乱跳）。不是基不完备，
     是**基和端点约束不匹配**。
  3. 加窗 DCT（s(1−s)·T_k）两端自动为 0，烟 0.14%、脉动 25%、双峰 24%，
     而现状在这两项是 49.6% / 41.4%。**互补**——和径向「3 高斯 + DCT8」同构。

这轮测：
  F  A + E(8)     —— 扩基（legacy 当一列，E 补残差）
  G  F 的细化     —— 以 A 的最优 (σ,L,F) 为中心局部重优化
  H  A + sin窗    —— 窗换成 sin(πs)（峰在中间、更平，对宽平台友好）
  I  A + E(12)
  J  允许负系数（末尾 max(0,·) 夹掉）—— 测「非负约束」本身值多少误差
"""
import math
import time
from timebasis_test import (S, N, dot, norm, solve, lstsq_nn, combine, rel_err,
                            TARGETS, EVENTS, fit_legacy, cheb_cols, norm_peak)


def lstsq_free(cols, b):
    """无约束最小二乘（带 1e-9 岭）。"""
    A = [[dot(cols[i], cols[j]) for j in range(len(cols))] for i in range(len(cols))]
    for k in range(len(A)):
        if A[k][k] > 0:
            A[k][k] *= 1.0 + 1e-9
    rhs = [dot(c, b) for c in cols]
    return solve(A, rhs) or [0.0] * len(cols)


def legacy_col(sig, L, F):
    return [(1.0 - math.exp(-sig * s)) * (1.0 if s <= L else max(0.0, 1.0 - (s - L) / F))
            for s in S]


def win_cols(n, kind):
    """加窗切比雪夫。kind='par' → s(1−s)；'sin' → sin(πs)。"""
    cols = []
    for k in range(n):
        col = []
        for s in S:
            x = 2.0 * s - 1.0
            tk = math.cos(k * math.acos(max(-1.0, min(1.0, x))))
            w = s * (1.0 - s) if kind == 'par' else math.sin(math.pi * s)
            col.append(w * tk)
        cols.append(col)
    return cols


def fit_joint(t, n=8, kind='par', refine=False, free=False):
    """A 的最优列 + 窗基。refine 时在 (σ,L,F) 邻域重搜。"""
    eA, pA = fit_legacy(t)
    sig, L, F, _ = pA
    best = (9e9, None)

    def eval_at(sig, L, F):
        cols = [legacy_col(sig, L, F)] + win_cols(n, kind)
        c = lstsq_free(cols, t) if free else lstsq_nn(cols, t)
        if c is None:
            return 9e9, None
        fit = combine(cols, c)
        if free:
            fit = [max(0.0, v) for v in fit]
        return rel_err(t, fit), c

    e, c = eval_at(sig, L, F)
    best = (e, (sig, L, F, c))

    if refine:
        for _ in range(3):
            sig0, L0, F0, _ = best[1]
            for ks in (0.75, 1.0, 1.33):
                for kL in (-0.06, -0.03, 0.0, 0.03, 0.06):
                    for kF in (0.6, 1.0, 1.6):
                        L2 = max(0.02, min(0.97, L0 + kL))
                        F2 = max(0.02, min(0.98 - L2, F0 * kF))
                        e2, c2 = eval_at(sig0 * ks, L2, F2)
                        if e2 < best[0]:
                            best = (e2, (sig0 * ks, L2, F2, c2))
    return best


def main():
    names = list(TARGETS.keys())
    t0 = time.time()
    res = {}
    for k in names:
        t = TARGETS[k]()
        res[('A', k)] = fit_legacy(t)[0]
        res[('F', k)] = fit_joint(t, 8, 'par', False)[0]
        res[('H', k)] = fit_joint(t, 8, 'sin', False)[0]
        res[('I', k)] = fit_joint(t, 12, 'par', False)[0]
        res[('J', k)] = fit_joint(t, 8, 'par', False, free=True)[0]

    label = {'A': 'A 现状', 'F': 'F A+E8', 'H': 'H A+sin窗8', 'I': 'I A+E12', 'J': 'J A+E8(无约束)'}
    order = 'AFHIJ'

    print('=' * 76)
    print('时间基第二轮：联合扩基（s ∈ [0,1]，256 点）')
    print('=' * 76)
    print('\n%-12s' % '目标' + ''.join('%13s' % label[x] for x in order))
    for k in names:
        print('%-12s' % k + ''.join('%12.2f%%' % (100 * res[(x, k)]) for x in order))
    print('%-12s' % '事件平均' + ''.join(
        '%12.2f%%' % (100 * sum(res[(x, k)] for k in EVENTS) / len(EVENTS)) for x in order))
    print('%-12s' % '事件极差pp' + ''.join(
        '%13.1f' % (100 * (max(res[(x, k)] for k in EVENTS) - min(res[(x, k)] for k in EVENTS)))
        for x in order))
    print('%-12s' % '全体平均' + ''.join(
        '%12.2f%%' % (100 * sum(res[(x, k)] for k in names) / len(names)) for x in order))
    print('\n耗时 %.1fs' % (time.time() - t0))

    # 细化：看局部重优化还能榨多少
    print('\n局部细化（以 A 的最优 σ/L/F 为中心重搜）:')
    for k in ('火焰', '爆炸', '脉动', '双峰', '余烬'):
        t = TARGETS[k]()
        e0, p0 = fit_joint(t, 8, 'par', False)
        e1, p1 = fit_joint(t, 8, 'par', True)
        print('  %-4s  %6.2f%% → %6.2f%%   σ=%.1f L=%.2f F=%.2f  c=%s'
              % (k, 100 * e0, 100 * e1, p1[0], p1[1], p1[2],
                 ' '.join('%.2f' % v for v in p1[3])))

    # 端点：加窗基在 s=0 处为 0，legacy 也为 0 ⇒ 联合后 fit(0)=0 是结构保证
    print('\n端点检查（联合基，s=0 / s=1 处包络）:')
    for k in names:
        t = TARGETS[k]()
        e, p = fit_joint(t, 8, 'par', False)
        cols = [legacy_col(p[0], p[1], p[2])] + win_cols(8, 'par')
        fit = combine(cols, p[3])
        print('  %-6s fit(0)=%.4f  fit(1)=%.4f  min=%.4f  max=%.3f'
              % (k, fit[0], fit[-1], min(fit), max(fit)))


if __name__ == '__main__':
    main()
