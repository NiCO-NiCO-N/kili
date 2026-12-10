"""
径向基的完备性判定（纯离线、零依赖、不碰 shader）

问三个问题：
  1. 现在的「3 个等距高斯」能表达哪些剖面、不能表达哪些？
  2. 把位置放开（3 个自由位置高斯）够不够？
  3. 换成 8 项 DCT 值不值？

误差定义：|| target − fit || / || target ||，u ∈ [0,1] 上 256 点等距采样。
所有权重非负（负权重等于用一列去抵消另一列，会让误差虚低）。
"""
import math

N = 256
U = [i / (N - 1.0) for i in range(N)]
W = 0.052          # 现在代码里写死的壳厚


# ---------------- 线性代数（3x3 / 8x8 够用，手写比装库快） ----------------
def gauss_vec(mu, s=W):
    return [math.exp(-((u - mu) / s) ** 2) for u in U]


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def norm(a):
    return math.sqrt(dot(a, a))


def solve(A, b):
    n = len(b)
    M = [row[:] + [b[i]] for i, row in enumerate(A)]
    for c in range(n):
        p = max(range(c, n), key=lambda r: abs(M[r][c]))
        if abs(M[p][c]) < 1e-12:
            return None
        M[c], M[p] = M[p], M[c]
        pv = M[c][c]
        for r in range(c + 1, n):
            f = M[r][c] / pv
            if f == 0.0:
                continue
            for k in range(c, n + 1):
                M[r][k] -= f * M[c][k]
    x = [0.0] * n
    for i in range(n - 1, -1, -1):
        s = M[i][n] - sum(M[i][j] * x[j] for j in range(i + 1, n))
        x[i] = s / M[i][i]
    return x


def lstsq_nn(cols, b):
    """非负最小二乘。简单 active set：解 → 去掉最负的一列 → 重解。

    加 1e-8 的相对岭正则：三个高斯位置靠得太近时 AᵀA 会奇异，
    正则把它拉回可解，对误差的影响在 1e-8 量级、可忽略。
    """
    idx = list(range(len(cols)))
    while idx:
        A = [[dot(cols[i], cols[j]) for j in idx] for i in idx]
        for k in range(len(idx)):
            if A[k][k] > 0:
                A[k][k] *= 1.0 + 1e-8
        rhs = [dot(cols[i], b) for i in idx]
        x = solve(A, rhs)
        if x is None:
            idx.pop()
            continue
        neg = [k for k, v in enumerate(x) if v < -1e-9]
        if not neg:
            full = [0.0] * len(cols)
            for k, i in enumerate(idx):
                full[i] = max(0.0, x[k])
            return full
        idx.pop(min(neg, key=lambda k: x[k]))
    return [0.0] * len(cols)


def rel_err(t, cols, c):
    fit = [0.0] * N
    for ci, col in zip(c, cols):
        if ci:
            for i in range(N):
                fit[i] += ci * col[i]
    return norm([t[i] - fit[i] for i in range(N)]) / max(1e-12, norm(t))


# ---------------- 目标剖面 ----------------
def _clip01(v):
    return 0.0 if v < 0 else (1.0 if v > 1 else v)


TARGETS = {
    '环':    lambda: gauss_vec(0.70, 0.045),
    '法阵':  lambda: [a + b + c for a, b, c in
                      zip(gauss_vec(0.30, 0.045), gauss_vec(0.54, 0.045), gauss_vec(0.78, 0.045))],
    '盘':    lambda: [_clip01(1.6 - 2.0 * u) for u in U],
    '双环':  lambda: [a + b for a, b in zip(gauss_vec(0.38, 0.05), gauss_vec(0.72, 0.05))],

    '火焰':  lambda: [1.0 if u < 0.12 else math.exp(-(u - 0.12) * 4.2) for u in U],
    # 烟必须在包围球边界归零，否则渲染时会被切一刀。第一版漏了这个，
    # 得到 25% 的假误差——那是目标写错，不是基不够。
    '烟':    lambda: [math.exp(-(u / 0.50) ** 2) * (1.0 - u ** 8) for u in U],
    '光球':  lambda: [math.exp(-(u / 0.20) ** 2) for u in U],
    '冰晶':  lambda: [a + 0.8 * b for a, b in zip(gauss_vec(0.04, 0.05), gauss_vec(0.60, 0.030))],
}


