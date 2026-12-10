"""P4 流场基：先量化，再决定往 shader 里加什么。

P3 的教训在这里必须先兑现：**目标不能由候选基生成**。
所以目标场全部用柱坐标解析式写（火焰/烟/龙卷/爆炸/雷电），
候选基用球坐标与笛卡尔原语（源 / 涡 / 剪切 / 涡环 / 噪声）——
两者的函数族不同、尺度不同，拟合误差才有信息量。

三条误差分开报，混在一起会误判：
  err_all  ‖v − Σcφ‖ / ‖v‖         含噪声
  err_org  ‖v_org − Σcφ‖ / ‖v_org‖ 只比组织化部分
  noise    ‖v_noise‖ / ‖v‖          不可约的地板

判据不是「err_all 小」，是「err_org 接近 noise 地板」——
即基已经吃掉了所有可表达的结构，剩下的只是宽带湍流。
纯标准库。
"""
import math

# ---------------------------------------------------------------- 采样网格

N = 16          # 每轴格点数 → 4096 点，球内约 2700
BOX = 1.15      # 与 shader 的 BOUND=1.22 同量级

PTS = []
for _i in range(N):
    _x = -BOX + 2.0 * BOX * _i / (N - 1.0)
    for _j in range(N):
        _y = -BOX + 2.0 * BOX * _j / (N - 1.0)
        for _k in range(N):
            _z = -BOX + 2.0 * BOX * _k / (N - 1.0)
            if _x * _x + _y * _y + _z * _z <= BOX * BOX:
                PTS.append((_x, _y, _z))
M = len(PTS)


# ---------------------------------------------------------------- 线性代数

def dot(a, b):
    s = 0.0
    for i in range(len(a)):
        s += a[i] * b[i]
    return s


def norm(a):
    return math.sqrt(dot(a, a))


def lstsq(cols, y):
    """改进 Gram-Schmidt。过完备字典（近似共线的列）下比正规方程稳。"""
    m = len(cols)
    Q, R = [], [[0.0] * m for _ in range(m)]
    for j in range(m):
        v = list(cols[j])
        for i in range(len(Q)):
            r = dot(Q[i], v)
            R[i][j] = r
            for k in range(len(v)):
                v[k] -= r * Q[i][k]
        nv = norm(v)
        if nv < 1e-7 * max(1.0, norm(cols[j])):
            R[j][j] = 0.0
            Q.append([0.0] * len(v))
        else:
            R[j][j] = nv
            Q.append([t / nv for t in v])
    qty = [dot(Q[i], y) for i in range(m)]
    c = [0.0] * m
    for i in range(m - 1, -1, -1):
        if R[i][i] < 1e-12:
            c[i] = 0.0
            continue
        s = qty[i] - sum(R[i][j] * c[j] for j in range(i + 1, m))
        c[i] = s / R[i][i]
    return c


def flat(vec3list):
    out = []
    for (a, b, c) in vec3list:
        out.append(a)
        out.append(b)
        out.append(c)
    return out


def rel(a, b):
    """‖a − b‖ / ‖a‖（拍平后）。"""
    fa, fb = flat(a), flat(b)
    d = [fa[i] - fb[i] for i in range(len(fa))]
    na = norm(fa)
    return norm(d) / max(na, 1e-12)


def scale(v, k):
    return [(a * k, b * k, c * k) for (a, b, c) in v]


def add(*vs):
    out = []
    for i in range(len(vs[0])):
        out.append((sum(v[i][0] for v in vs),
                    sum(v[i][1] for v in vs),
                    sum(v[i][2] for v in vs)))
    return out


# ---------------------------------------------------------------- 噪声

def _hash(i, j, k, seed):
    n = (i * 73856093) ^ (j * 19349663) ^ (k * 83492791) ^ (seed * 2654435761)
    n &= 0x7FFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0x7FFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 32767.5 - 1.0


def _smooth(t):
    return t * t * (3.0 - 2.0 * t)


