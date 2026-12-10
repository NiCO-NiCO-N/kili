"""
时间基的完备性判定（纯离线、零依赖、不碰 shader）

背景：现在的时间轴只有两个标量
    grow(s) = 1 − e^(−σ s)
    fade(s) = 1 (s ≤ L) / 1 − (s−L)/F
形状永远是「几乎立刻升满 → 长平台 → 线性掉」。所以火焰的「先升后降」
写不出来，脉动（治愈、结界）写不出来，双峰（连锁爆炸）写不出来。

PLAN_basis.md 提的 4 项：
    exp(−t/τ)            单调衰减
    t·exp(−t/τ)          先升后降
    smoothstep           瞬间点燃
    sin(2πt/T)·exp(−t/τ) 脉动衰减

这份脚本要做的是**先量一遍，再决定要不要照抄这四项**。要点：

  1. `exp(−t/τ)` 在 t=0 是 1，而场在点火前必须是 0。所以「4 项」里若照字面
     抄，第一项的系数会被约束到很小，等于只剩 3 项。正确的「都从 0 出发」版本
     是 `1 − e^(−s/τ)`（阶跃的软版本）。
  2. `t·exp(−t/τ)` 与 `exp(−t/τ)` 是同一族（前者是后者乘 t），但端点行为不同，
     不算共线；真正共线的是 `(s/τ)e^(1−s/τ)` 和 `e·s·e^(−s/τ)/τ` —— 同一个函数。
     所以「4 项」不能写成两个指数脉冲。
  3. 时间是一维的，一维的完备基就是切比雪夫/傅里叶。所以除了 4 项手工基，
     还要测 8 项 DCT，以及「加窗 DCT」（s(1−s)·T_k）——后者两端自动为 0，
     正好是包络需要的端点约束。

误差：|| target − fit || / || target ||，s ∈ [0,1] 上 256 点等距。
系数非负（密度不能负；负系数还会让包络出现「黑一下」的闪烁）。
"""
import math

N = 256
S = [i / (N - 1.0) for i in range(N)]


# ---------------- 线性代数 ----------------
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
    """非负最小二乘：解 → 去掉最负的一列 → 重解。"""
    idx = list(range(len(cols)))
    while idx:
        A = [[dot(cols[i], cols[j]) for j in idx] for i in idx]
        for k in range(len(idx)):
            if A[k][k] > 0:
                A[k][k] *= 1.0 + 1e-9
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


def combine(cols, c):
    out = [0.0] * N
    for ci, col in zip(c, cols):
        if ci:
            for i in range(N):
                out[i] += ci * col[i]
    return out


def rel_err(t, fit):
    return norm([a - b for a, b in zip(t, fit)]) / max(1e-12, norm(t))


# ---------------- 目标时间曲线 ----------------
def norm_peak(v):
    m = max(v) or 1.0
    return [x / m for x in v]


def beta(a, b):
    """s^a (1−s)^b —— 两端为 0，峰在 a/(a+b)。"""
    return norm_peak([(s ** a) * ((1.0 - s) ** b) for s in S])


def smoothstep(e0, e1, x):
    x = max(0.0, min(1.0, (x - e0) / max(1e-9, e1 - e0)))
    return x * x * (3.0 - 2.0 * x)


def boom(tr=0.025, tau=0.22, win=5.0):
    """瞬时点燃 + 指数尾。末尾乘窗强制归零，否则循环会跳变。"""
    v = []
    for s in S:
        x = (s / tr) if s < tr else math.exp(-(s - tr) / tau)
        v.append(x * (1.0 - s ** win))
    return norm_peak(v)


TARGETS = {
    # ---- 一次性事件（点火 → 峰值 → 消散） ----
    '火焰':   lambda: beta(0.30, 2.00),        # 快升慢降长尾，峰 0.13
    '烟':     lambda: beta(0.90, 0.90),        # 慢升宽平台慢降，峰 0.50
    '爆炸':   lambda: boom(),                  # 瞬时 + 指数尾
    '冲击波': lambda: beta(1.20, 6.00),        # 窄单峰，峰 0.17
    '余烬':   lambda: norm_peak([(s ** 0.15) * math.exp(-3.2 * s) for s in S]),
    '脉动':   lambda: norm_peak([(0.55 + 0.45 * math.cos(2 * math.pi * 3 * s))
                                 * (s ** 0.40) * ((1.0 - s) ** 0.70) for s in S]),
    '双峰':   lambda: norm_peak([(0.55 + 0.45 * math.cos(2 * math.pi * 2 * s))
                                 * (s ** 0.40) * ((1.0 - s) ** 1.50) for s in S]),
    # ---- 持续型（不消散：法阵、结界维持） ----
    '充能':   lambda: [smoothstep(0.0, 0.45, s) for s in S],
}
EVENTS = ['火焰', '烟', '爆炸', '冲击波', '余烬', '脉动', '双峰']


