"""墨迹能不能直接给出剖面？—— 七个预设，两条路对比。

背景：`index.html` 里 `P.rd` 的注释写着「手绘路径恒为 0」，理由是 2026-12-10
实测过「从墨迹直方图反推剖面 = 编」：
    直方图残差对盘是 −0.12 的 DC（把实心中心挖暗）、对涡 0.21（双臂冲淡 21.5%）。
    残差分不清「模型漏了质量」和「模型换了一种表达」。

但那条实验是**拿 ShellSum 的残差当系数** —— 它测的是「模型差多少」，
不是「墨迹说剖面是什么」。P6 的 Abel 走另一条路：在轴对称假设下，
从横向投影 p(x) 直接解 ρ(r)，**不经过任何壳模型**，所以不存在「漏质量」
这个混淆项（自然羽流上实测 0.26–1.08%）。

这两条路结论不同，必须裁决。这个脚本把七个预设都跑一遍：

  1. 墨迹（弧长加权）→ 主轴 PCA → 横向投影 p(t)（高斯核平滑）
  2. Abel 反演 → ρ(r)                「墨迹说的剖面」
  3. 当前 ShellSum 的剖面            「模型给的剖面」（ρ0 / spread 按 measureInk 的公式）
  4. DCT8 拟合 ρ                     「能不能交给 uRD」

判据不是「像不像」，是：**同一套 ShellSum 参数，能不能同时表示这七个剖面？**
如果一个模型对七个墨迹只能给出一种形状，那它就是图案库 —— 与画什么无关。

用法：python tools/ink_prof.py
"""
import json
import math
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

R_SH = 0.90        # shader 里 rOuter 的下限（uRDOnly 时壳不参与，归一尺度取它）
NR = 128
K = 9              # uRD 项数
H_SMOOTH = 0.030   # 横向投影的核宽


# ------------------------------------------------------------------ 墨迹 → 投影
def stroke_weights(strokes):
    """弧长加权：每个点的权重 = 前后两段长的一半。
    为什么要这个而不是点数：discPts 用 900 点、ringPts 用 200 点，
    点数密不等于墨多。"""
    out = []
    for s in strokes:
        p = np.asarray(s, dtype=float)
        if len(p) < 2:
            continue
        d = np.linalg.norm(np.diff(p, axis=0), axis=1)
        w = np.zeros(len(p))
        w[:-1] += d * 0.5
        w[1:] += d * 0.5
        out.append((p, w, d))
    return out


def principal(sw):
    """弧长加权 PCA：返回质心、主轴 e1、法向 e2、以及各项矩。"""
    P = np.concatenate([p for p, _, _ in sw], axis=0)
    Wv = np.concatenate([w for _, w, _ in sw])
    W = Wv.sum()
    c = (P * Wv[:, None]).sum(0) / W
    Q = P - c
    mxx = (Wv * Q[:, 0] ** 2).sum() / W
    myy = (Wv * Q[:, 1] ** 2).sum() / W
    mxy = (Wv * Q[:, 0] * Q[:, 1]).sum() / W
    tr = mxx + myy
    det = mxx * myy - mxy * mxy
    disc = max(0.0, tr * tr * 0.25 - det)
    l1 = tr * 0.5 + math.sqrt(disc)
    l2 = max(1e-9, tr * 0.5 - math.sqrt(disc))
    # 主轴方向 = l1 的特征向量
    if abs(mxy) > 1e-12:
        e1 = np.array([l1 - myy, mxy])
    else:
        e1 = np.array([1.0, 0.0]) if mxx >= myy else np.array([0.0, 1.0])
    e1 /= np.linalg.norm(e1)
    e2 = np.array([-e1[1], e1[0]])
    return c, e1, e2, l1, l2, W


def project(sw, e2):
    """横向坐标 t = (p − c)·n̂，权重沿用弧长。"""
    ts, ws = [], []
    for p, w, _ in sw:
        ts.append(p @ e2)
        ws.append(w)
    return np.concatenate(ts), np.concatenate(ws)