def vnoise(x, y, z, seed=0):
    """三线性插值的值噪声，输出 [-1,1]。"""
    i, j, k = math.floor(x), math.floor(y), math.floor(z)
    fx, fy, fz = _smooth(x - i), _smooth(y - j), _smooth(z - k)
    c = []
    for dk in (0, 1):
        for dj in (0, 1):
            for di in (0, 1):
                c.append(_hash(i + di, j + dj, k + dk, seed))
    # 索引：c[dk*4 + dj*2 + di]
    x00 = c[0] + (c[1] - c[0]) * fx
    x10 = c[2] + (c[3] - c[2]) * fx
    x01 = c[4] + (c[5] - c[4]) * fx
    x11 = c[6] + (c[7] - c[6]) * fx
    y0 = x00 + (x10 - x00) * fy
    y1 = x01 + (x11 - x01) * fy
    return y0 + (y1 - y0) * fz


def turb3(p, seed, octaves=3, f0=2.2):
    """三分量湍流：多八度叠加，幅度按 1/2^n。这是目标里不可约的那部分。"""
    x, y, z = p
    out = [0.0, 0.0, 0.0]
    amp, f = 1.0, f0
    tot = 0.0
    for o in range(octaves):
        out[0] += amp * vnoise(x * f, y * f, z * f, seed + o * 17)
        out[1] += amp * vnoise(x * f + 5.3, y * f + 1.7, z * f + 9.1, seed + o * 17 + 3)
        out[2] += amp * vnoise(x * f + 2.9, y * f + 7.4, z * f + 4.6, seed + o * 17 + 7)
        tot += amp
        amp *= 0.5
        f *= 2.0
    return (out[0] / tot, out[1] / tot, out[2] / tot)


# ---------------------------------------------------------------- 目标（柱坐标解析式）

def _clamp(v, a=0.0, b=1.0):
    return a if v < a else (b if v > b else v)


def _ss(e0, e1, x):
    t = _clamp((x - e0) / (e1 - e0))
    return t * t * (3.0 - 2.0 * t)


def _ring_field(R, Y, a, amp, pts):
    """绕 (r=R, y=Y) 的圆环、环轴为 y 的涡环。子午面内是闭合环流。"""
    out = []
    for (x, y, z) in pts:
        rc = math.hypot(x, z)
        s, t = rc - R, y - Y
        psi = math.exp(-(s * s + t * t) / (a * a))
        vs = 2.0 * t / (a * a) * psi * amp
        vt = -2.0 * s / (a * a) * psi * amp
        if rc > 1e-6:
            ur, uz = x / rc, z / rc
            out.append((vs * ur, vt, vs * uz))
        else:
            out.append((0.0, vt, 0.0))
    return out


def _cyl_to_xyz(pts, vr, vt, vth):
    """柱坐标三分量 → 笛卡尔。vth 为绕 +y 的逆时针环向分量。"""
    out = []
    for i, (x, y, z) in enumerate(pts):
        rc = math.hypot(x, z)
        if rc > 1e-6:
            ur, uz = x / rc, z / rc
            utx, utz = z / rc, -x / rc       # ŷ × r̂
            out.append((vr[i] * ur + vth[i] * utx, vt[i], vr[i] * uz + vth[i] * utz))
        else:
            out.append((0.0, vt[i], 0.0))
    return out


def target_flame(noise_amp=0.10, seed=11):
    """火焰：底重顶轻的上升 + 火焰面上的夹带 + 弱旋转。

    宽度用**锥形** σ(y) = 0.26 + 0.55y（顶部 3 倍宽）——浮力羽流的宽度
    随高度近似线性增长。上一版用 σ² 线性增长（扩散解），顶部只宽 1.55 倍，
    结果射流族怎么调都对不上：不是基不行，是目标的形式不够物理。
    """
    org, nz = [], []
    for (x, y, z) in PTS:
        rc = math.hypot(x, z)
        u = _clamp(y / 1.10)
        sig = 0.26 + 0.55 * max(0.0, y)
        env = math.exp(-rc * rc / (sig * sig))
        vy = 1.55 * env * (1.0 - u) ** 0.7
        # 夹带峰值在 rc≈0.45（火焰面），不是原点 —— 原点源写不出这个
        vr = 0.80 * (rc / 0.45) * math.exp(-rc * rc / 0.26) * (1.0 - 0.55 * u) * _ss(-0.55, 0.15, y)
        vth = 0.50 * (rc / 0.50) * math.exp(-rc * rc / 0.30) * math.exp(-((y - 0.25) / 0.55) ** 2)
        org.append((vr, vy, vth))            # 先存柱坐标分量，下面转换
    # 柱→笛卡尔（手写一遍，避免多一次列表构建）
    org3 = []
    for i, (x, y, z) in enumerate(PTS):
        rc = math.hypot(x, z)
        vr, vy, vth = org[i]
        if rc > 1e-6:
            ur, uz = x / rc, z / rc
            utx, utz = z / rc, -x / rc
            org3.append((vr * ur + vth * utx, vy, vr * uz + vth * utz))
        else:
            org3.append((0.0, vy, 0.0))
    for p in PTS:
        nz.append(turb3(p, seed, 3, 2.2))
    return org3, [(a * noise_amp, b * noise_amp, c * noise_amp) for (a, b, c) in nz]


