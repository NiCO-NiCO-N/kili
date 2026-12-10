"""真 3D 场的体渲染（发射-吸收 ray marching）。

上一版用「四张切片拼一张图」来展示 3D —— 那在方法上就是矛盾的：
切片天生是 2D 的，四张拼起来当然像四张拼起来。要看一个场是不是 3D，
只能沿射线积分，让每个像素都是**整条视线**的累积。

这里做的是标准 volume rendering：
  C += T · α · emission(s)      α = 1 − exp(−σ(s)·ds)
  T *= 1 − α
s 是归一化后的场值，emission 走黑体色（火焰就是黑体辐射）。

用法：
  python tools/fluid3d_vol.py                 # 自然羽流，四视角
  python tools/fluid3d_vol.py --field d       # 看密度（烟）而不是温度（火）
  python tools/fluid3d_vol.py --name _c_0.15_0 --out vol_cross.png
"""
import argparse
import array
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from fluid3d_eval import Field  # noqa: E402

# 黑体色：暗红 → 橙 → 黄白。t 在 [0,1]。
BB = [
    (0.00, 0.00, 0.00),
    (0.10, 0.012, 0.002),
    (0.34, 0.055, 0.010),
    (0.72, 0.180, 0.030),
    (1.00, 0.480, 0.120),
    (1.00, 0.780, 0.320),
    (1.00, 0.960, 0.720),
    (1.00, 1.000, 0.960),
]


def bb(s):
    """黑体色，s∈[0,1] → (r,g,b)。分段线性，7 段。"""
    if s <= 0.0:
        return (0.0, 0.0, 0.0)
    if s >= 1.0:
        return BB[-1]
    x = s * (len(BB) - 1)
    i = int(x)
    f = x - i
    a, b = BB[i], BB[i + 1]
    return (a[0] + (b[0] - a[0]) * f,
            a[1] + (b[1] - a[1]) * f,
            a[2] + (b[2] - a[2]) * f)


def norm(v):
    l = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) or 1.0
    return (v[0] / l, v[1] / l, v[2] / l)


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0])