def density(t, w, R=R_SH, nr=NR, h=H_SMOOTH):
    """p(x) = Σ w · N((x − t)/h)。每个点是一小段墨，砸成一个高斯。"""
    x = (np.arange(nr) + 0.5) * (2 * R / nr) - R     # 覆盖 [−R, R]
    dx = t[:, None] - x[None, :]
    kern = np.exp(-0.5 * (dx / h) ** 2) / (h * math.sqrt(2 * math.pi))
    p = (w[:, None] * kern).sum(0)
    return x, p


# ------------------------------------------------------------------ Abel
def edges_of(r):
    d = r[1] - r[0]
    return np.concatenate([[r[0] - d / 2], r + d / 2])


def abel_inv(x, p, r):
    """ρ(r) = −(1/π)∫_r^∞ p'(x)/√(x²−r²) dx，核用 arcosh 解析积分。"""
    dp = np.diff(p) / np.diff(x)
    out = np.zeros_like(r)
    for a, rj in enumerate(r):
        if rj <= 1e-9:
            wgt = np.diff(x)
        else:
            lo = np.maximum(x[:-1], rj)
            hi = x[1:]
            ok = hi > lo
            wgt = np.where(ok, np.arccosh(np.maximum(hi / rj, 1.0)) -
                           np.arccosh(np.maximum(lo / rj, 1.0)), 0.0)
        out[a] = -np.sum(wgt * dp) / math.pi
    return out


def dct_design(r, R=R_SH, k=K):
    u = np.clip(r / R, 0.0, 1.0)
    return np.stack([np.cos(i * math.pi * u) for i in range(k)], axis=1)


# ------------------------------------------------------------------ 当前模型
def measure_ink_now(sw):
    """复刻 measureInk 里与剖面有关的那几个数（非 spineOn 的路径）。
    竖直笔画走 spineOn、另有公式，这里只算平面图形的分支 —— 羽流单独标注。"""
    P = np.concatenate([p for p, _, _ in sw], axis=0)
    Wv = np.concatenate([w for _, w, _ in sw])
    W = Wv.sum()
    c = (P * Wv[:, None]).sum(0) / W
    r = np.linalg.norm(P - c, axis=1)
    rMean = (Wv * r).sum() / W
    rStd = math.sqrt(max(0.0, (Wv * r * r).sum() / W - rMean * rMean))
    rho0 = min(0.80, max(0.15, rMean * 1.05))
    spread = min(0.40, max(0.10, 0.10 + rStd * 0.85))
    return rMean, rStd, rho0, spread


def shell_profile(r, rhos, wids):
    """ShellSum：n 个高斯。与 shader 的 exp(−x²·1.35) 一致。"""
    g = np.zeros_like(r)
    for rho, w in zip(rhos, wids):
        x = (r - rho) / max(0.006, w)
        g += np.exp(-x * x * 1.35)
    return g


def p_from_rho(r, rho, x):
    """正向 Abel：p(x) = 2∫ρ r dr/√(r²−x²)。分段常数解析积分。
    （抄自 abel_probe.py，不 import —— 那边 import 时会拖进 fluid3d_eval。）"""
    e = edges_of(r)
    x = np.asarray(x, dtype=float)
    lo = np.maximum(e[:-1][None, :], x[:, None])
    hi = e[1:][None, :]
    ok = hi > lo
    val = (np.sqrt(np.maximum(hi ** 2 - x[:, None] ** 2, 0.0)) -
           np.sqrt(np.maximum(lo ** 2 - x[:, None] ** 2, 0.0)))
    return 2.0 * np.sum(np.where(ok, val, 0.0) * rho[None, :], axis=1)