# ---------------- 基 A1：3 个等距高斯（现状） ----------------
def fit_equidistant(t):
    best = (9e9, None)
    for ir in range(48):
        rho0 = 0.04 + (0.62 - 0.04) * ir / 47.0
        for isp in range(32):
            spread = 0.04 + (0.42 - 0.04) * isp / 31.0
            mus = [rho0 + b * spread for b in range(3)]
            if mus[2] > 0.99:
                continue
            cols = [gauss_vec(m) for m in mus]
            c = lstsq_nn(cols, t)
            e = rel_err(t, cols, c)
            if e < best[0]:
                best = (e, (rho0, spread, [round(v, 3) for v in c]))
    return best


# ---------------- 基 A2：3 个自由位置高斯 ----------------
def fit_free3(t, rounds=5):
    mus = [0.25, 0.50, 0.75]
    for _ in range(rounds):
        for b in range(3):
            best = (9e9, mus[b])
            for k in range(80):
                cand = 0.03 + (0.97 - 0.03) * k / 79.0
                trial = mus[:]
                trial[b] = cand
                cols = [gauss_vec(m) for m in trial]
                c = lstsq_nn(cols, t)
                e = rel_err(t, cols, c)
                if e < best[0]:
                    best = (e, cand)
            mus[b] = best[1]
    cols = [gauss_vec(m) for m in mus]
    c = lstsq_nn(cols, t)
    return rel_err(t, cols, c), ([round(m, 3) for m in mus], [round(v, 3) for v in c])


# ---------------- 基 B：8 项 DCT ----------------
def dct_cols(K=8):
    return [[math.cos(math.pi * k * u) for u in U] for k in range(K)]


def fit_dct(t, K=8):
    cols = dct_cols(K)
    c = lstsq_nn(cols, t)
    return rel_err(t, cols, c), [round(v, 3) for v in c]


# ---------------- 基 C：DCT + 1 个可移动的锐峰 ----------------
def fit_dct_peak(t, K=8):
    best = (9e9, None)
    base = dct_cols(K)
    for k in range(91):
        mu = 0.05 + (0.95 - 0.05) * k / 90.0
        cols = base + [gauss_vec(mu)]
        c = lstsq_nn(cols, t)
        e = rel_err(t, cols, c)
        if e < best[0]:
            best = (e, round(mu, 3))
    return best


# ---------------- 基 D：3 个自由高斯 + DCT8（复合基） ----------------
def fit_hybrid(t, n_peak=3, K=8, rounds=3):
    mus = [0.25, 0.50, 0.75][:n_peak]
    dct = dct_cols(K)
    for _ in range(rounds):
        for b in range(n_peak):
            best = (9e9, mus[b])
            for k in range(45):
                cand = 0.03 + (0.97 - 0.03) * k / 44.0
                trial = mus[:]
                trial[b] = cand
                cols = [gauss_vec(m) for m in trial] + dct
                c = lstsq_nn(cols, t)
                e = rel_err(t, cols, c)
                if e < best[0]:
                    best = (e, cand)
            mus[b] = best[1]
    cols = [gauss_vec(m) for m in mus] + dct
    c = lstsq_nn(cols, t)
    return rel_err(t, cols, c), ([round(m, 3) for m in mus], [round(v, 3) for v in c])