def target_smoke(noise_amp=0.14, seed=23):
    """烟（蘑菇云）：慢上升 + 强涡环 + 中心回流。"""
    org = []
    for (x, y, z) in PTS:
        rc = math.hypot(x, z)
        vy = 0.55 * math.exp(-rc * rc / 0.55) * math.exp(-((y - 0.55) / 0.70) ** 2)
        vr = -0.42 * math.exp(-rc * rc / 0.30) * _ss(-0.6, 0.1, y)   # 内侧下沉
        org.append((vr, vy, 0.0))
    ring = _ring_field(0.62, 0.30, 0.34, 0.95, PTS)
    base = _cyl_to_xyz(PTS, [o[0] for o in org], [o[1] for o in org], [0.0] * M)
    org3 = add(base, ring)
    nz = [turb3(p, seed, 3, 1.8) for p in PTS]
    return org3, [(a * noise_amp, b * noise_amp, c * noise_amp) for (a, b, c) in nz]


def target_tornado(noise_amp=0.12, seed=31):
    """龙卷：强环向（峰值在 rc≈0.35）+ 上升 + 靠近轴的下洗。"""
    vr_l, vy_l, vth_l = [], [], []
    for (x, y, z) in PTS:
        rc = math.hypot(x, z)
        u = _clamp(y / 1.10)
        core = (rc / 0.35) * math.exp(-rc * rc / 0.16)
        vth_l.append(1.45 * core * (1.0 - 0.25 * u))
        vy_l.append(0.60 * math.exp(-rc * rc / 0.20) * (1.0 - u) ** 0.5)
        vr_l.append(-0.35 * math.exp(-rc * rc / 0.05) * _ss(-0.8, 0.2, y))
    org3 = _cyl_to_xyz(PTS, vr_l, vy_l, vth_l)
    nz = [turb3(p, seed, 3, 2.6) for p in PTS]
    return org3, [(a * noise_amp, b * noise_amp, c * noise_amp) for (a, b, c) in nz]


def target_blast(noise_amp=0.09, seed=41):
    """爆炸冲击：壳状源 + 少量旋转。原点源写不出壳状。

    壳参数刻意取 (0.62, 0.17)，与基里的 (0.55, 0.20) / (0.80, 0.28) 都不同 ——
    参数撞上会让误差假性归零，那是"用基生成目标"，不是拟合。
    """
    org3, nz = [], []
    for (x, y, z) in PTS:
        r = math.sqrt(x * x + y * y + z * z)
        if r < 1e-6:
            org3.append((0.0, 0.0, 0.0))
            continue
        amp = 1.35 * math.exp(-((r - 0.62) / 0.17) ** 2)
        ur, uy, uz = x / r, y / r, z / r
        org3.append((ur * amp, uy * amp, uz * amp))
    nz = [turb3(p, seed, 3, 3.0) for p in PTS]
    return org3, [(a * noise_amp, b * noise_amp, c * noise_amp) for (a, b, c) in nz]


def target_bolt(noise_amp=0.50, seed=53):
    """雷电：细通道（半径 ~0.06）的径向冲击 + 通道内上冲 + 宽带噪声。

    注意这是**故意留的边界案例**：通道半径 0.06 在 BOX=1.15 的网格上不到一个格点，
    任何以 0.3 为尺度的高斯基都够不着。它测的不是"基够不够好"，
    而是"这个基该不该管雷电"。
    """
    org3, nz = [], []
    for (x, y, z) in PTS:
        rc = math.hypot(x, z)
        u = _clamp(y / 1.10)
        burst = 1.25 * math.exp(-rc * rc / 0.0036) * (1.0 - u)
        up = 0.85 * math.exp(-rc * rc / 0.010)
        if rc > 1e-6:
            ur, uz = x / rc, z / rc
            org3.append((ur * burst, up, uz * burst))
        else:
            org3.append((0.0, up, 0.0))
    nz = [turb3(p, seed, 4, 4.5) for p in PTS]
    return org3, [(a * noise_amp, b * noise_amp, c * noise_amp) for (a, b, c) in nz]


