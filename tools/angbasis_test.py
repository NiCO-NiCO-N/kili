#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""角向基的完备性测试（纯标准库）。

和 basis_test.py 问的问题不一样：
  径向是「基选错了」——3 个固定位置的高斯张不出连续衰减。
  角向是「傅里叶本来就完备」——所以只可能是两件事之一：
      (a) 截断阶数不够（8 阶对锐角不够）
      (b) 归一化/测量方式把信号吃掉了

本脚本分三段：
  T1 重构误差 vs 阶数：对星形域目标，8/12/16/24/32 阶各能还原多少 r(θ)
  T2 判别力：不同形态的复谱两两距离，看 8 阶会不会「撞车」
  T3 极向：勒让德 l<=2 / 4 / 8 对球壳、锥形、环面的误差（球谐补极向够不够）

用法：python tools/angbasis_test.py
"""

import math
import sys

N = 512           # 每条墨迹的采样点数
MAXM = 32         # 测到 32 阶
TAU = 2.0 * math.pi


# ---------------------------------------------------------------- 工具
def hypot2(x, y):
    return math.sqrt(x * x + y * y)


def centroid(pts):
    n = float(len(pts))
    return (sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n)


def recenter(pts):
    cx, cy = centroid(pts)
    return [(x - cx, y - cy) for x, y in pts]


def angular_spec(pts, M=MAXM):
    """完全照抄 index.html 的测法：
       A_m e^{iP_m} = sum(w·r·e^{-imθ}) / sum(w·r)   （w=1，均匀笔宽）
       返回复系数 c_m = A_m e^{iP_m}（m=1..M），以及 r̄。
    """
    rs = recenter(pts)
    rn = sum(hypot2(x, y) for x, y in rs)
    rbar = rn / len(rs)
    c = [0j] * (M + 1)
    for m in range(1, M + 1):
        re = im = 0.0
        for x, y in rs:
            r = hypot2(x, y)
            th = math.atan2(y, x)
            re += r * math.cos(m * th)
            im -= r * math.sin(m * th)
        c[m] = complex(re / rn, im / rn)
    return c, rbar


def reconstruct(pts, c, K):
    """r̂(θ) = r̄·(1 + 2Σ_{m<=K} Re(c_m e^{imθ}))，逐点返回。"""
    rs = recenter(pts)
    rn = sum(hypot2(x, y) for x, y in rs)
    rbar = rn / len(rs)
    out = []
    for x, y in rs:
        th = math.atan2(y, x)
        s = 0.0
        for m in range(1, K + 1):
            s += (c[m] * complex(math.cos(m * th), math.sin(m * th))).real
        out.append(rbar * (1.0 + 2.0 * s))
    return out, [hypot2(x, y) for x, y in rs]


def rel_err(real, approx):
    num = math.sqrt(sum((a - b) ** 2 for a, b in zip(real, approx)))
    den = math.sqrt(sum(a * a for a in real))
    return num / max(1e-12, den)


# ---------------------------------------------------------------- 目标形态
def star_targets():
    """星形域（从质心看每条射线只交一次），角向谱才适用。"""
    out = {}

    def loop(fn, n=N):
        return [fn(TAU * i / n) for i in range(n)]

    def pol(r_of_th):
        return lambda t: (r_of_th(t) * math.cos(t), r_of_th(t) * math.sin(t))

    out['圆'] = loop(pol(lambda t: 1.0))
    # 椭圆：极坐标下 r = ab/√((b cosθ)² + (a sinθ)²)，a=1, b=0.55
    out['椭圆'] = loop(pol(lambda t: 0.55 / math.sqrt((0.55 * math.cos(t)) ** 2 + math.sin(t) ** 2)))

    # 花瓣：|cos| 型比纯 cos 更接近真实墨迹（尖端收得快）
    def petal(m, amp, sharp):
        return pol(lambda t: 1.0 + amp * (abs(math.cos(m * t / 2.0)) ** sharp * 2.0 - 1.0))
    # sharp < 1 才出尖角。sharp = 2 时 2|cos(mθ/2)|²−1 恰好退化成纯 cos(mθ)，
    # 那是个「太干净」的目标，会伪造出 0.00% 的完美误差。
    out['三瓣'] = loop(petal(3, 0.32, 1.0))
    out['五角'] = loop(petal(5, 0.34, 1.0))
    out['六角冰晶'] = loop(petal(6, 0.30, 0.55))
    out['八辐条'] = loop(petal(8, 0.28, 0.60))

    # 方形：四重对称但边是直的，靠 m=4,8,12... 去凑，收敛很慢
    out['方'] = loop(pol(lambda t: 1.0 / max(abs(math.cos(t)), abs(math.sin(t)))))
    return out


def open_targets():
    """开放/非星形：角向谱的定义前提不成立，单独列出来看它有多离谱。"""
    out = {}
    # 螺旋：两圈，r 随 θ 单调增，θ 要跑到 4π
    n = N
    out['螺旋'] = [((0.15 + 0.85 * (t / (2 * TAU))) * math.cos(t),
                    (0.15 + 0.85 * (t / (2 * TAU))) * math.sin(t))
                   for t in [2 * TAU * i / n for i in range(n)]]
    # 火焰：一条向上张开的开放曲线（不是绕原点一圈）
    out['火焰(开放)'] = [(0.55 * math.sin(t * 1.6) * (1.0 - t / TAU) + 0.06 * math.sin(t * 9.0),
                          -0.9 + 1.8 * (t / TAU)) for t in [TAU * i / n for i in range(n)]]
    return out


# ---------------------------------------------------------------- T1
def t1():
    print('=' * 78)
    print('T1  角向重构误差 vs 截断阶数   （r(θ) 的相对 L2 误差）')
    print('=' * 78)
    ks = [4, 8, 12, 16, 24, 32]
    head = f'{"目标":<12}' + ''.join(f'{"K=" + str(k):>9}' for k in ks) + f'{"8→32 收益":>12}'
    print(head)
    print('-' * 78)
    rows = {}
    for name, pts in star_targets().items():
        c, _ = angular_spec(pts)
        errs = []
        for k in ks:
            approx, real = reconstruct(pts, c, k)
            errs.append(rel_err(real, approx))
        rows[name] = errs
        gain = errs[1] / errs[-1] if errs[-1] > 1e-6 else float('inf')
        gs = '>100x' if gain == float('inf') else f'{gain:.1f}x'
        print(f'{name:<12}' + ''.join(f'{e * 100:>8.2f}%' for e in errs) + f'{gs:>11}')
    print()
    print('开放/非星形（谱的定义前提不成立，看它坏到什么程度）：')
    for name, pts in open_targets().items():
        c, _ = angular_spec(pts)
        e8 = rel_err(*reversed(reconstruct(pts, c, 8)))
        e32 = rel_err(*reversed(reconstruct(pts, c, 32)))
        print(f'  {name:<12} K=8 {e8 * 100:6.1f}%   K=32 {e32 * 100:6.1f}%')
    return rows


# ---------------------------------------------------------------- T2
def cos_sim(ca, cb, floor=0.01):
    """复谱的余弦相似度。只看「形状方向」，对幅度不敏感。
    floor 是底噪门限：A_m 归一化后 ≤1，1e-16 量级的分量是浮点噪声，
    方向纯属巧合，参与判别会给出「噪声相似度 1.0」这种假结果。
    （和 index.html 里 floorA 扣底噪是同一条纪律。）
    """
    ca = [0j if abs(v) < floor else v for v in ca]
    cb = [0j if abs(v) < floor else v for v in cb]
    num = sum((ca[m] * cb[m].conjugate()).real for m in range(1, len(ca)))
    da = math.sqrt(sum(abs(ca[m]) ** 2 for m in range(1, len(ca))))
    db = math.sqrt(sum(abs(cb[m]) ** 2 for m in range(1, len(cb))))
    if da < 1e-9 or db < 1e-9:
        return 0.0
    return num / (da * db)


def t2():
    print()
    print('=' * 78)
    print('T2  判别力：不同形态在 K 阶下的相似度（越接近 1 越「撞车」）')
    print('=' * 78)
    print('（撞车 = 两个不同的画法映射到同一个场，正是「变化只有几种」的数学表述）')
    tg = dict(star_targets())

    # 同一形态、不同锐度：这才是真实会撞车的场景
    def petal_pts(m, amp, sharp, n=N):
        out = []
        for i in range(n):
            t = TAU * i / n
            r = 1.0 + amp * (abs(math.cos(m * t / 2.0)) ** sharp * 2.0 - 1.0)
            out.append((r * math.cos(t), r * math.sin(t)))
        return out
    tg['三瓣·圆'] = petal_pts(3, 0.32, 1.4)
    tg['三瓣·尖'] = petal_pts(3, 0.32, 0.35)
    del tg['三瓣']   # 和「三瓣·圆」重复，去掉

    names = list(tg)
    full = {n: angular_spec(tg[n], M=MAXM)[0] for n in names}

    print(f'{"K":<5}{"最像的一对":<26}{"相似度":>8}   {"次像的一对":<24}{"相似度":>8}')
    print('-' * 78)
    for K in (2, 3, 4, 6, 8, 12, 16, 32):
        pairs = []
        for i, a in enumerate(names):
            for b in names[i + 1:]:
                ca = full[a][:K + 1]
                cb = full[b][:K + 1]
                pairs.append((cos_sim(ca, cb), a, b))
        pairs.sort(reverse=True)
        s1, a1, b1 = pairs[0]
        s2, a2, b2 = pairs[1]
        flag = '  <-- 撞车' if s1 > 0.99 else ''
        print(f'K={K:<4}{a1 + "~" + b1:<26}{s1:>8.4f}   {a2 + "~" + b2:<24}{s2:>8.4f}{flag}')
    return full


# ---------------------------------------------------------------- T3
def legendre(l, x):
    if l == 0:
        return 1.0
    if l == 1:
        return x
    p0, p1 = 1.0, x
    for k in range(2, l + 1):
        p0, p1 = p1, ((2 * k - 1) * x * p1 - (k - 1) * p0) / k
    return p1


def _bands_approx(mu, bands):
    return [sum(math.exp(-((m - p) / w) ** 2) for p, w in bands) for m in mu]


def _dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def _solve(A, b):
    n = len(A)
    M = [row[:] + [b[i]] for i, row in enumerate(A)]
    for c in range(n):
        p = max(range(c, n), key=lambda r: abs(M[r][c]))
        if abs(M[p][c]) < 1e-14:
            return None
        M[c], M[p] = M[p], M[c]
        pv = M[c][c]
        for j in range(c, n + 1):
            M[c][j] /= pv
        for r in range(n):
            if r != c and abs(M[r][c]) > 1e-15:
                f = M[r][c]
                for j in range(c, n + 1):
                    M[r][j] -= f * M[c][j]
    return [M[i][n] for i in range(n)]


def _lstsq(cols, b):
    A = [[_dot(c1, c2) for c2 in cols] for c1 in cols]
    rhs = [_dot(c, b) for c in cols]
    return _solve(A, rhs)


def fit_composite(f, mu, L=2, K=1):
    """联合最小二乘：基 = 勒让德 l≤L + K 个可动高斯带。
    系数可正可负（这正是单靠「带」做不到的：残差里有负值）。"""
    cols = [[legendre(l, m) for m in mu] for l in range(L + 1)]
    for _ in range(K):
        best = None
        for p in [-0.9 + 1.8 * i / 18.0 for i in range(19)]:
            for w in (0.04, 0.08, 0.15, 0.30):
                trial = cols + [[math.exp(-((m - p) / w) ** 2) for m in mu]]
                x = _lstsq(trial, f)
                if x is None:
                    continue
                approx = [sum(x[j] * trial[j][i] for j in range(len(trial))) for i in range(len(mu))]
                e = rel_err(f, approx)
                if best is None or e < best[0]:
                    best = (e, trial)
        cols = best[1]
    x = _lstsq(cols, f)
    approx = [sum(x[j] * cols[j][i] for j in range(len(cols))) for i in range(len(mu))]
    return rel_err(f, approx)


def _refine(f, mu, bands, rounds=10):
    best = (rel_err(f, _bands_approx(mu, bands)), list(bands))
    for _ in range(rounds):
        improved = False
        for k in range(len(bands)):
            for dp in (-0.04, -0.010, 0.010, 0.04):
                for dw in (0.90, 1.0, 1.11):
                    trial = list(best[1])
                    p, w = trial[k]
                    trial[k] = (max(-1.0, min(1.0, p + dp)), max(0.02, min(0.9, w * dw)))
                    e = rel_err(f, _bands_approx(mu, trial))
                    if e < best[0] - 1e-10:
                        best = (e, trial)
                        improved = True
        if not improved:
            break
    return best


def fit_bands(f, mu, K):
    """贪心逐个加带，保证误差随 K 单调不增（否则优化器有 bug，读表会被误导）。"""
    bands, cur = [], 1e9
    for _ in range(K):
        best = None
        for ip in [-0.9 + 1.8 * i / 10.0 for i in range(11)]:
            for iw in (0.04, 0.09, 0.18, 0.35):
                e, b = _refine(f, mu, bands + [(ip, iw)])
                if best is None or e < best[0]:
                    best = (e, b)
        cur, bands = best
    return cur, bands


def t3():
    print()
    print('=' * 78)
    print('T3  极向：勒让德截断 vs 可动高斯带（球谐够不够 / 该用哪种基）')
    print('=' * 78)
    n = 96
    mu = [-1.0 + 2.0 * i / (n - 1) for i in range(n)]   # mu = cosφ
    dmu = 2.0 / (n - 1)

    def delta_band(mu0, w):
        return [math.exp(-((m - mu0) / w) ** 2) for m in mu]

    targets = {
        '环面(φ=π/2)': delta_band(0.0, 0.10),
        '锥形(φ=0)': delta_band(0.92, 0.10),
        '双锥(±)': [math.exp(-((abs(m) - 0.80) / 0.12) ** 2) for m in mu],
        '均匀球': [1.0] * n,
    }

    def legendre_fit(f, L):
        a = []
        for l in range(L + 1):
            s = sum(f[i] * legendre(l, mu[i]) for i in range(n)) * dmu
            a.append((2 * l + 1) * 0.5 * s)
        approx = [sum(a[l] * legendre(l, mu[i]) for l in range(L + 1)) for i in range(n)]
        return rel_err(f, approx), approx

    print(f'{"目标":<14}' + ''.join(f'{"l≤" + str(L):>8}' for L in (2, 4, 8, 16))
          + ''.join(f'{"带×" + str(K):>9}' for K in (1, 2, 3))
          + f'{"l≤2+带1":>10}{"l≤2+带2":>10}')
    print('-' * 78)
    for name, f in targets.items():
        mx = max(f)
        f = [v / mx for v in f]
        errs = [legendre_fit(f, L)[0] for L in (2, 4, 8, 16)]
        bands = [fit_bands(f, mu, K)[0] for K in (1, 2, 3)]
        comp1 = fit_composite(f, mu, 2, 1)
        comp2 = fit_composite(f, mu, 2, 2)
        print(f'{name:<14}' + ''.join(f'{e * 100:>7.1f}%' for e in errs)
              + ''.join(f'{e * 100:>8.1f}%' for e in bands)
              + f'{comp1 * 100:>9.1f}%{comp2 * 100:>9.1f}%')


# ---------------------------------------------------------------- T4
def t4():
    print()
    print('=' * 78)
    print('T4  采样密度敏感性：同一形态，点数变，A_8 漂多少')
    print('=' * 78)
    print('（这条测的不是基，是「手画快慢不同、点距不同」会不会改结果）')
    print(f'{"目标":<12}' + ''.join(f'{"N=" + str(n):>10}' for n in (32, 64, 128, 256, 512, 1024)))
    print('-' * 78)
    for name, fn in (('三瓣', lambda t: (1 + 0.32 * (abs(math.cos(1.5 * t)) ** 1.0 * 2 - 1))),
                     ('六角冰晶', lambda t: (1 + 0.30 * (abs(math.cos(3.0 * t)) ** 2.0 * 2 - 1))),
                     ('八辐条', lambda t: (1 + 0.28 * (abs(math.cos(4.0 * t)) ** 2.4 * 2 - 1)))):
        vals = []
        for n in (32, 64, 128, 256, 512, 1024):
            pts = [(fn(TAU * i / n) * math.cos(TAU * i / n),
                    fn(TAU * i / n) * math.sin(TAU * i / n)) for i in range(n)]
            c, _ = angular_spec(pts, M=8)
            vals.append(abs(c[8]))
        print(f'{name:<12}' + ''.join(f'{v:>10.4f}' for v in vals))


def main():
    t1()
    t2()
    t3()
    t4()
    print()
    print('=' * 78)
    print('读法')
    print('=' * 78)
    print('T1  误差随 K 掉得慢 ⇒ 该形态在 8 阶上「表达不足」；掉得快 ⇒ 8 阶够了。')
    print('T2  相似度卡在某个值不再降 ⇒ 那个差异「不在任何有限阶谱里」，加阶无用。')
    print('T3  球谐误差不随 l 单调降（极点病态）⇒ 极向该用可动带，不该用球谐。')
    print('T4  数值随 N 漂 ⇒ 谱依赖采样密度，同一个形态画快画慢会得到不同的场。')
    return 0


if __name__ == '__main__':
    sys.exit(main())