def smooth3(a, N, sig):
    """可分离 3D 高斯，sig 以格为单位。返回新 array。

    41³ 只有 40 格跨度，MacCormack + 涡量约束会在里面留 1–2 格宽的细丝，
    三线性一放大就成「梳齿」。热辐射在亚格尺度上本来就是平均量，
    所以这不是「修图」，是把网格上根本表达不了的东西去掉。
    """
    if sig <= 0:
        return a
    r = max(1, int(round(sig * 2.5)))
    w = [math.exp(-0.5 * (i / sig) ** 2) for i in range(-r, r + 1)]
    sw = sum(w)
    w = [x / sw for x in w]
    cur = a
    NN = N * N * N
    for axis in (2, 0, 1):   # k, i, j —— 索引进位从快到慢
        st = [1, N, N * N][axis]
        out = array.array('f', bytes(4 * NN))
        for b in range(NN):
            c = (b // st) % N
            acc = 0.0
            if c >= r and c < N - r:
                for t in range(-r, r + 1):
                    acc += w[t + r] * cur[b + t * st]
            else:
                for t in range(-r, r + 1):
                    cc = c + t
                    if cc < 0:
                        cc = 0
                    elif cc >= N:
                        cc = N - 1
                    acc += w[t + r] * cur[b + (cc - c) * st]
            out[b] = acc
        cur = out
    return cur


def render(fld, arr, az, el, size=320, steps=128, dist=3.0, fov=38.0,
           kem=3.0, kab=1.6, gam=0.55, em=1.0, target=(0.0, 0.06, 0.0),
           ground=None):
    KEM, KAB = kem, kab
    """返回 RGB 浮点平面列表 [(r,g,b)]，行优先，背景 = 深蓝黑。"""
    az, el = math.radians(az), math.radians(el)
    tx, ty, tz = target
    # 相机：绕竖直 y 轴转 az，再抬 el
    o = (tx + dist * math.sin(az) * math.cos(el),
         ty + dist * math.sin(el),
         tz + dist * math.cos(az) * math.cos(el))
    fwd = norm((tx - o[0], ty - o[1], tz - o[2]))
    right = norm(cross(fwd, (0.0, 1.0, 0.0)))
    up = cross(right, fwd)

    B = fld.BOX * 1.02
    # 与球求交（比盒便宜，且场本身在球内）
    # |o + t d|² = B²  →  t² + 2(o·d)t + |o|²−B² = 0
    od = o[0] * fwd[0] + o[1] * fwd[1] + o[2] * fwd[2]
    oo = o[0] * o[0] + o[1] * o[1] + o[2] * o[2]
    disc = od * od - (oo - B * B)

    N, H, NB = fld.N, fld.H, fld.N - 1.001
    # 峰值用真最大值。这个场动态范围极宽（max 0.98 / p90 1.5e-4 = 6000 倍），
    # 用分位数归一化会把源区一小块直接顶到 1，整片烧成白 —— 上一版就是这么白的。
    peak = 0.0
    for b in range(0, len(arr), 3):
        if arr[b] > peak:
            peak = arr[b]
    peak = peak or 1.0

    tanf = math.tan(math.radians(fov) * 0.5)
    px = [0.0] * (size * size * 3)
    bg = (0.031, 0.039, 0.070)

    # 地面：y=GY 的一块圆盘 + 极坐标网格。
    # 这不是装饰 —— 一根悬在纯黑里的柱子，人眼没有尺度就没有纵深，
    # 看起来永远像「一张贴图」。地面提供水平参考面和透视收敛点，
    # 立体感立刻出来。它只作为**初始背景色**参与积分，
    # 所以被羽流遮挡是自动正确的（T 衰减在前，地面在后）。
    GY = -1.06 if ground is None else ground[0]
    GR = 1.15 if ground is None else ground[1]
    use_ground = ground is not False

    ds = (2.0 * B) / steps
    for py in range(size):
        sy = (0.5 - (py + 0.5) / size) * 2.0 * tanf
        for pxx in range(size):
            sx = ((pxx + 0.5) / size - 0.5) * 2.0 * tanf
            d = norm((fwd[0] + right[0] * sx + up[0] * sy,
                      fwd[1] + right[1] * sx + up[1] * sy,
                      fwd[2] + right[2] * sx + up[2] * sy))
            od2 = o[0] * d[0] + o[1] * d[1] + o[2] * d[2]
            disc2 = od2 * od2 - (oo - B * B)
            r_, g_, b_ = bg
            if use_ground and d[1] < -1e-6:
                tg = (GY - o[1]) / d[1]
                if tg > 0.0:
                    gx_ = o[0] + d[0] * tg
                    gz_ = o[2] + d[2] * tg
                    gr = math.sqrt(gx_ * gx_ + gz_ * gz_)
                    if gr < GR:
                        # 边缘要平滑消失，硬切的圆盘边缘会像一张贴纸
                        fall = (1.0 - (gr / GR) ** 2) ** 1.6
                        base = 0.070 * fall
                        # 只留一个舞台，不画网格。
                        # 试过同心圆（绕轴转不变，等于没参照）和笛卡尔方格
                        # （正方格转 90° 还是正方格，照样看不出来）——
                        # 「相机在转」这件事应该由**羽流**来证明，不该让地板兼职。
                        # 这里只要一圈边缘光，把羽流和背景分开就够了。
                        gg = 0.055 * fall * math.exp(-((gr - GR * 0.84) / (GR * 0.13)) ** 2)
                        r_ = base + gg * 0.55
                        g_ = base * 1.10 + gg * 0.75
                        b_ = base * 1.55 + gg * 1.10
            if disc2 > 0.0:
                sq = math.sqrt(disc2)
                t0, t1 = -od2 - sq, -od2 + sq
                if t0 < 0.0:
                    t0 = 0.0
                T = 1.0
                tt = t0 + ds * 0.5
                dx, dy, dz = d
                while tt < t1 and T > 0.012:
                    x = o[0] + dx * tt
                    y = o[1] + dy * tt
                    z = o[2] + dz * tt
                    # 内联三线性（Field.at 的属性查找太贵）
                    gx = (x + fld.BOX) / H
                    gy = (y + fld.BOX) / H
                    gz = (z + fld.BOX) / H
                    if gx < 0.0: gx = 0.0
                    elif gx > NB: gx = NB
                    if gy < 0.0: gy = 0.0
                    elif gy > NB: gy = NB
                    if gz < 0.0: gz = 0.0
                    elif gz > NB: gz = NB
                    i0, j0, k0 = int(gx), int(gy), int(gz)
                    fx, fy, fz = gx - i0, gy - j0, gz - k0
                    bb0 = (j0 * N + i0) * N + k0
                    a000 = arr[bb0]
                    a100 = arr[bb0 + N]
                    a010 = arr[bb0 + N * N]
                    a110 = arr[bb0 + N + N * N]
                    a001 = arr[bb0 + 1]
                    a101 = arr[bb0 + 1 + N]
                    a011 = arr[bb0 + 1 + N * N]
                    a111 = arr[bb0 + 1 + N + N * N]
                    c00 = a000 + (a100 - a000) * fx
                    c10 = a010 + (a110 - a010) * fx
                    c01 = a001 + (a101 - a001) * fx
                    c11 = a011 + (a111 - a011) * fx
                    c0 = c00 + (c10 - c00) * fy
                    c1 = c01 + (c11 - c01) * fy
                    s = (c0 + (c1 - c0) * fz) / peak
                    if s > 0.0:
                        if s > 1.0: s = 1.0
                        # 发光和吸收必须分开：
                        #   发光是加性的 —— 视线穿过多少热气体就加多少光，
                        #   稀薄处也发（只是弱），这才有「火」的层次；
                        #   吸收是遮挡 —— 浓的地方挡住背后的东西。
                        # 上一版把两者绑成 w = T·α，稀薄区 α→0 就不发光，
                        # 结果只剩源区一个亮点 + 顶部一圈壳。
                        gl = 1.0 - math.exp(-KEM * (s ** em) * ds)
                        er, eg, eb = bb(s ** em)
                        w = T * gl
                        r_ += w * er
                        g_ += w * eg
                        b_ += w * eb
                        T *= math.exp(-KAB * (s ** gam) * ds)
                    tt += ds
            q = (py * size + pxx) * 3
            px[q] = r_
            px[q + 1] = g_
            px[q + 2] = b_
    return px, size


def to_img(px, size):
    from PIL import Image
    im = Image.new('RGB', (size, size))
    im.putdata([(min(255, int(255 * px[i] ** 0.85)),
                 min(255, int(255 * px[i + 1] ** 0.85)),
                 min(255, int(255 * px[i + 2] ** 0.85)))
                for i in range(0, len(px), 3)])
    return im


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--name', default='_c_0_0')
    ap.add_argument('--field', default='t', choices=['t', 'd'])
    ap.add_argument('--size', type=int, default=300)
    ap.add_argument('--steps', type=int, default=128)
    ap.add_argument('--kem', type=float, default=3.0)
    ap.add_argument('--kab', type=float, default=1.6)
    ap.add_argument('--gam', type=float, default=0.55)
    ap.add_argument('--em', type=float, default=1.0)
    ap.add_argument('--dist', type=float, default=3.0)
    ap.add_argument('--blur', type=float, default=0.0)
    ap.add_argument('--out', default=None)
    ap.add_argument('--views', default='0,60,120,180')
    ap.add_argument('--el', default='14')
    a = ap.parse_args()

    fld = Field(os.path.join(ROOT, '_shots', a.name + '.bin'))
    arr = fld.t if a.field == 't' else fld.d
    arr = smooth3(arr, fld.N, a.blur)
    azs = [float(v) for v in a.views.split(',')]
    els = [float(v) for v in a.el.split(',')]
    if len(els) == 1:
        els = els * len(azs)

    from PIL import Image, ImageDraw, ImageFont
    try:
        font = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 16)
    except Exception:
        font = ImageFont.load_default()

    n = len(azs)
    cols = 2 if n > 1 else 1
    rows = (n + cols - 1) // cols
    S = a.size
    out = Image.new('RGB', (S * cols, S * rows), (8, 10, 18))
    for idx, (az, el) in enumerate(zip(azs, els)):
        px, sz = render(fld, arr, az, el, S, a.steps, a.dist,
                        kem=a.kem, kab=a.kab, gam=a.gam, em=a.em)
        im = to_img(px, sz)
        cx, cy = (idx % cols) * S, (idx // cols) * S
        out.paste(im, (cx, cy))
        d = ImageDraw.Draw(out)
        d.rectangle([cx, cy, cx + S, cy + 21], fill=(6, 8, 14))
        d.text((cx + 8, cy + 3), '方位 %d°  俯角 %d°' % (az, el), font=font,
               fill=(150, 190, 230))
        print('view az=%d el=%d done' % (az, el), flush=True)

    name = a.out or ('vol_%s_%s.png' % (a.name.strip('_'), a.field))
    p = os.path.join(ROOT, name)
    out.save(p)
    print('->', p)


if __name__ == '__main__':
    main()
