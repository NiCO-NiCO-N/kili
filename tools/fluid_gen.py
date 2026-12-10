"""PLAN §4(a)：程序化生成流场数据。

前面几轮的"目标"全是我手写的解析式 —— 那测的是"基能不能表示我的想象"，
不是"基能不能表示真实流场"。这里跑一个真模拟，把目标换成它。

2D stable fluids（子午面切片，x = 柱半径，y = 高度）：
  半拉格朗日平流 + 浮力 + 涡量约束 + 泊松投影去散度 + 底部热源
然后按轴对称铺回 3D（v_r 由 u 给、v_y 由 v 给），可直接喂 flowbasis_test 的基。

纯标准库。48×48、320 步，几十秒。
"""
import math
import os
import sys

NX, NY = 40, 40
H = 1.0 / (NX - 1)          # 网格间距（域 [0,1]²）
# 域的左边界是**对称轴**（x = 柱半径 0），源贴着轴在底部。
# 上一版把源放在域中心、只用右半边，径向尺度被压缩了 2.3 倍，拟合全是假的。
DT = 0.04
STEPS = 480

BUOY = 0.9                  # 浮力
DRAG = 3.5                  # 线性阻尼：终端速度 = BUOY·T/DRAG ≈ 0.26
SRC_R = 0.070               # 源半径
SRC_T = 1.0                 # 源温度（Dirichlet 设定，不累加）
SRC_D = 1.0                 # 源密度
SRC_V = 0.55                # 源区向上的**喷射速度**（Dirichlet）
# 只有浮力的模拟出来是"热对流胞"：热气体被阻尼拖住、周围冷气下沉，
# 场里正负交替，与射流基几乎正交。火焰的本质是"有源的射流 + 浮力加速"，
# 燃料是喷出来的，不是原地被加热的。
COOL = 0.15                 # 温度衰减（辐射）
DISS = 0.30                 # 密度消散
VORT = 0.35                 # 涡量约束强度（弱：制造顶部卷曲，强了会搅成噪声）


def idx(i, j):
    return j * NX + i


def bilerp(f, x, y):
    """x,y 是网格坐标（单位：格），带 clamp。"""
    x = 0.0 if x < 0 else (NX - 1.001 if x > NX - 1.001 else x)
    y = 0.0 if y < 0 else (NY - 1.001 if y > NY - 1.001 else y)
    i, j = int(x), int(y)
    fx, fy = x - i, y - j
    a = f[idx(i, j)]
    b = f[idx(i + 1, j)]
    c = f[idx(i, j + 1)]
    d = f[idx(i + 1, j + 1)]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def sample(f, x, y):
    """域坐标 [0,1] → 双线性。"""
    return bilerp(f, x * (NX - 1), y * (NY - 1))


def project(u, v, iters=35):
    """泊松投影：解 ∇²p = div，然后减去压力梯度。四周 Neumann，顶部开口。"""
    div = [0.0] * (NX * NY)
    for j in range(1, NY - 1):
        for i in range(1, NX - 1):
            div[idx(i, j)] = -0.5 * H * (
                (u[idx(i + 1, j)] - u[idx(i - 1, j)]) +
                (v[idx(i, j + 1)] - v[idx(i, j - 1)]))
    p = [0.0] * (NX * NY)
    for _ in range(iters):
        for j in range(1, NY - 1):
            for i in range(1, NX - 1):
                p[idx(i, j)] = 0.25 * (
                    p[idx(i - 1, j)] + p[idx(i + 1, j)] +
                    p[idx(i, j - 1)] + p[idx(i, j + 1)] + div[idx(i, j)])
    for j in range(1, NY - 1):
        for i in range(1, NX - 1):
            u[idx(i, j)] -= 0.5 * (p[idx(i + 1, j)] - p[idx(i - 1, j)]) / H
            v[idx(i, j)] -= 0.5 * (p[idx(i, j + 1)] - p[idx(i, j - 1)]) / H
    # 边界：左为对称轴（u=0、v 的 x 梯度为 0），右为固壁，下为地，顶为自由出流
    for j in range(NY):
        u[idx(0, j)] = 0.0
        v[idx(0, j)] = v[idx(1, j)]
        u[idx(NX - 1, j)] = 0.0
    for i in range(NX):
        v[idx(i, 0)] = 0.0
        v[idx(i, NY - 1)] = v[idx(i, NY - 2)]


