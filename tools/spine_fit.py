"""脊线值多少：把「原点」从一条竖直轴换成一条随高度弯的曲线。

`origin_test.py` 量的是密度的 θ 模态（横风：绕轴 44.4% → 绕脊线 2.6%）。
但模态只是间接证据 —— 这里量真正要紧的那个数：**速度场的拟合误差**。

同一批采样点、同一个六旋钮基、同一套坐标下降，只改「基函数在哪里求值」：

  A 绕轴（现状）        0 个数
  B 整体重心            2 个数（常数偏移）
  C 脊线·分段线性        2×K 个数
  D 脊线·二次多项式      6 个数（shader 友好）
  E 脊线 + 局部坐标系倾斜 6 个数 + 每高度 1 个角度（切线方向）

E 的动机：横风把羽流吹弯之后，**速度不再朝上，而是朝着脊线的切线**。
只平移原点（C/D）能让「柱子在哪」对上，但基里的射流仍然笔直朝 ŷ，
所以 E 才是完整的那一步 —— 平移 + 旋转 = 一个随高度走的局部坐标系。

采样与目标的关系：
  位置：基函数在**局部坐标**求值     col(p_local)
  速度：目标速度也转到**局部坐标**   v_local = R(α)·v_world
误差在局部坐标里算（旋转是等距变换，与在世界坐标里算等价）。
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__))))

import flowbasis_test as FB
import flowtune as FT
from flowbasis_test import PTS, flat, rel, lstsq
from fluid3d_eval import Field
from fluid3d_fit import sample_vec

YB0, YB1 = -0.95, 0.95


def peak_of(f):
    p = 0.0
    for b in range(0, f.N ** 3, 7):
        if f.d[b] > p:
            p = f.d[b]
    return p


def bands(f, cut, nb=10):
    """分带密度重心：返回 [(y_center, x, z, mass)]，只保留有信号的带。"""
    N, H, B = f.N, f.H, f.BOX
    acc = [[0.0, 0.0, 0.0] for _ in range(nb)]
    for j in range(N):
        y = -B + j * H
        bi = int((y - YB0) / (YB1 - YB0) * nb)
        if bi < 0 or bi >= nb:
            continue
        a = acc[bi]
        for i in range(N):
            x = -B + i * H
            base = (j * N + i) * N
            for k in range(N):
                d = f.d[base + k]
                if d <= cut:
                    continue
                a[0] += d * x
                a[1] += d * (-B + k * H)
                a[2] += d
    out = []
    for bi, (sx, sz, sw) in enumerate(acc):
        if sw <= 1e-9:
            continue
        out.append((YB0 + (YB1 - YB0) * (bi + 0.5) / nb, sx / sw, sz / sw, sw))
    return out


def polyfit(bs, deg=2, axis=1):
    n = deg + 1
    A = [[0.0] * n for _ in range(n)]
    b = [0.0] * n
    for (y, sx, sz, w) in bs:
        v = [y ** t for t in range(n)]
        val = sx if axis == 1 else sz
        for i in range(n):
            b[i] += w * v[i] * val
            for j in range(n):
                A[i][j] += w * v[i] * v[j]
    for i in range(n):
        p = max(range(i, n), key=lambda r: abs(A[r][i]))
        A[i], A[p] = A[p], A[i]
        b[i], b[p] = b[p], b[i]
        if abs(A[i][i]) < 1e-12:
            continue
        for r in range(i + 1, n):
            k = A[r][i] / A[i][i]
            for c in range(i, n):
                A[r][c] -= k * A[i][c]
            b[r] -= k * b[i]
    c = [0.0] * n
    for i in range(n - 1, -1, -1):
        if abs(A[i][i]) < 1e-12:
            continue
        c[i] = (b[i] - sum(A[i][j] * c[j] for j in range(i + 1, n))) / A[i][i]
    return c


def piecewise(bs):
    ys = [b[0] for b in bs]
    xs = [b[1] for b in bs]
    zs = [b[2] for b in bs]

    def fn(y):
        if y <= ys[0]:
            return xs[0], zs[0]
        if y >= ys[-1]:
            return xs[-1], zs[-1]
        for t in range(len(ys) - 1):
            if ys[t] <= y <= ys[t + 1]:
                w = (y - ys[t]) / (ys[t + 1] - ys[t])
                return (xs[t] * (1 - w) + xs[t + 1] * w,
                        zs[t] * (1 - w) + zs[t + 1] * w)
        return xs[-1], zs[-1]
    return fn


def polyfn(cx, cz):
    def fn(y):
        return (sum(c * y ** i for i, c in enumerate(cx)),
                sum(c * y ** i for i, c in enumerate(cz)))
    return fn


def poly_slope(cx):
    """d(spine_x)/dy。"""
    def fn(y):
        return sum(i * c * y ** (i - 1) for i, c in enumerate(cx) if i >= 1)
    return fn


def cols_from(p, jdir=False):
    jr, jsp, jm = p['jet']
    jet = FB.col_jet(jr, jsp, mode=jm)
    cols = [jet]
    if jdir:
        # 射流的方向也让它拟合：同一个包络，指向 x̂ / ẑ 各一列。
        # 基里射流钉死朝 ŷ，而横风把羽流吹成「整体平移 + 横向速度」，
        # 这一列就是「射流朝哪」这个自由度 —— 不是新形状，是给形状加一个朝向。
        cols.append([(c[1], 0.0, 0.0) for c in jet])
        cols.append([(0.0, 0.0, c[1]) for c in jet])
    return cols + [FB.col_vortex_fl(*p['swirl']), FB.col_src(p['src']),
                   FB.col_ring(*p['ring']), FB.col_shear('x')]


def _fit_vec(cols, c, n):
    out = [0.0] * (3 * n)
    for j, col in enumerate(cols):
        if c[j] == 0.0:
            continue
        fc = flat(col)
        cj = c[j]
        for i in range(3 * n):
            out[i] += cj * fc[i]
    return out


def _unflat(f):
    return [(f[3 * i], f[3 * i + 1], f[3 * i + 2]) for i in range(len(f) // 3)]


def comp_err(tgt_flat, fit_flat):
    """分分量误差：u/v/w 各自的 ‖e‖/‖t‖，以及该分量占目标能量的比例。"""
    n = len(tgt_flat) // 3
    out = []
    for d in range(3):
        te = tt = 0.0
        for i in range(n):
            t = tgt_flat[3 * i + d]
            e = t - fit_flat[3 * i + d]
            te += e * e
            tt += t * t
        out.append((math.sqrt(te) / max(math.sqrt(tt), 1e-12), tt))
    tot = sum(x[1] for x in out) or 1.0
    return [(e, 100 * w / tot) for (e, w) in out]


def _solve_cols(p, y, jdir):
    """用完整列集（含射流朝向）解一次，形状参数由坐标下降挑。"""
    cols = cols_from(p, jdir)
    c = lstsq([flat(x) for x in cols], y)
    n = len(cols[0])
    return rel(_unflat(y), _unflat(_fit_vec(cols, c, n))), c


def run(f, spine, slope, tilt, pts=None, rounds=2, jdir=False):
    """spine=None 表示绕轴；tilt=True 时位置与速度都转到局部坐标系。

    pts 可以是一个**子集**（比如排除源区）—— 源区是硬 Dirichlet 边界，
    它的速度是手按进去的，不是流场结构，算在误差里会把所有配置一起拉黑。
    """
    pts = PTS if pts is None else pts
    n = len(pts)
    loc, alphas = [], []
    for (x, y, z) in pts:
        if spine is None:
            loc.append((x, y, z))
            alphas.append(0.0)
        else:
            sx, sz = spine(y)
            a = math.atan(slope(y)) if tilt else 0.0
            dx = x - sx
            ca, sa = math.cos(a), math.sin(a)
            loc.append((dx * ca, y + dx * sa, z - sz))
            alphas.append(a)

    tgt = []
    for i, (vx, vy, vz) in enumerate(sample_vec(f, pts)):
        a = alphas[i]
        ca, sa = math.cos(a), math.sin(a)
        tgt.append((vx * ca - vy * sa, vx * sa + vy * ca, vz))
    y = flat(tgt)

    old = (FB.PTS, FT.PTS, FT.M, FT.solve5)
    FB.PTS, FT.PTS, FT.M = loc, loc, n
    # 形状参数必须在完整列集上挑。先按 5 列挑形状、事后补两列，
    # 等于让射流宽度只服务 v_y —— 实测 F 只降 1.0pp，就是这么假掉的。
    FT.solve5 = lambda pp, yy: _solve_cols(pp, yy, jdir)
    try:
        e0, _, p = FT.tune(y, rounds=rounds)
        cols = cols_from(p, jdir)
        c = lstsq([flat(x) for x in cols], y)
        e = rel(tgt, _unflat(_fit_vec(cols, c, n)))
        consts = [[(1.0, 0.0, 0.0)] * n, [(0.0, 1.0, 0.0)] * n, [(0.0, 0.0, 1.0)] * n]
        c2 = lstsq([flat(x) for x in cols + consts], y)
        e2 = rel(tgt, _unflat(_fit_vec(cols + consts, c2, n)))
        ce = comp_err(y, _fit_vec(cols, c, n))
        jv = (c[1], c[0], c[2]) if jdir else (0.0, c[0], 0.0)
        nv = math.sqrt(sum(v * v for v in jv)) or 1.0
        jdir_n = tuple(v / nv for v in jv)
    finally:
        FB.PTS, FT.PTS, FT.M, FT.solve5 = old
    return e, e2, sum(abs(v) for v in c), p, ce, jdir_n


def main():
    names = sys.argv[1:] or ['_c_0.15_0', '_c_0_0']
    for nm in names:
        f = Field('_shots/%s.bin' % nm)
        cut = peak_of(f) * 0.08
        bs = bands(f, cut, nb=10)
        sw = sum(b[3] for b in bs)
        gx = sum(b[1] * b[3] for b in bs) / sw
        gz = sum(b[2] * b[3] for b in bs) / sw
        cx = polyfit(bs, 2, 1)
        cz = polyfit(bs, 2, 2)
        # 源区：y 低 + 半径小。这是硬 Dirichlet，速度是手按进去的。
        sub = [q for q in PTS if not (q[1] < -0.70 and math.hypot(q[0], q[2]) < 0.45)]
        print('=== %s  重心 x=%+.3f z=%+.3f  分带 %d 个' % (nm, gx, gz, len(bs)))
        print('    脊线二次：x(y) = %+.3f %+.3f·y %+.3f·y²' % tuple(cx))
        print('    采样点 %d（全） / %d（排除源区）' % (len(PTS), len(sub)))

        cfgs = [
            ('A 绕轴（现状）', None, None, False, False),
            ('B 整体重心', lambda y: (gx, gz), lambda y: 0.0, False, False),
            ('C 脊线·分段线性', piecewise(bs), lambda y: 0.0, False, False),
            ('D 脊线·二次', polyfn(cx, cz), lambda y: 0.0, False, False),
            ('E 脊线+倾斜（局部系）', polyfn(cx, cz), poly_slope(cx), True, False),
            ('G 脊线+射流朝向自由', polyfn(cx, cz), lambda y: 0.0, False, True),
        ]
        for label, pts in (('全部采样点', PTS), ('排除源区', sub)):
            print('  -- %s' % label)
            print('    %-22s %8s %9s %7s   %-22s %s'
                  % ('原点 / 射流朝向', '误差', '+均匀平流', 'Σ|c|',
                     '分量误差 u/v/w (能量%)', '射流方向'))
            base = None
            for tag, sp, sl, tl, jd in cfgs:
                e, e2, sc, p, ce, jd_n = run(f, sp, sl, tl, pts=pts, jdir=jd)
                if base is None:
                    base = e
                print('    %-22s %7.2f%% %8.2f%% %7.2f   %.0f/%.0f/%.0f (%.0f/%.0f/%.0f)  (%+.2f,%+.2f,%+.2f) %+5.1fpp'
                      % (tag, 100 * e, 100 * e2, sc,
                         100 * ce[0][0], 100 * ce[1][0], 100 * ce[2][0],
                         ce[0][1], ce[1][1], ce[2][1],
                         jd_n[0], jd_n[1], jd_n[2], 100 * (e - base)))
        print()


if __name__ == '__main__':
    main()