TARGETS = {
    '火焰': target_flame,
    '烟': target_smoke,
    '龙卷': target_tornado,
    '爆炸': target_blast,
    '雷电': target_bolt,
}
EVENTS = ['火焰', '烟', '龙卷', '爆炸']


# ---------------------------------------------------------------- 候选基

def col_noise(f=3.0, seed=7):
    return [turb3(p, seed, 1, f) for p in PTS]


def col_src(sig):
    """原点源：v = r̂·exp(−r²/σ²)。σ 是唯一参数。"""
    out = []
    for (x, y, z) in PTS:
        r = math.sqrt(x * x + y * y + z * z)
        if r < 1e-6:
            out.append((0.0, 0.0, 0.0))
            continue
        a = math.exp(-r * r / (sig * sig))
        out.append((x / r * a, y / r * a, z / r * a))
    return out


def col_src_ell(sr, sy):
    """各向异性源：方向仍是球径向 r̂，包络是椭球高斯。
    只放 anisotropic 包络还不够 —— 方向场本身决定了赤道面没有竖向分量。"""
    out = []
    for (x, y, z) in PTS:
        r = math.sqrt(x * x + y * y + z * z)
        if r < 1e-6:
            out.append((0.0, 0.0, 0.0))
            continue
        a = math.exp(-(x * x + z * z) / (sr * sr) - y * y / (sy * sy))
        out.append((x / r * a, y / r * a, z / r * a))
    return out


def col_jet(sr, spread, p=0.7, ytop=1.10, mode='cone'):
    """射流：v = ŷ·exp(−rc²/s²)·(1−u)^p。

    spread 是**扩张角**——火焰从底到顶变宽，固定 σ 的射流写不出这个。
    两种扩张形式都要有，它们都物理，是不同机制：
      mode='cone'   s = sr(1+spread·u)         锥面（浮力羽流，宽 ∝ 高度）
      mode='lin'    s² = sr²(1+spread·u)       方差线性增长（湍流扩散，σ² = σ0²+2Dt）
    只给一种就会在另一种上系统性偏差 —— 这和径向"3 个高斯"是同一件事。
    p 是纵剖面形状：p=0.7 是"底重顶轻"。
    源在赤道面没有竖向速度，而火焰/烟/龙卷的主分量都是竖向 —— 这就是缺它的原因。
    """
    out = []
    for (x, y, z) in PTS:
        rc = math.hypot(x, z)
        u = _clamp(y / ytop)
        if mode == 'cone':
            s2 = (sr * (1.0 + spread * u)) ** 2
        else:
            s2 = sr * sr * (1.0 + spread * u)
        a = math.exp(-rc * rc / s2) * max(0.0, 1.0 - u) ** p
        out.append((0.0, a, 0.0))
    return out


def col_shell(rs, a):
    """壳状源：v = r̂·exp(−(r−rs)²/a²)。冲击波。

    源族（峰值在 r=0）写不出峰值在 r=rs 的壳 —— 上一轮实测它是靠
    src0.30=−5.73 / src0.55=+4.22 大数相消硬拼的，系数已经病态。
    """
    out = []
    for (x, y, z) in PTS:
        r = math.sqrt(x * x + y * y + z * z)
        if r < 1e-6:
            out.append((0.0, 0.0, 0.0))
            continue
        amp = math.exp(-((r - rs) / a) ** 2)
        out.append((x / r * amp, y / r * amp, z / r * amp))
    return out


def col_vortex(sig, h):
    """绕 y 轴的涡：环向 + 涡核用 rc/(rc+eps) 消奇异（刚体旋转）。"""
    out = []
    for (x, y, z) in PTS:
        rc = math.hypot(x, z)
        a = math.exp(-rc * rc / (sig * sig)) * math.exp(-y * y / (h * h))
        core = rc / math.sqrt(rc * rc + 0.02)
        a *= core
        if rc < 1e-6:
            out.append((0.0, 0.0, 0.0))
            continue
        out.append((z / rc * a, 0.0, -x / rc * a))
    return out