def vorticity_confine(u, v, eps):
    """涡量约束：把涡量往涡量梯度方向推，防止数值扩散把卷曲抹平。"""
    w = [0.0] * (NX * NY)
    for j in range(1, NY - 1):
        for i in range(1, NX - 1):
            w[idx(i, j)] = 0.5 * (
                (v[idx(i + 1, j)] - v[idx(i - 1, j)]) -
                (u[idx(i, j + 1)] - u[idx(i, j - 1)])) / H
    for j in range(1, NY - 1):
        for i in range(1, NX - 1):
            gx = 0.5 * (abs(w[idx(i + 1, j)]) - abs(w[idx(i - 1, j)])) / H
            gy = 0.5 * (abs(w[idx(i, j + 1)]) - abs(w[idx(i, j - 1)])) / H
            m = math.hypot(gx, gy) + 1e-5
            u[idx(i, j)] += eps * DT * (gy / m) * w[idx(i, j)]
            v[idx(i, j)] -= eps * DT * (gx / m) * w[idx(i, j)]


def simulate(steps=STEPS, buoy=BUOY, vort=VORT, src_t=SRC_T, cool=COOL):
    u = [0.0] * (NX * NY)
    v = [0.0] * (NX * NY)
    d = [0.0] * (NX * NY)
    t = [0.0] * (NX * NY)

    for _ in range(steps):
        # 源：贴轴底部，温度/密度**设定**为满值（Dirichlet）。
        # 累加注入会每步涨、340 步后温度到 25，浮力加速度是 CFL 的 27 倍 —— 上一版就是这样炸的。
        for j in range(NY):
            for i in range(NX):
                x, y = i * H, j * H
                r2 = x * x + (y - 0.035) ** 2
                inj = math.exp(-r2 / (SRC_R * SRC_R))
                if inj > 0.30:
                    k = idx(i, j)
                    t[k] = src_t
                    d[k] = SRC_D

        # 源区喷射：给一个向上的 Dirichlet 速度，火焰才有柱状的"根"
        for j in range(NY):
            for i in range(NX):
                x, y = i * H, j * H
                r2 = x * x + (y - 0.035) ** 2
                if math.exp(-r2 / (SRC_R * SRC_R)) > 0.30:
                    v[idx(i, j)] = SRC_V

        # 浮力 + 阻尼：终端速度 = BUOY·T/DRAG，受 CFL 约束
        for j in range(NY):
            for i in range(NX):
                k = idx(i, j)
                v[k] += DT * (buoy * t[k] - 0.12 * d[k])
                v[k] -= DT * DRAG * v[k]
                u[k] -= DT * DRAG * u[k]

        vorticity_confine(u, v, vort)

        # 半拉格朗日平流
        un = [0.0] * (NX * NY)
        vn = [0.0] * (NX * NY)
        dn = [0.0] * (NX * NY)
        tn = [0.0] * (NX * NY)
        for j in range(NY):
            for i in range(NX):
                k = idx(i, j)
                xb = i - DT * u[k] / H
                yb = j - DT * v[k] / H
                un[k] = bilerp(u, xb, yb)
                vn[k] = bilerp(v, xb, yb)
                dn[k] = bilerp(d, xb, yb)
                tn[k] = bilerp(t, xb, yb)
        u, v, d, t = un, vn, dn, tn

        # 冷却 / 消散
        for k in range(NX * NY):
            t[k] *= (1.0 - cool * DT)
            d[k] *= (1.0 - DISS * DT)

        project(u, v)

    return u, v, d, t