# ---------------- 基 E：3 个自由(位置+宽度)高斯 + DCT8 ----------------
def fit_hybrid_free(t, n_peak=3, K=8, rounds=2):
    """宽度也放开。代码里 width 是常量 0.052，注释说"测不出就是常量"——
    但笔宽其实测得出（理论 §27-15 的 BondRim 就是拿笔宽当操作轴），
    所以这不是新旋钮，是补一个已有的测量。"""
    mus = [0.25, 0.50, 0.75][:n_peak]
    sig = [0.052] * n_peak
    dct = dct_cols(K)
    for _ in range(rounds):
        for b in range(n_peak):
            best = (9e9, mus[b], sig[b])
            for km in range(20):
                cm = 0.03 + (0.97 - 0.03) * km / 19.0
                for ks in range(5):
                    cs = 0.028 + (0.130 - 0.028) * ks / 4.0
                    tm = mus[:]
                    tm[b] = cm
                    ts = sig[:]
                    ts[b] = cs
                    cols = [gauss_vec(m, s) for m, s in zip(tm, ts)] + dct
                    c = lstsq_nn(cols, t)
                    e = rel_err(t, cols, c)
                    if e < best[0]:
                        best = (e, cm, cs)
            mus[b], sig[b] = best[1], best[2]
    cols = [gauss_vec(m, s) for m, s in zip(mus, sig)] + dct
    c = lstsq_nn(cols, t)
    return rel_err(t, cols, c), ([round(v, 3) for v in mus], [round(v, 3) for v in sig])


def main():
    print(f'{"目标":<6}{"A1 等距3高斯":>14}{"A2 自由3高斯":>14}{"B DCT8":>10}'
          f'{"C DCT8+峰":>11}{"D 3高斯+DCT8":>14}{"E +自由宽度":>12}')
    print('-' * 84)
    rows = {}
    for name, fn in TARGETS.items():
        t = fn()
        m = max(t)
        t = [v / m for v in t]
        e1, p1 = fit_equidistant(t)
        e2, p2 = fit_free3(t)
        e3, c3 = fit_dct(t)
        e4, p4 = fit_dct_peak(t)
        e5, p5 = fit_hybrid(t)
        e6, p6 = fit_hybrid_free(t)
        rows[name] = (e1, e2, e3, e4, e5, e6, p1, p2, c3, p4, p5, p6)
        print(f'{name:<6}{e1 * 100:>13.1f}%{e2 * 100:>13.1f}%{e3 * 100:>9.1f}%'
              f'{e4 * 100:>10.1f}%{e5 * 100:>13.1f}%{e6 * 100:>11.1f}%')

    print()
    print('=== 基靠什么去凑 ===')
    for name, (e1, e2, e3, e4, e5, e6, p1, p2, c3, p4, p5, p6) in rows.items():
        print(f'{name}:')
        print(f'  A1 ρ0={p1[0]:.2f} spread={p1[1]:.2f} w={p1[2]}')
        print(f'  A2 mus={p2[0]} w={p2[1]}')
        print(f'  B  c={c3}   C 峰={p4}')
        print(f'  D  mus={p5[0]} w={p5[1]}')
        print(f'  E  mus={p6[0]} sig={p6[1]}')

    print()
    print('=== 偏科检查：同一基在 8 个目标上的分布 ===')
    for i, nm in ((0, 'A1 等距3高斯'), (1, 'A2 自由3高斯'), (2, 'B DCT8'),
                  (3, 'C DCT8+峰'), (4, 'D 3高斯+DCT8'), (5, 'E D+自由宽度')):
        vals = [rows[k][i] for k in TARGETS]
        print(f'{nm:<15} 最好 {min(vals) * 100:5.1f}%  最差 {max(vals) * 100:5.1f}%  '
              f'平均 {sum(vals) / len(vals) * 100:5.1f}%  极差 {(max(vals) - min(vals)) * 100:5.1f}pp')

    print()
    print('=== 分组：现在能画的 vs 画不出来的 ===')
    geo = ['环', '法阵', '盘', '双环']
    bad = ['火焰', '烟', '光球', '冰晶']
    for i, nm in ((0, 'A1'), (1, 'A2'), (2, 'B '), (3, 'C '), (4, 'D '), (5, 'E ')):
        g = sum(rows[k][i] for k in geo) / len(geo) * 100
        b = sum(rows[k][i] for k in bad) / len(bad) * 100
        print(f'{nm}  已覆盖组 {g:5.1f}%   未覆盖组 {b:5.1f}%   落差 {b - g:5.1f}pp')


if __name__ == '__main__':
    main()