# ---------------- 基 A：现状（分段 grow/fade） ----------------
def fit_legacy(t):
    """σ、L、F 全部放开，另给一个整体幅度 —— 测的是「这个形状族能张多宽」，
    不是「现在这组默认参数表现如何」。默认参数的表现另报（见 main）。"""
    best = (9e9, None)
    for isig in range(22):
        sig = 0.7 * (1.26 ** isig)                      # 0.7 … 63
        g = [1.0 - math.exp(-sig * s) for s in S]
        for iL in range(34):
            L = 0.04 + 0.92 * iL / 33.0
            for iF in range(18):
                F = 0.03 + (1.0 - L - 0.02) * iF / 17.0
                m = [g[i] * (1.0 if s <= L else max(0.0, 1.0 - (s - L) / F))
                     for i, s in enumerate(S)]
                dd = dot(m, m)
                if dd < 1e-12:
                    continue
                a = dot(m, t) / dd
                e = rel_err(t, [a * v for v in m])
                if e < best[0]:
                    best = (e, (sig, L, F, a))
    return best


# ---------------- 基 B：4 项手工基（τ 为世界常数） ----------------
def cols4(t1, t2, T, t4):
    return [
        [1.0 - math.exp(-s / t1) for s in S],                     # 阶跃（软点火）
        [s * math.exp(1.0 - s / t2) for s in S],                   # 脉冲（峰 1 在 s=t2）
        [s * (1.0 - s) for s in S],                                # 有限窗口
        [math.sin(2 * math.pi * s / T) * math.exp(-s / t4) for s in S],  # 脉动衰减
    ]


def fit_4(t):
    """τ 固定成「寿命的比例」：点火 25%、脉冲峰 22%、3 个周期、衰减 55%。
    这几个数不是拟合出来的，是「一次事件该有的四个时间尺度」——
    和笔宽 0.052 一样属于世界常数。"""
    cols = cols4(0.25, 0.22, 1.0 / 3.0, 0.55)
    c = lstsq_nn(cols, t)
    return rel_err(t, combine(cols, c)), c


def fit_4free(t):
    """τ 也放开（多起点）。4 系数 + 4 尺度 = 8 个自由度，和 DCT8 对等，
    用来回答「4 项手工基的上限在哪」。"""
    best = (9e9, None)
    for t1 in (0.08, 0.15, 0.28, 0.5):
        for t2 in (0.08, 0.16, 0.28, 0.45):
            for T in (1.0, 1.0 / 2.0, 1.0 / 3.0, 1.0 / 4.5):
                for t4 in (0.25, 0.5, 1.0, 2.0):
                    cols = cols4(t1, t2, T, t4)
                    c = lstsq_nn(cols, t)
                    e = rel_err(t, combine(cols, c))
                    if e < best[0]:
                        best = (e, (t1, t2, T, t4, [round(v, 3) for v in c]))
    return best


# ---------------- 基 D/E：切比雪夫 ----------------
def cheb_cols(n, win=False):
    cols = []
    for k in range(n):
        col = []
        for s in S:
            x = 2.0 * s - 1.0
            col.append(math.cos(k * math.acos(max(-1.0, min(1.0, x)))))
        if win:
            col = [col[i] * S[i] * (1.0 - S[i]) for i in range(N)]
        cols.append(col)
    return cols


def fit_dct(t, n=8, win=False):
    cols = cheb_cols(n, win)
    c = lstsq_nn(cols, t)
    return rel_err(t, combine(cols, c)), c


# ---------------- 报告 ----------------
def line(name, t, e, extra=''):
    fit = None
    print('  %-6s %6.2f%%  %s' % (name, 100 * e, extra))