def col_vortex_fl(sig, p=0.5, ytop=1.10):
    """纵剖面换成 (1−u)^p 的涡：龙卷从底到顶只慢衰减，高斯钟形太窄。"""
    out = []
    for (x, y, z) in PTS:
        rc = math.hypot(x, z)
        u = _clamp(y / ytop)
        a = math.exp(-rc * rc / (sig * sig)) * max(0.0, 1.0 - u) ** p
        a *= rc / math.sqrt(rc * rc + 0.02)
        if rc < 1e-6:
            out.append((0.0, 0.0, 0.0))
            continue
        out.append((z / rc * a, 0.0, -x / rc * a))
    return out


def col_shear(axis):
    """沿 y 的速度随 x（或 z）线性变化：风把火焰吹歪。"""
    out = []
    for (x, y, z) in PTS:
        s = x if axis == 'x' else z
        out.append((s, 0.0, 0.0))
    return out


def col_ring(R, Y, a):
    return _ring_field(R, Y, a, 1.0, PTS)


def col_rot(axis):
    """刚体旋转（低阶无散项）。"""
    out = []
    for (x, y, z) in PTS:
        if axis == 'y':
            out.append((z, 0.0, -x))
        elif axis == 'x':
            out.append((0.0, -z, y))
        else:
            out.append((-y, x, 0.0))
    return out


def col_grad(name):
    """球谐（l≤2）的梯度 = 无旋低阶基。"""
    out = []
    for (x, y, z) in PTS:
        if name == 'x':
            v = (1.0, 0.0, 0.0)
        elif name == 'y':
            v = (0.0, 1.0, 0.0)
        elif name == 'z':
            v = (0.0, 0.0, 1.0)
        elif name == 'xy':
            v = (y, x, 0.0)
        elif name == 'yz':
            v = (0.0, z, y)
        elif name == 'zx':
            v = (z, 0.0, x)
        elif name == 'x2y2':
            v = (2.0 * x, -2.0 * y, 0.0)
        elif name == '3z2':
            v = (-2.0 * x, -2.0 * y, 4.0 * z)
        out.append(v)
    return out