def dump_png(u, v, d, path):
    """密度 + 速度方向画成图。

    左右镜像：模拟域的左边界是**对称轴**，直接画出来火焰贴着左边缘，看不出是羽流。
    镜像之后轴在中间，就是 3D 旋转体的一张切片。
    箭头颜色按背景亮度反转 —— 亮橙上画青线等于没画（上一版就是这样，箭头全看不见）。
    """
    try:
        from PIL import Image
    except ImportError:
        print('  (无 PIL，跳过出图)')
        return
    SC = 8
    WW = 2 * NX                      # 镜像后的格数
    im = Image.new('RGB', (WW * SC, NY * SC), (8, 10, 18))
    px = im.load()
    mx = max(d) or 1.0
    lum = [0.0] * (NX * NY)

    def put(gx, j, col):
        for dy in range(SC):
            yy = (NY - 1 - j) * SC + dy
            for dx in range(SC):
                px[gx * SC + dx, yy] = col

    for j in range(NY):
        for i in range(NX):
            k = idx(i, j)
            val = min(1.0, d[k] / mx)
            lum[k] = val
            r = int(255 * min(1.0, val * 1.7))
            g = int(190 * val ** 1.4)
            b = int(90 * val ** 2.2)
            put(NX - 1 - i, j, (r, g, b))       # 左半：镜像
            put(NX + i, j, (r, g, b))           # 右半：原图

    # 箭头：方向归一化后画固定长度 —— 按幅度定长的话，弱区只有一个点，看不出方向
    mxv = max(math.hypot(u[k], v[k]) for k in range(NX * NY)) or 1.0
    for j in range(0, NY, 2):
        for i in range(0, NX, 2):
            k = idx(i, j)
            mag = math.hypot(u[k], v[k])
            if mag < 1e-4:
                continue
            col = (0, 0, 0) if lum[k] > 0.45 else (150, 225, 255)
            ln = 0.6 + 1.5 * mag / mxv
            for side in (0, 1):
                du = (u[k] if side else -u[k]) / mag * ln
                dv = v[k] / mag * ln
                gx0 = (NX + i) if side else (NX - 1 - i)
                n = int(max(abs(du), abs(dv)) * SC) + 1
                for s in range(n + 1):
                    t = s / max(1, n)
                    xi = int((gx0 + du * t) * SC)
                    yi = int((NY - 1 - (j + dv * t)) * SC)
                    if 0 <= xi < WW * SC and 0 <= yi < NY * SC:
                        px[xi, yi] = col
    im.save(path)
    print('  出图 →', path)


def to_axisym(u, v, pts):
    """2D 子午面场 → 3D 轴对称：v = (u(r,y)·x/r, v(r,y), u(r,y)·z/r)。

    映射：模拟域 [0,1]² 的 x 当柱半径，中心 0.5 是轴 —— 所以 r 取 |x-0.5|·2。
    这样"火焰"在 3D 里是绕 y 轴的旋转体，与前面手写目标同构，可直接对比。
    """
    out = []
    for (x, y, z) in pts:
        rc = math.hypot(x, z)
        # 3D 的 (rc, y) → 模拟的 (rc/1.15, (y+1.15)/2.3)
        gx = rc / 1.15
        gy = 0.5 + 0.5 * y / 1.15
        ur = sample(u, gx, gy)
        vy = sample(v, gx, gy)
        if rc > 1e-6:
            out.append((ur * x / rc, vy, ur * z / rc))
        else:
            out.append((0.0, vy, 0.0))
    return out


def main():
    print('2D stable fluids: %dx%d, %d 步\n' % (NX, NY, STEPS))
    u, v, d, t = simulate()
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    dump_png(u, v, d, os.path.join(root, '_shots', 'fluid_flame.png'))
    print('  max|u|=%.3f  max|v|=%.3f  max d=%.3f  max t=%.3f'
          % (max(abs(a) for a in u), max(abs(a) for a in v), max(d), max(t)))

    # 直接跟 5 旋钮对比
    sys.path.insert(0, os.path.join(root, 'tools'))
    from flowbasis_test import PTS, flat, rel
    from flowtune import tune

    org = to_axisym(u, v, PTS)
    y = flat(org)
    e, c, p = tune(y, rounds=3)
    print('\n5 旋钮拟合真模拟火焰: %.2f%%' % (100 * e))
    print('  jet=%.2f/%.1f/%s  swirl=%.2f/%.1f  ring=%.2f/%.2f/%.2f  src=%.2f'
          % (p['jet'][0], p['jet'][1], p['jet'][2], p['swirl'][0], p['swirl'][1],
             p['ring'][0], p['ring'][1], p['ring'][2], p['src']))
    print('  c = ' + '  '.join('%+.2f' % v for v in c) + '   L1=%.2f' % sum(abs(x) for x in c))


if __name__ == '__main__':
    main()
