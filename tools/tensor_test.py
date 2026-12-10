"""从「原语字典」到「张量积基」：真 3D 场的残差指出的方向。

残差诊断（`_c_0_0`，5 列基线 70.75%）：
  v_y 占目标能量 94.2%，误差 68.8%；v_r 只占 5.6%，误差 96.0%。
  按半径：r<0.25 68.5% → r 0.75-1.0 **139.4%**。

也就是说误差不在轴心，在**外围**——羽流边缘的卷吸（向内）和回流（向下）。
而基里的 `src` 峰值在 r=0，`jet` 是单高斯、只向上。

这和 P1 是同一件事：**径向剖面不是单高斯，需要扩基**。
区别只是 P1 扩的是密度场的 r，这里扩的是速度场的 r。

所以把「几个固定形状的原语」换成张量积：
    v_y(r,y) = Σ_kl c_kl · G(r; s_k) · (1−u)^p_l
    v_r(r,y) = Σ_kl c_kl · A(r; R_k, a_l) · env(y)      A 是环形（峰值在 r=R）
不再让「一个原语一种形状」，而是让系数去选形状。
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__))))

from flowbasis_test import PTS, M, flat, lstsq, rel, _clamp
from fluid3d_eval import Field
from fluid3d_fit import sample_vec

YTOP = 1.10


def _u(y):
    return _clamp(y / YTOP)


# ---- 竖向：径向高斯 × 高度包络
def col_vy(s, p):
    out = []
    for (x, y, z) in PTS:
        rc2 = x * x + z * z
        a = math.exp(-rc2 / (s * s)) * max(0.0, 1.0 - _u(y)) ** p
        out.append((0.0, a, 0.0))
    return out


def col_vy_g(s, y0, sy):
    """高度方向也换成高斯。`(1−u)^p` 是单调衰减，写不出「中段最强」。"""
    out = []
    for (x, y, z) in PTS:
        rc2 = x * x + z * z
        a = math.exp(-rc2 / (s * s)) * math.exp(-((y - y0) / sy) ** 2)
        out.append((0.0, a, 0.0))
    return out


# ---- 径向：环形（峰值在 r=R），沿高度的高斯包络
def col_vr(R, a, y0=0.1, sy=0.6):
    out = []
    for (x, y, z) in PTS:
        r = math.hypot(x, z)
        if r < 1e-6:
            out.append((0.0, 0.0, 0.0))
            continue
        amp = math.exp(-((r - R) / a) ** 2) * math.exp(-((y - y0) / sy) ** 2)
        out.append((amp * x / r, 0.0, amp * z / r))
    return out


# ---- 环向：柱状涡（刚体核 + 高斯外壳）
def col_vt(s, p):
    out = []
    for (x, y, z) in PTS:
        r = math.hypot(x, z)
        if r < 1e-6:
            out.append((0.0, 0.0, 0.0))
            continue
        amp = math.exp(-r * r / (s * s)) * max(0.0, 1.0 - _u(y)) ** p
        out.append((z / r * amp, 0.0, -x / r * amp))
    return out


def build(kind):
    if kind == 'base':
        from bent_test import base_cols
        return base_cols()
    cols, names = [], []
    if kind == 'tensor_g':
        for s in (0.16, 0.28, 0.45, 0.70):
            for y0 in (-0.75, -0.35, 0.05, 0.45):
                cols.append(col_vy_g(s, y0, 0.34)); names.append('vy%.2f@%.2f' % (s, y0))
        for R, a in ((0.20, 0.14), (0.35, 0.18), (0.50, 0.22), (0.65, 0.30)):
            for y0 in (-0.5, 0.0, 0.45):
                cols.append(col_vr(R, a, y0, 0.45)); names.append('vr%.2f@%.1f' % (R, y0))
        for s in (0.25, 0.45):
            cols.append(col_vt(s, 0.7)); names.append('vt%.2f' % s)
        return cols
    if kind in ('tensor', 'tensor_full'):
        for s in (0.18, 0.30, 0.48, 0.75):
            for p in (0.3, 0.7, 1.2):
                cols.append(col_vy(s, p)); names.append('vy%.2f/%.1f' % (s, p))
        for R, a in ((0.20, 0.14), (0.35, 0.18), (0.50, 0.22), (0.65, 0.30)):
            for y0 in (-0.4, 0.1, 0.5):
                cols.append(col_vr(R, a, y0)); names.append('vr%.2f/%.2f@%.1f' % (R, a, y0))
        for s in (0.25, 0.45):
            cols.append(col_vt(s, 0.7)); names.append('vt%.2f' % s)
    return cols


def fit(cols, y):
    fc = [flat(k) for k in cols]
    c = lstsq(fc, y)
    out = [0.0] * len(y)
    for j, k in enumerate(fc):
        if c[j] != 0.0:
            for i in range(len(out)):
                out[i] += c[j] * k[i]
    fitv = [(out[3 * i], out[3 * i + 1], out[3 * i + 2]) for i in range(M)]
    tgt = [(y[3 * i], y[3 * i + 1], y[3 * i + 2]) for i in range(M)]
    return rel(tgt, fitv), c, out


def report(nm, y, cols, label):
    e, c, out = fit(cols, y)
    l1 = sum(abs(v) for v in c)
    # 按半径看残差
    res = [y[i] - out[i] for i in range(len(y))]
    rows = []
    for r0, r1 in ((0, 0.25), (0.25, 0.5), (0.5, 0.75), (0.75, 1.2)):
        rn = rd = 0.0
        for i in range(len(PTS)):
            r = math.hypot(PTS[i][0], PTS[i][2])
            if r < r0 or r >= r1:
                continue
            for j in range(3):
                rn += res[3 * i + j] ** 2
                rd += y[3 * i + j] ** 2
        rows.append(100 * math.sqrt(rn / rd) if rd > 1e-9 else 0.0)
    print('%-14s %-8s 列数 %2d  误差 %6.2f%%  Σ|c| %5.1f   | 按半径: %s'
          % (nm, label, len(cols), 100 * e, l1,
             ' '.join('%.0f%%' % v for v in rows)))


def main():
    names = sys.argv[1:] or ['_c_0_0', '_c_0.15_0']
    for nm in names:
        f = Field('_shots/%s.bin' % nm)
        y = flat(sample_vec(f, PTS))
        report(nm, y, build('base'), '原语')
        report(nm, y, build('tensor'), '张量积·幂')
        report(nm, y, build('tensor_g'), '张量积·高斯')


if __name__ == '__main__':
    main()
