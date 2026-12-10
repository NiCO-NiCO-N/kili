"""真 3D 场分析：θ 模态分解 + 水平切片 + 轴对称误差。

前面所有目标都是「2D 子午面切片按轴对称铺回 3D」——那个假设等于
「场里只有 m=0」。这个脚本量三件事：

  1. θ 模态能量：把每个 (r, y) 环带上的密度/速度按 θ 做 DFT，
     m=0 是轴对称，m=1 是摆动/倾斜，m=2 是椭圆/双螺旋。
  2. 轴对称误差：‖F − F_axi‖ / ‖F‖，F_axi 是沿 θ 平均。
  3. 水平切片：人眼确认上面两个数字。

纯标准库（array 读二进制，struct 打包 PNG 不用 —— 出图走 PIL）。
"""
import array
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load(name):
    """读 fluid3d_<name>.bin → (N, BOX, u, v, w, d, t)，索引 (j*N+i)*N+k。"""
    path = name if name.endswith('.bin') else os.path.join(ROOT, '_shots', 'fluid3d_%s.bin' % name)
    with open(path, 'rb') as f:
        h = array.array('i')
        h.fromfile(f, 1)
        N = h[0]
        b = array.array('f')
        b.fromfile(f, 1)
        box = b[0]
        arrs = []
        for _ in range(5):
            a = array.array('f')
            a.fromfile(f, N * N * N)
            arrs.append(a)
    return N, box, arrs


class Field:
    def __init__(self, name):
        self.N, self.BOX, (self.u, self.v, self.w, self.d, self.t) = load(name)
        self.H = 2.0 * self.BOX / (self.N - 1)
        self.name = name

    def at(self, f, x, y, z):
        """世界坐标 → 三线性。"""
        N, H, B = self.N, self.H, self.BOX
        gx = (x + B) / H
        gy = (y + B) / H
        gz = (z + B) / H
        gx = 0.0 if gx < 0 else (N - 1.001 if gx > N - 1.001 else gx)
        gy = 0.0 if gy < 0 else (N - 1.001 if gy > N - 1.001 else gy)
        gz = 0.0 if gz < 0 else (N - 1.001 if gz > N - 1.001 else gz)
        i, j, k = int(gx), int(gy), int(gz)
        fx, fy, fz = gx - i, gy - j, gz - k
        b = (j * N + i) * N + k
        DI, DJ = N, N * N
        a000 = f[b]; a100 = f[b + DI]; a010 = f[b + DJ]; a110 = f[b + DI + DJ]
        a001 = f[b + 1]; a101 = f[b + 1 + DI]; a011 = f[b + 1 + DJ]
        a111 = f[b + 1 + DI + DJ]
        c00 = a000 + (a100 - a000) * fx
        c10 = a010 + (a110 - a010) * fx
        c01 = a001 + (a101 - a001) * fx
        c11 = a011 + (a111 - a011) * fx
        c0 = c00 + (c10 - c00) * fy
        c1 = c01 + (c11 - c01) * fy
        return c0 + (c1 - c0) * fz

    def cyl(self, r, th, y):
        """柱坐标 → 笛卡尔分量 (v_r, v_y, v_th)。"""
        x, z = r * math.cos(th), r * math.sin(th)
        ux = self.at(self.u, x, y, z)
        vy = self.at(self.v, x, y, z)
        wz = self.at(self.w, x, y, z)
        ct, st = math.cos(th), math.sin(th)
        return ux * ct + wz * st, vy, -ux * st + wz * ct