def basis(name):
    """返回 (列名列表, 列列表)。"""
    if name == 'A 现状':
        return ['noise'], [col_noise(3.0)]
    if name == 'B 4原语':
        names = ['src0.5', 'vtx0.5', 'shX', 'shZ', 'noise']
        cols = [col_src(0.5), col_vortex(0.5, 0.8), col_shear('x'), col_shear('z'), col_noise(3.0)]
        return names, cols
    if name == 'C 12项':
        names, cols = [], []
        for s in (0.30, 0.55, 0.85):
            names.append('src%.2f' % s); cols.append(col_src(s))
        for s, h in ((0.30, 0.6), (0.55, 1.1)):
            names.append('vtx%.2f/%.1f' % (s, h)); cols.append(col_vortex(s, h))
        names += ['shX', 'shZ']; cols += [col_shear('x'), col_shear('z')]
        for R, Y in ((0.45, 0.15), (0.45, 0.45), (0.70, 0.30), (0.70, 0.60)):
            names.append('ring%.2f/%.2f' % (R, Y)); cols.append(col_ring(R, Y, 0.28))
        names.append('noise'); cols.append(col_noise(3.0))
        return names, cols
    if name == 'F +射流':
        """C 加射流族：补上"赤道面没有竖向分量"这个结构性缺口。"""
        n0, c0 = basis('C 12项')
        names, cols = list(n0), list(c0)
        for sr, sp in ((0.28, 0.0), (0.45, 0.0), (0.30, 0.9), (0.55, 0.9)):
            names.append('jet%.2f/%.1f' % (sr, sp))
            cols.append(col_jet(sr, sp))
        for sr, sp in ((0.32, 1.6), (0.50, 2.4)):
            names.append('jetL%.2f/%.1f' % (sr, sp))
            cols.append(col_jet(sr, sp, mode='lin'))
        for rs, a in ((0.55, 0.20), (0.80, 0.28)):
            names.append('sh%.2f/%.2f' % (rs, a)); cols.append(col_shell(rs, a))
        return names, cols
    if name == 'G 全换族':
        """按实测重建原语表：射流（主）+ 涡（纵剖面也换）+ 椭球源 + 剪切 + 涡环 + 噪声。"""
        names, cols = [], []
        for sr, sp in ((0.26, 0.0), (0.42, 0.0), (0.28, 1.0), (0.52, 1.0), (0.38, 0.5)):
            names.append('jet%.2f/%.1f' % (sr, sp)); cols.append(col_jet(sr, sp))
        for sr, sy in ((0.28, 0.35), (0.50, 0.70)):
            names.append('srcE%.2f/%.2f' % (sr, sy)); cols.append(col_src_ell(sr, sy))
        for sg, p in ((0.30, 0.5), (0.55, 0.5), (0.40, 1.2)):
            names.append('vtx%.2f/%.1f' % (sg, p)); cols.append(col_vortex_fl(sg, p))
        names += ['shX', 'shZ']; cols += [col_shear('x'), col_shear('z')]
        for R, Y in ((0.45, 0.15), (0.70, 0.30), (0.70, 0.60)):
            names.append('ring%.2f/%.2f' % (R, Y)); cols.append(col_ring(R, Y, 0.30))
        names.append('noise'); cols.append(col_noise(3.0))
        return names, cols
    if name == 'I 4旋钮':
        """最小可用集：每个原语**只留一个**，形状参数固定，只有幅度可调。
        这是 shader 里真能实现的东西 —— 4 个 exp，每采样点 4 次。
        它回答的不是"能不能 8%"，是"只有 4 个旋钮时错在哪"。"""
        names = ['jet', 'swirl', 'src', 'ring']
        cols = [col_jet(0.45, 1.2), col_vortex_fl(0.40, 0.4), col_src(0.55),
                col_ring(0.60, 0.30, 0.25)]
        return names, cols
    if name == 'J 6旋钮':
        """4 旋钮 + 两种"形状变体"（射流的扩散式扩张、壳状源）。"""
        n0, c0 = basis('I 4旋钮')
        names, cols = list(n0), list(c0)
        names += ['jetL', 'shell']
        cols += [col_jet(0.38, 2.2, mode='lin'), col_shell(0.62, 0.18)]
        return names, cols
    if name == 'H 全集':
        """J 再加两种纵剖面的涡 + 更多射流尺度。这是"能加多少加多少"的上界。"""
        n0, c0 = basis('J 6旋钮')
        names, cols = list(n0), list(c0)
        for sg, p in ((0.28, 0.2), (0.35, 0.8), (0.60, 0.8)):
            names.append('vtxF%.2f/%.1f' % (sg, p)); cols.append(col_vortex_fl(sg, p))
        for sr, sp in ((0.28, 0.0), (0.36, 0.6), (0.60, 1.2)):
            names.append('jetC%.2f/%.1f' % (sr, sp)); cols.append(col_jet(sr, sp))
        for R, Y in ((0.45, 0.15), (0.70, 0.60)):
            names.append('ring%.2f/%.2f' % (R, Y)); cols.append(col_ring(R, Y, 0.30))
        names.append('noise'); cols.append(col_noise(3.0))
        return names, cols
    if name == 'D 谐函数':
        names, cols = [], []
        for g in ('x', 'y', 'z', 'xy', 'yz', 'zx', 'x2y2', '3z2'):
            names.append('∇' + g); cols.append(col_grad(g))
        for ax in ('x', 'y', 'z'):
            names.append('rot' + ax); cols.append(col_rot(ax))
        return names, cols
    if name == 'E C+D':
        n1, c1 = basis('C 12项')
        n2, c2 = basis('D 谐函数')
        return n1 + n2, c1 + c2
    raise KeyError(name)


BASES = ['A 现状', 'B 4原语', 'C 12项', 'I 4旋钮', 'J 6旋钮', 'H 全集', 'F +射流', 'G 全换族', 'D 谐函数']


def lincomb(cols, c):
    out = [0.0] * len(cols[0])
    for j, col in enumerate(cols):
        cj = c[j]
        if cj != 0.0:
            out = [o + cj * v for o, v in zip(out, col)]
    return out


def rnorm(y, fit):
    d = [a - b for a, b in zip(y, fit)]
    return norm(d) / max(norm(y), 1e-12)


def greedy(fcols, y, maxk=8):
    """前向选择：每步加入使**重解后**残差最小的列。
    直接回答"shader 里到底要几项"，比"给一整套再问误差"有用。"""
    used, hist = [], []
    for _ in range(maxk):
        best = (None, 1e18)
        for j in range(len(fcols)):
            if j in used:
                continue
            sub = [fcols[i] for i in used] + [fcols[j]]
            c = lstsq(sub, y)
            e = rnorm(y, lincomb(sub, c))
            if e < best[1]:
                best = (j, e)
        used.append(best[0])
        hist.append((best[0], best[1]))
    return used, hist