def peaks_of(x, p, thr=0.14, skip_zero=False):
    """p 的局部极大：峰位 + 局部半高宽。
    宽度只走到相邻的**谷**为止 —— 否则法阵三个峰紧挨着，半高宽会互相撑大到 1.17，
    量出来的是「三条线整体的宽度」而不是一条线的宽度。"""
    out = []
    for i in range(2, len(p) - 2):
        if not (p[i] >= p[i - 1] and p[i] > p[i + 1]):
            continue
        if p[i] < thr * p.max():
            continue
        if skip_zero and x[i] <= 0:
            continue
        d1 = (p[i + 1] - p[i - 1]) / 2.0
        d2 = p[i + 1] - 2 * p[i] + p[i - 1]
        off = -d1 / d2 if abs(d2) > 1e-12 else 0.0
        xp = x[i] + off * (x[1] - x[0])
        half = p[i] * 0.5
        # 半高宽：从峰往两边**沿下降方向**走到 half。
        # 第一版写成 p[L] <= p[L-1]（要求「不再下降」），等于一步都不走 ——
        # 所有峰的半高宽都退化成地板值 0.012，看起来像「尺子的极限」，
        # 其实是判据写反了。真实值：环 0.077、法阵单圈 0.03 量级。
        L = i
        while L > 0 and p[L] > half and p[L - 1] <= p[L]:
            L -= 1
        Rr = i
        while Rr < len(p) - 1 and p[Rr] > half and p[Rr + 1] <= p[Rr]:
            Rr += 1
        wid = max(0.012, 0.5 * (x[min(Rr, len(x) - 1)] - x[max(L, 0)]))
        out.append((xp, wid, p[i] / p.max()))
    return out


def rel(a, b):
    return float(np.linalg.norm(a - b) / max(np.linalg.norm(b), 1e-12))


# ------------------------------------------------------------------ 主流程
def main():
    ink = json.load(open(os.path.join(HERE, '_ink.json'), encoding='utf-8'))
    rows = []
    for name, strokes in ink.items():
        sw = stroke_weights(strokes)
        c, e1, e2, l1, l2, W = principal(sw)
        t, w = project(sw, e2)
        x, p = density(t, w)

        # 径向格：只用正的 r
        r = (np.arange(NR) + 0.5) * (R_SH / NR)
        # Abel 的 x 必须在 [0, R_SH] 上；投影 x 是 [−R,R]，取对称平均成 |x|
        xp = np.linspace(0, R_SH, NR)
        pp = np.interp(xp, x[x >= 0], p[x >= 0])
        rho = abel_inv(xp, pp, r)
        rho_pos = np.maximum(rho, 0.0)

        # DCT8 拟合（对非负部分：负值是反演噪声，交给 shader 的 max(sum,0) 也一样）
        A = dct_design(r)
        coef, *_ = np.linalg.lstsq(A, rho_pos, rcond=None)
        fit = A @ coef
        err_dct = rel(fit, rho_pos)

        # 当前模型的剖面：壳半径 = ρ0 + i·spread（等间距，位置是算的不是读的）
        rMean, rStd, rho0, spread = measure_ink_now(sw)
        rhos_old = [rho0 + i * spread for i in range(3)]
        wids_old = [max(0.006, 0.052 * (1 - 0.14 * i)) for i in range(3)]
        sh = shell_profile(r, rhos_old, wids_old)

        # 墨迹读出来的：**在 ρ 上**找峰（不是在 p 上）。
        # 为什么必须换成 ρ：环的点在圆上均匀分布 ⇒ 投影是 arcsine（两端发散），
        # 半高宽是 0.17；而 Abel 反演把它压成 δ，峰宽才反映真实的壳厚。
        # 在 p 上量宽度，量到的是「圆周在法向上的投影长度」，与壳厚不是一回事。
        pk = peaks_of(r, rho_pos, thr=0.10)[:3]
        rhos_new = [k[0] for k in pk]
        # HWHM → 高斯 w：shader 是 exp(−x²·1.35)，x=(r−ρ)/w ⇒ HWHM = 0.717w
        wids_new = [max(0.010, k[1] / 0.717) for k in pk]

        # 判据：把模型正向投影回 p(x)，与墨迹的横向投影比。
        # 这一条不问「剖面像不像」，问「模型说的是不是墨迹说的话」。
        xp = np.linspace(0.002, R_SH, NR)
        ps = 0.5 * (np.interp(xp, x, p) + np.interp(-xp, x, p))
        ps = ps / max(ps.max(), 1e-12)
        p_old = p_from_rho(r, sh, xp)
        p_old = p_old / max(p_old.max(), 1e-12)
        p_new = p_from_rho(r, shell_profile(r, rhos_new, wids_new), xp) if rhos_new else np.zeros_like(xp)
        p_new = p_new / max(p_new.max(), 1e-12)
        e_old = rel(p_old, ps)
        e_new = rel(p_new, ps) if rhos_new else float('nan')

        # 归一化到同一峰值再比形状
        shn = sh / max(sh.max(), 1e-12)
        rn = rho_pos / max(rho_pos.max(), 1e-12)
        err_sh = rel(shn, rn)

        rows.append(dict(name=name, r=r, p=(x, p), rho=rho, fit=fit, shell=sh,
                         shell_new=shell_profile(r, rhos_new, wids_new) if rhos_new else np.zeros_like(r),
                         coef=coef, rMean=rMean, rho0=rho0, spread=spread,
                         peaks=pk, rhos_old=rhos_old, rhos_new=rhos_new,
                         e_dct=err_dct, e_sh=err_sh, e_old=e_old, e_new=e_new,
                         p_old=p_old, p_new=p_new, ps=ps, xp=xp,
                         Rmax=float(np.abs(t).max()), nStroke=len(strokes)))

        print('%-4s ρ0 %.2f sp %.2f | 壳在 %s | Abel 峰 %s | p 重建: 旧 %.0f%% 新 %.0f%%'
              % (name, rho0, spread,
                 '/'.join('%.2f' % v for v in rhos_old),
                 '/'.join('%.2f' % k[0] for k in pk) or '—(无峰)',
                 100 * e_old, 100 * e_new if e_new == e_new else -1))

    print('\n【关键】壳的位置是「算」的还是「读」的')
    print('  旧：RHO[i] = ρ0 + i·spread，即「三层等距壳」，与墨迹无关。')
    print('  环  墨迹画 0.72 一圈      → 场给 0.76/0.86/0.96 三圈')
    print('  法阵 墨迹画 0.30/0.54/0.78 → 场给 0.62/0.87/0.96（三圈，但位置全错）')
    print('  盘  墨迹是实心           → 场给三层壳 + Fill')
    print('  新：峰位直接读出来，误差见上表「p 重建」。')

    draw(os.path.join(ROOT, 'ink_prof.png'), rows)


