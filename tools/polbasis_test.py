"""P2b 极向基：勒让德截断 vs 可动高斯带 vs 复合基（联合最小二乘）。

背景（PLAN_basis.md P2b）：极向 φ 现在是死维。环是球壳（沿 y 均匀），
平面墨迹画出的圈在 3D 里该是平躺的薄环面。
angbasis_test.py T3 已经证明纯球谐 l≤16 对环面仍有 29% 误差 ——
窄带极向结构是 δ 函数，勒让德收敛极慢。本脚本补上**联合求解**的复合基，
给出"低阶管宽分布 + 带管锐结构"这一模式的最优误差。

域：μ = cos φ ∈ [−1,1]（勒让德的正交域）。
目标都在 μ 域给出，方便直接做 ∫ P_l f dμ。

纯标准库，无 numpy。
"""
import math

N = 160
MU = [-1.0 + 2.0 * i / (N - 1) for i in range(N)]
DMU = 2.0 / (N - 1)


def rel_err(f, g):
    num = sum((a - b) ** 2 for a, b in zip(f, g)) * DMU
    den = sum(a * a for a in f) * DMU
    return math.sqrt(num / max(1e-12, den))


def norm_max(f):
    m = max(abs(v) for v in f)
    return [v / m for v in f] if m > 1e-12 else f


def legendre(l, x):
    if l == 0:
        return 1.0
    if l == 1:
        return x
    p0, p1 = 1.0, x
    for k in range(2, l + 1):
        p0, p1 = p1, ((2 * k - 1) * x * p1 - (k - 1) * p0) / k
    return p1


def solve(A, b):
    """高斯消元（部分选主元）。A 原地破坏，返回 x 或 None。"""
    n = len(b)
    M = [row[:] + [b[i]] for i, row in enumerate(A)]
    for c in range(n):
        piv = max(range(c, n), key=lambda r: abs(M[r][c]))
        if abs(M[piv][c]) < 1e-12:
            return None
        M[c], M[piv] = M[piv], M[c]
        pv = M[c][c]
        for r in range(c + 1, n):
            fac = M[r][c] / pv
            if fac:
                for k in range(c, n + 1):
                    M[r][k] -= fac * M[c][k]
    x = [0.0] * n
    for r in range(n - 1, -1, -1):
        s = M[r][n] - sum(M[r][c] * x[c] for c in range(r + 1, n))
        x[r] = s / M[r][r]
    return x


def lstsq(cols, f):
    """最小二乘：系数 = (BᵀB)⁻¹Bᵀf，B 的列是 cols。"""
    k = len(cols)
    G = [[sum(cols[i][j] * cols[jj][j] for j in range(N)) * DMU
          for jj in range(k)] for i in range(k)]
    rhs = [sum(cols[i][j] * f[j] for j in range(N)) * DMU for i in range(k)]
    # 轻微岭正则，防止带塌到同一点时奇异
    for i in range(k):
        G[i][i] += 1e-8
    return solve(G, rhs)


def band(mu0, w):
    return [math.exp(-((m - mu0) / w) ** 2) for m in MU]


# ---------------------------------------------------------------- 目标
TARGETS = {
    # 环面：φ = π/2 ⇒ μ = 0。窄带（带厚 0.12）
    '环面 φ=π/2': lambda: band(0.0, 0.12),
    # 锥形：φ ≈ 0 ⇒ μ ≈ 1。这是"向上张开的漏斗"，火焰/喷流的骨架
    '锥形 φ=0':   lambda: band(0.94, 0.10),
    # 双锥：上下各一个
    '双锥 ±':      lambda: [math.exp(-((abs(m) - 0.85) / 0.12) ** 2) for m in MU],
    # 均匀球：极向全开，只有 l=0
    '均匀球':      lambda: [1.0] * N,
    # 球壳环带：赤道附近但很宽（法阵压扁后的样子）
    '宽赤道带':    lambda: band(0.0, 0.38),
}


def leg_fit(f, L):
    """纯勒让德截断到 l≤L，解析系数 a_l = (2l+1)/2 ∫ f P_l dμ。"""
    a = [(2 * l + 1) * 0.5 * sum(f[i] * legendre(l, MU[i]) for i in range(N)) * DMU
         for l in range(L + 1)]
    approx = [sum(a[l] * legendre(l, MU[i]) for l in range(L + 1)) for i in range(N)]
    return rel_err(f, approx), a