# ---------------------------------------------------------------- 跑

def main():
    print('采样点 M = %d  (N=%d, BOX=%.2f)\n' % (M, N, BOX))

    data = {}
    for k, fn in TARGETS.items():
        org, nz = fn()
        data[k] = (org, nz, add(org, nz))

    print('目标自身的噪声占比（不可约地板）:')
    for k in TARGETS:
        org, nz, tot = data[k]
        print('  %-4s  %5.2f%%' % (k, 100.0 * rel(tot, org)))
    print()

    rows = {}
    for bn in BASES:
        names, cols = basis(bn)
        fcols = [flat(c) for c in cols]
        rows[bn] = {}
        for k in TARGETS:
            org, nz, tot = data[k]
            y = flat(org)
            c = lstsq(fcols, y)
            fit = []
            for i in range(M):
                s = [0.0, 0.0, 0.0]
                for j in range(len(fcols)):
                    if c[j] != 0.0:
                        s[0] += c[j] * fcols[j][3 * i]
                        s[1] += c[j] * fcols[j][3 * i + 1]
                        s[2] += c[j] * fcols[j][3 * i + 2]
                fit.append((s[0], s[1], s[2]))
            rows[bn][k] = (rel(org, fit), c, names)

    print('err_org（只比组织化部分）:')
    hdr = '  %-9s' % '基'
    for k in TARGETS:
        hdr += '%8s' % k
    hdr += '%9s%9s' % ('事件均', '极差')
    print(hdr)
    for bn in BASES:
        line = '  %-9s' % bn
        ev = []
        for k in TARGETS:
            e = rows[bn][k][0]
            line += '%7.2f%%' % (100 * e)
            if k in EVENTS:
                ev.append(e)
        line += '%8.2f%%%8.1fpp' % (100 * sum(ev) / len(ev), 100 * (max(ev) - min(ev)))
        print(line)

    print('\nC 12项的系数（谁在起作用）:')
    for k in TARGETS:
        e, c, names = rows['C 12项'][k]
        order = sorted(range(len(c)), key=lambda i: -abs(c[i]))
        top = ['%s=%.2f' % (names[i], c[i]) for i in order[:4]]
        print('  %-4s %.2f%%  %s' % (k, 100 * e, '  '.join(top)))

    print('\n单项最好（每个目标只用一列时的最优）:')
    for k in TARGETS:
        org = data[k][0]
        best = (1e9, '')
        for bn in ('B 4原语', 'C 12项'):
            names, cols = basis(bn)
            for j, nm in enumerate(names):
                c = lstsq([flat(cols[j])], flat(org))
                fit = [(p[0] * c[0], p[1] * c[0], p[2] * c[0]) for p in cols[j]]
                e = rel(org, fit)
                if e < best[0]:
                    best = (e, '%s / %s' % (bn, nm))
        print('  %-4s %.2f%%   %s' % (k, 100 * best[0], best[1]))

    # ---- 贪心：几项够用 ----
    print('\n前向选择（H 全集里每步加一列，重解后误差）:')
    names, cols = basis('H 全集')
    fcols = [flat(c) for c in cols]
    for k in ('火焰', '烟', '龙卷', '爆炸'):
        y = flat(data[k][0])
        used, hist = greedy(fcols, y, maxk=8)
        seq = ' → '.join('%s %.1f%%' % (names[j], 100 * e) for j, e in hist)
        print('  %-4s %s' % (k, seq))

    # ---- 系数健康度：靠大数相消的基不可信 ----
    print('\n系数健康度（Σ|c| 与 max|c|，越大越靠抵消）:')
    for bn in ('C 12项', 'I 4旋钮', 'J 6旋钮', 'H 全集'):
        names, cols = basis(bn)
        line = '  %-8s' % bn
        for k in TARGETS:
            c = lstsq([flat(x) for x in cols], flat(data[k][0]))
            line += '  %s L1=%.1f mx=%.1f' % (k, sum(abs(v) for v in c), max(abs(v) for v in c))
        print(line)


if __name__ == '__main__':
    main()