def modal(fld, what='d', ntheta=64, ny=40, nr=14):
    """θ 模态能量占比。

    对每个 (r, y) 采样环带做 DFT，能量按 m 累加，最后归一化。
    返回 (m 能量列表, 总量)。只统计有信号的环带（密度 > 峰值 8%），
    否则大片空白的 0 会把比例稀释成「看起来很轴对称」。
    """
    peak = 0.0
    for b in range(0, fld.N ** 3, 7):
        if fld.d[b] > peak:
            peak = fld.d[b]
    cut = peak * 0.08

    em = [0.0] * 9
    tot = 0.0
    for jy in range(ny):
        y = -0.9 + 1.8 * jy / (ny - 1.0)
        for ir in range(1, nr):
            r = 0.06 + (0.62 - 0.06) * ir / (nr - 1.0)
            if what == 'd':
                vals = [fld.at(fld.d, r * math.cos(2 * math.pi * q / ntheta),
                               y, r * math.sin(2 * math.pi * q / ntheta))
                        for q in range(ntheta)]
            elif what == 'vr':
                vals = [fld.cyl(r, 2 * math.pi * q / ntheta, y)[0] for q in range(ntheta)]
            elif what == 'vy':
                vals = [fld.cyl(r, 2 * math.pi * q / ntheta, y)[1] for q in range(ntheta)]
            else:
                vals = [fld.cyl(r, 2 * math.pi * q / ntheta, y)[2] for q in range(ntheta)]
            m0 = sum(vals) / ntheta
            if what == 'd' and m0 < cut:
                continue
            amp = max(abs(q) for q in vals)
            if what != 'd' and amp < 0.02:
                continue
            for m in range(9):
                re = im = 0.0
                for q in range(ntheta):
                    a = 2 * math.pi * m * q / ntheta
                    re += vals[q] * math.cos(a)
                    im -= vals[q] * math.sin(a)
                e = (re * re + im * im) / (ntheta * ntheta)
                em[m] += e
                tot += e
    if tot <= 0:
        return em, 0.0
    return [e / tot for e in em], tot


def axisym_err(fld, pts):
    """‖F − F_axi‖ / ‖F‖。F_axi = 沿 θ 平均后的旋转体。"""
    ntheta = 24
    num = den = 0.0
    for (x, y, z) in pts:
        r = math.hypot(x, z)
        th = math.atan2(z, x)
        vr, vy, vth = fld.cyl(r, th, y)
        if r > 1e-6:
            vx, vz = vr * math.cos(th) - vth * math.sin(th), vr * math.sin(th) + vth * math.cos(th)
        else:
            vx, vz = 0.0, 0.0
        # 沿 θ 平均（三个分量都平均，否则「轴对称」只是径向那一个分量的对称）
        ar = ay = at = 0.0
        for q in range(ntheta):
            a = 2 * math.pi * q / ntheta
            c, s, u = fld.cyl(r, a, y)
            ar += c; ay += s; at += u
        ar /= ntheta; ay /= ntheta
        if r > 1e-6:
            ax = ar * math.cos(th); az = ar * math.sin(th)
        else:
            ax = az = 0.0
        num += (vx - ax) ** 2 + (vy - ay) ** 2 + (vz - az) ** 2
        den += vx * vx + vy * vy + vz * vz
    return math.sqrt(num / den) if den > 0 else 0.0


def slice_png(fld, out, plane='xz', at=0.0, size=380):
    """切一张图：plane='xz' 取 y=at；plane='xy' 取 z=at。"""
    try:
        from PIL import Image
    except ImportError:
        return None
    N = size
    im = Image.new('RGB', (N, N), (8, 10, 18))
    px = im.load()
    peak = max(fld.d) or 1.0
    B = fld.BOX
    for py in range(N):
        for pxx in range(N):
            a = -B + 2 * B * pxx / (N - 1.0)          # 横向
            c = -B + 2 * B * (N - 1 - py) / (N - 1.0)  # 纵向（上为正）
            if plane == 'xz':
                val = fld.at(fld.d, a, at, c)
            else:
                val = fld.at(fld.d, a, c, at)
            t = min(1.0, val / peak)
            px[pxx, py] = (int(255 * min(1.0, t * 1.7)),
                           int(190 * t ** 1.4),
                           int(90 * t ** 2.2))
    im.save(out)
    return out


def main():
    sys.path.insert(0, os.path.join(ROOT, 'tools'))
    from flowbasis_test import PTS

    for name in sys.argv[1:] or ('sym', 'pert'):
        fld = Field(name)
        print('\n=== %s ===' % name)
        for what, lab in (('d', '密度'), ('vr', '径向速度'), ('vth', '环向速度')):
            e, tot = modal(fld, what)
            print('  %s θ 模态: %s' % (lab, '  '.join('m%d %5.1f%%' % (m, 100 * v) for m, v in enumerate(e[:6]))))
        print('  轴对称误差: %.2f%%' % (100 * axisym_err(fld, PTS)))


if __name__ == '__main__':
    main()