def bands_only(f, K, L=0, starts=None):
    """K 个高斯带（幅度走最小二乘）。位置/宽度坐标下降，多起点取最好。

    为什么必须多起点：K≥2 时坐标下降很容易把两个带推到同一个位置 ——
    此时设计矩阵病态、解爆炸、误差反而 100%（第一次跑就踩了这个）。
    带之间有意义的前提是它们分开，所以初值要铺开、并且宽度不许塌。
    """
    cols_leg = [[legendre(l, m) for m in MU] for l in range(L + 1)] if L >= 0 else []

    def build(pos):
        return cols_leg + [band(p, w) for p, w in pos]

    def err_of(pos):
        cols = build(pos)
        c = lstsq(cols, f)
        if c is None:
            return 1e9, None
        approx = [sum(c[i] * cols[i][j] for i in range(len(cols))) for j in range(N)]
        return rel_err(f, approx), c

    if starts is None:
        if K == 1:
            # 单带也要多起点：只从 μ=0 起步会卡在"半截在域外"的病态解上
            # （第一次跑，锥形目标给了 100% —— 带停在 μ=1、宽 0.04，只盖住两个采样点）
            starts = [[(p, 0.20)] for p in (-0.9, -0.5, 0.0, 0.5, 0.9)]
        elif K == 2:
            starts = [[(p1, 0.20), (p2, 0.20)]
                      for p1 in (-0.6, 0.0, 0.6) for p2 in (-0.6, 0.0, 0.6)
                      if abs(p1 - p2) > 0.3]
        else:
            starts = [[(-0.8 + 1.6 * k / (K - 1), 0.20) for k in range(K)]]

    best = (1e9, starts[0])
    for st in starts:
        pos = list(st)
        e, _ = err_of(pos)
        for _ in range(40):
            improved = False
            for k in range(K):
                for dm in (-0.06, -0.015, 0.015, 0.06):
                    for dw in (0.88, 1.0, 1.14):
                        trial = list(pos)
                        p0, w0 = trial[k]
                        trial[k] = (max(-1.0, min(1.0, p0 + dm)),
                                    max(0.04, min(0.95, w0 * dw)))
                        # 带之间保持分离：塌到同一点就等于少用一个带
                        if any(abs(trial[k][0] - trial[j][0]) < 0.12
                               for j in range(K) if j != k):
                            continue
                        et, _ = err_of(trial)
                        if et < e - 1e-9:
                            e, pos = et, trial
                            improved = True
            if not improved:
                break
        if e < best[0] - 1e-9:
            best = (e, pos)
    return best


def hybrid(f, L, K):
    """复合：l≤L 的勒让德 + K 个带，**联合**最小二乘。"""
    return bands_only(f, K, L)


def main():
    print('=' * 84)
    print('P2b 极向基：勒让德截断 vs 高斯带 vs 复合（联合最小二乘）')
    print('域 μ=cosφ；所有误差按目标自身 L2 归一')
    print('=' * 84)
    hdr = (f'{"目标":<12}' + ''.join(f'{"l≤" + str(L):>8}' for L in (1, 2, 4, 8, 16))
           + ''.join(f'{"带×" + str(K):>8}' for K in (1, 2))
           + f'{"l≤2+带1":>10}{"l≤2+带2":>10}')
    print(hdr)
    print('-' * 84)

    rows = {}
    for name, fn in TARGETS.items():
        f = norm_max(fn())
        e_leg = [leg_fit(f, L)[0] for L in (1, 2, 4, 8, 16)]
        e_b1, _ = bands_only(f, 1, -1)
        e_b2, _ = bands_only(f, 2, -1)
        e_h1, p1 = hybrid(f, 2, 1)
        e_h2, p2 = hybrid(f, 2, 2)
        rows[name] = (e_leg, e_b1, e_b2, e_h1, e_h2, p2)
        print(f'{name:<12}' + ''.join(f'{e * 100:>7.1f}%' for e in e_leg)
              + f'{e_b1 * 100:>7.1f}%{e_b2 * 100:>7.1f}%'
              + f'{e_h1 * 100:>9.1f}%{e_h2 * 100:>9.1f}%')

    print()
    print('=== 复合基（l≤2 + 带×2）拟合出的带位置/宽度 ===')
    for name, (_, _, _, _, _, p2) in rows.items():
        s = '  '.join(f'μ={p:+.2f} w={w:.2f}' for p, w in p2)
        print(f'  {name:<12} {s}')

    print()
    print('=== 结论判据 ===')
    worst_leg = max(max(r[0][1], r[0][2]) for r in rows.values())
    worst_h = max(max(r[3], r[4]) for r in rows.values())
    print(f'  l≤2 最差 {max(r[0][1] for r in rows.values()) * 100:5.1f}%   '
          f'l≤16 最差 {worst_leg * 100:5.1f}%   '
          f'l≤2+带×2 最差 {worst_h * 100:5.1f}%')
    print(f'  带×1 最差 {max(r[1] for r in rows.values()) * 100:5.1f}%   '
          f'带×2 最差 {max(r[2] for r in rows.values()) * 100:5.1f}%')

    print()
    print('=== 偏科检查 ===')
    for label, pick in (('l≤2   ', lambda r: r[0][1]),
                        ('l≤16  ', lambda r: r[0][4]),
                        ('带×1  ', lambda r: r[1]),
                        ('带×2  ', lambda r: r[2]),
                        ('l≤2+带2', lambda r: r[4])):
        vals = [pick(r) for r in rows.values()]
        print(f'  {label}  最好 {min(vals) * 100:5.1f}%  最差 {max(vals) * 100:5.1f}%  '
              f'平均 {sum(vals) / len(vals) * 100:5.1f}%  极差 {(max(vals) - min(vals)) * 100:5.1f}pp')

    print()
    print('读法：')
    print('  l 列误差随 L 掉得慢 ⇒ 该目标在极向上是"窄带"，勒让德需要很高阶（球谐不划算）。')
    print('  带 列对窄带目标接近 0、对均匀球差 ⇒ 带表达不了常数。')
    print('  复合列表既窄又宽的都能压住 ⇒ 极向和径向是同一个模式（低阶+可动带）。')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