def main():
    print('=' * 78)
    print('时间基：s = t / T_end ∈ [0,1]，256 点。误差 = ||target − fit|| / ||target||')
    print('=' * 78)

    names = list(TARGETS.keys())
    rows = {}
    res = {}

    # A 现状
    for k in names:
        t = TARGETS[k]()
        e, p = fit_legacy(t)
        res[('A', k)] = e
        rows.setdefault('A', []).append((k, e, p))
    # B 4 项固定
    for k in names:
        t = TARGETS[k]()
        e, c = fit_4(t)
        res[('B', k)] = e
        rows.setdefault('B', []).append((k, e, c))
    # C 4 项自由
    for k in names:
        t = TARGETS[k]()
        e, p = fit_4free(t)
        res[('C', k)] = e
        rows.setdefault('C', []).append((k, e, p))
    # D DCT8
    for k in names:
        t = TARGETS[k]()
        e, c = fit_dct(t, 8, False)
        res[('D', k)] = e
        rows.setdefault('D', []).append((k, e, c))
    # E 加窗 DCT8
    for k in names:
        t = TARGETS[k]()
        e, c = fit_dct(t, 8, True)
        res[('E', k)] = e
        rows.setdefault('E', []).append((k, e, c))

    label = {'A': 'A 现状（grow+fade 两段）', 'B': 'B 4 项手工基（τ 为常数）',
             'C': 'C 4 项手工基（τ 自由）', 'D': 'D DCT8', 'E': 'E 加窗 DCT8（s(1−s)·T_k）'}

    print('\n%-34s' % '目标' + ''.join('%9s' % x for x in 'ABCDE'))
    for k in names:
        print('%-34s' % k + ''.join('%8.2f%%' % (100 * res[(x, k)]) for x in 'ABCDE'))

    print('\n%-34s' % '— 一次性事件平均' + ''.join(
        '%8.2f%%' % (100 * sum(res[(x, k)] for k in EVENTS) / len(EVENTS)) for x in 'ABCDE'))
    print('%-34s' % '— 一次性事件极差(pp)' + ''.join(
        '%9.1f' % (100 * (max(res[(x, k)] for k in EVENTS) - min(res[(x, k)] for k in EVENTS)))
        for x in 'ABCDE'))
    print('%-34s' % '— 含「充能」的平均' + ''.join(
        '%8.2f%%' % (100 * sum(res[(x, k)] for k in names) / len(names)) for x in 'ABCDE'))

    # 端点行为：包络在 s=0 必须为 0，否则点火瞬间闪一下
    print('\n端点与负值（包络不能负，s=0 处必须为 0）：')
    for x, fn in (('B', lambda t: fit_4(t)[1]),
                  ('C', lambda t: fit_4free(t)[1]),
                  ('D', lambda t: fit_dct(t, 8, False)[1]),
                  ('E', lambda t: fit_dct(t, 8, True)[1])):
        for k in ('火焰', '脉动'):
            t = TARGETS[k]()
            c = fn(t)
            cols = (cols4(0.25, 0.22, 1.0 / 3.0, 0.55) if x == 'B'
                    else cols4(c[0], c[1], c[2], c[3]) if x == 'C'
                    else cheb_cols(8, x == 'E'))
            fit = combine(cols, c[4] if x == 'C' else c)
            print('  %s %-4s  fit(0)=%.4f  min=%.4f  max=%.3f' %
                  (x, k, fit[0], min(fit), max(fit)))

    print('\n各基的系数（看「物理可解释性」）：')
    for k in ('火焰', '脉动', '充能'):
        t = TARGETS[k]()
        e4, c4 = fit_4(t)
        e5, c5 = fit_dct(t, 8, True)
        print('  %-4s  B: 阶跃%.2f 脉冲%.2f 窗%.2f 振荡%.2f    E: %s'
              % (k, c4[0], c4[1], c4[2], c4[3], ' '.join('%.2f' % v for v in c5)))

    print('\n现状默认参数（sigma=2.6, life=2.2, fadeT=0.75, T_end=2.95）的表现：')
    L, F, sig = 2.2 / 2.95, 0.75 / 2.95, 2.6 * 2.95
    m = [(1.0 - math.exp(-sig * s)) * (1.0 if s <= L else max(0.0, 1.0 - (s - L) / F))
         for s in S]
    for k in names:
        t = TARGETS[k]()
        print('  %-6s %6.2f%%' % (k, 100 * rel_err(t, m)))


if __name__ == '__main__':
    main()