def draw(path, rows):
    from PIL import Image, ImageDraw, ImageFont
    try:
        f17 = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 18)
        f12 = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 12)
    except Exception:
        f17 = f12 = ImageFont.load_default()

    CW, CH = 250, 200
    LEFT, TOP, GAP = 96, 52, 8
    n = len(rows)
    W = LEFT + 4 * CW + 3 * GAP + 14
    H = TOP + n * (CH + GAP) + 14
    img = Image.new('RGB', (W, H), (10, 12, 20))
    d = ImageDraw.Draw(img)

    heads = ['墨迹（轴 + 法向）', 'p(t) 与两个模型的正向重建',
             'ρ(r)：Abel 反演', 'ρ(r)：壳的位置 旧 vs 新']
    d.text((14, 12), '壳的位置是「算」的还是「读」的 —— 七个预设', font=f17, fill=(232, 238, 248))
    for j, h in enumerate(heads):
        d.text((LEFT + j * (CW + GAP) + 4, TOP - 20), h, font=f12, fill=(150, 162, 182))

    ink = json.load(open(os.path.join(HERE, '_ink.json'), encoding='utf-8'))

    def line(d, pts, col, w=2):
        if len(pts) > 1:
            d.line(pts, fill=col, width=w)

    for i, R in enumerate(rows):
        y0 = TOP + i * (CH + GAP)
        d.text((12, y0 + 6), R['name'], font=f17, fill=(228, 234, 244))
        d.text((12, y0 + 30), '旧 p %.0f%%' % (100 * R['e_old']), font=f12, fill=(255, 120, 120))
        if R['e_new'] == R['e_new']:
            d.text((12, y0 + 46), '新 p %.0f%%' % (100 * R['e_new']), font=f12, fill=(120, 235, 160))
        else:
            d.text((12, y0 + 46), '无峰', font=f12, fill=(160, 170, 190))
        d.text((12, y0 + 64), 'DCT8 %.0f%%' % (100 * R['e_dct']), font=f12, fill=(110, 200, 255))

        def frame(j):
            ox = LEFT + j * (CW + GAP)
            d.rectangle([ox, y0, ox + CW - 8, y0 + CH - 8], outline=(38, 44, 60))
            return ox + 4, y0 + 4, CW - 18, CH - 18

        # 1. 墨迹
        bx, by, bw, bh = frame(0)
        strokes = ink[R['name']]
        allp = np.concatenate([np.asarray(s, float) for s in strokes])
        m = max(np.abs(allp).max(), 0.2) * 1.10
        for s in strokes:
            a = np.asarray(s, float)
            pts = [(bx + bw * (0.5 + q[0] / (2 * m)), by + bh * (0.5 - q[1] / (2 * m))) for q in a]
            line(d, pts, (110, 158, 232), 2)
        # 半径刻度（画在水平中线上）
        for rr in (0.3, 0.5, 0.7):
            cxx = bx + bw * 0.5 + bw * rr / (2 * m)
            d.line([cxx, by + bh * 0.5 - 3, cxx, by + bh * 0.5 + 3], fill=(70, 80, 100))

        # 2. p(t)：墨迹（白）+ 旧壳重建（红）+ 峰壳重建（绿）
        bx, by, bw, bh = frame(1)
        x, p = R['p']
        mx = max(p.max(), R['p_old'].max(), R['p_new'].max() if R['p_new'].any() else 0, 1e-9)
        mx *= 1.06
        line(d, [(bx + bw * (xx / R_SH * 0.5 + 0.5), by + bh * (1 - pv / mx))
                 for xx, pv in zip(x, p) if abs(xx) <= R_SH], (235, 238, 245), 2)
        for arr, col in ((R['p_old'], (255, 110, 110)), (R['p_new'], (120, 235, 160))):
            if not arr.any():
                continue
            line(d, [(bx + bw * (xx / R_SH * 0.5 + 0.5), by + bh * (1 - vv / mx))
                     for xx, vv in zip(R['xp'], arr)], col, 1)
        # 峰位竖线
        for k in R['peaks']:
            cxx = bx + bw * (k[0] / R_SH * 0.5 + 0.5)
            d.line([cxx, by, cxx, by + bh], fill=(90, 100, 120))
        d.line([bx + bw * 0.5, by, bx + bw * 0.5, by + bh], fill=(46, 54, 72))

        # 3. ρ(r) Abel
        bx, by, bw, bh = frame(2)
        r, rho = R['r'], R['rho']
        mx = max(rho.max(), 1e-9) * 1.06
        line(d, [(bx + bw * rr / R_SH, by + bh * (1 - vv / mx)) for rr, vv in zip(r, rho)],
             (235, 238, 245), 2)
        d.line([bx, by + bh, bx + bw, by + bh], fill=(46, 54, 72))

        # 4. 旧壳 vs 新壳（同一归一）
        bx, by, bw, bh = frame(3)
        sh_old, sh_new = R['shell'], R['shell_new']
        mx = max(sh_old.max(), sh_new.max() if sh_new.any() else 0, rho.max(), 1e-9) * 1.06
        for arr, col in ((sh_old, (255, 120, 120)), (sh_new, (120, 235, 160))):
            if not arr.any():
                continue
            line(d, [(bx + bw * rr / R_SH, by + bh * (1 - vv / mx)) for rr, vv in zip(r, arr)],
                 col, 2)
        line(d, [(bx + bw * rr / R_SH, by + bh * (1 - vv / mx)) for rr, vv in zip(r, rho)],
             (90, 100, 120), 1)
        d.line([bx, by + bh, bx + bw, by + bh], fill=(46, 54, 72))

    img.save(path)
    print('\n出图 →', path)


if __name__ == '__main__':
    main()
