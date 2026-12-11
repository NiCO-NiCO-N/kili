"""剖面形状 f(u)：壳 → 残差 → DCT8。与 index.html 的 measureInk 6.6 同一把尺子。

背景：shader 里一直有两条通道 —— 壳（高斯，窄峰）和 `uRD[9]`（DCT8 余弦包络，
加在壳上）。P8 只把壳的**位置/权重**变成测量值，形状仍是壳的形状（内外对称），
所以「从中心连续衰减」写不出来。P9 把 DCT 的系数也从 ρ(r) 解出来。

这个脚本量四件事：

  1. **基够不够**（解析剖面，纯数学，不含墨迹）：
       指数衰减 e^-3r / 线性衰减 (1−u)² / 多层 δ
     这一条先答「通道有没有」，没有就不用往下走。

  2. **为什么必须分开解**：联合最小二乘（壳 + DCT 一起解）会让共线的两族
     互相抵消 —— 涡实测 Σ|c| = 11.6 而目标峰值 1，渲染整片过曝成白。
     分开解（先壳、再对残差解 DCT）从结构上禁止这件事。

  3. **基的归一化必须是固定 0.90**。用 rOuter（环 1.15 / 涡 1.13）时，
     拟合端和渲染端只要一个用别的数，基就整体缩放，解出的系数差 10 倍。

  4. **门控为什么是 bestA < 0.20**：Abel 的前提是轴对称。三瓣(m=3)/法阵(m=8)
     的 ρ 是方位平均出来的伪量 —— 实测三瓣的画面从「清晰四瓣」糊成「一团橙色」。

跑法：python tools/prof_fit.py
需要先跑 tools/ink_extract.js 生成 tools/_ink.json
"""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from ink_prof import (  # noqa: E402
    stroke_weights, principal, project, density, abel_inv, rel, peaks_of,
    R_SH, NR,
)

ROOT = os.path.dirname(HERE)
W_SH = 0.052      # 壳厚：常量，测不出来（见 P8）
RMIN = 0.10       # 拟合起点：Abel 在 r→0 有端点奇点
RD = 0.90         # DCT 的归一化半径 —— 与 shader 里的字面 0.90 必须一致


def gauss(r, r0, w=W_SH):
    x = (r - r0) / max(w, 1e-6)
    return np.exp(-1.35 * x * x)


def nnls(A, b, it=3000):
    """投影梯度 NNLS。壳权重是亮度，不能为负。"""
    x = np.zeros(A.shape[1])
    L = np.linalg.norm(A, 2) ** 2
    if L <= 0:
        return x
    for _ in range(it):
        xn = np.maximum(x - (A.T @ (A @ x - b)) / L, 0.0)
        if np.linalg.norm(xn - x) < 1e-11:
            return xn
        x = xn
    return x


def best_angle(strokes, c):
    """角向谱最强的那一阶 A_m —— 与 measureInk 的 bestA 同一个量。
    用来做门控：Abel 假设轴对称，有强角向结构的墨迹不适用。"""
    P = np.concatenate([np.asarray(s, float) for s in strokes])
    Q = P - c
    rr = np.hypot(Q[:, 0], Q[:, 1])
    th = np.arctan2(Q[:, 1], Q[:, 0])
    rn = max(1e-9, rr.sum())
    return max(np.hypot((rr * np.cos(m * th)).sum(), (rr * np.sin(m * th)).sum()) / rn
               for m in range(1, 17))


def basis_ability():
    """第 1 条：只问基，不问墨迹。"""
    r = (np.arange(NR) + 0.5) * (R_SH / NR)
    u = np.clip(r / RD, 0, 1)
    A = np.stack([np.cos(i * np.pi * u) for i in range(9)], 1)
    cases = {
        '平顶 R=.7': np.where(r < 0.7, 1.0, 0.0),
        '指数衰减 e^-3r': np.exp(-3 * r),
        '线性衰减 (1-u)^2': (1 - u) ** 2,
        '中心尖 e^-8r': np.exp(-8 * r),
        'δ 环 r=.7': gauss(r, 0.7, 0.02),
        '三环 .3/.54/.78': gauss(r, .3) + gauss(r, .54) + gauss(r, .78),
    }
    rhos3 = [0.30, 0.54, 0.78]
    print('【1】基的能力（解析剖面，不含墨迹）')
    print('    %-18s %8s %12s %12s' % ('剖面', '只DCT', '只壳(峰已知)', 'DCT+壳(分开)'))
    for k, tgt in cases.items():
        tgt = tgt / tgt.max()
        c, *_ = np.linalg.lstsq(A, tgt, rcond=None)
        e1 = rel(np.maximum(A @ c, 0), np.maximum(tgt, 0))
        e2 = e3 = None
        if '三环' in k:
            S = np.stack([gauss(r, x) for x in rhos3], 1)
            sh = np.maximum(S @ nnls(S, tgt), 0)
            e2 = rel(sh, np.maximum(tgt, 0))
            cd, *_ = np.linalg.lstsq(A, tgt - sh, rcond=None)
            e3 = rel(np.maximum(sh + A @ cd, 0), np.maximum(tgt, 0))
        print('    %-18s %7.1f%% %12s %12s'
              % (k, 100 * e1,
                 '—' if e2 is None else '%.1f%%' % (100 * e2),
                 '—' if e3 is None else '%.1f%%' % (100 * e3)))
    print('    => 衰减类 1.5-2.1%（DCT 的活）；多层 δ 0.0%（壳的活，DCT 系数全 =0）')


def main():
    basis_ability()

    ink = json.load(open(os.path.join(HERE, '_ink.json'), encoding='utf-8'))
    print('\n【2-4】七个预设：分开解 vs 联合解，以及门控')
    print('    %-5s %4s %6s | %8s %8s | %8s %8s | 门控'
          % ('', '壳', 'bestA', '只壳', '联合', '关|c|分', '关|c|合'))
    rows = []
    for name, strokes in ink.items():
        sw = stroke_weights(strokes)
        c0, e1v, e2v, l1, l2, W = principal(sw)
        t, w = project(sw, e2v)
        x, p = density(t, w)
        r = (np.arange(NR) + 0.5) * (R_SH / NR)
        xp = np.linspace(0.002, R_SH, NR)
        ps = 0.5 * (np.interp(xp, x, p) + np.interp(-xp, x, p))
        rho = np.maximum(abel_inv(xp, ps, r), 0.0)
        bestA = best_angle(strokes, c0)
        # 门控与 index.html 一致：bestA < 0.40 且「壳抓到的窄峰数 ≠ 1」
        gate = '开' if (bestA < 0.40 and name != '羽流') else '关'

        mask = r >= RMIN
        rm = rho[mask].max() if mask.any() else 0
        if rm <= 1e-12:
            continue
        tgt = np.where(mask, rho / rm, 0.0)

        pk = peaks_of(r, rho, thr=0.05)
        nSh = min(3, max(1, len(strokes)))
        keep = [] if name == '盘' else (pk[-nSh:] if pk else [])
        rhos = [k[0] for k in keep]
        wid = [W_SH * (1 - 0.14 * i) for i in range(len(rhos))]
        S = (np.stack([gauss(r, rhos[i], wid[i]) for i in range(len(rhos))], 1)
             if rhos else np.zeros((NR, 0)))
        u = np.clip(r / RD, 0, 1)
        D = np.stack([np.cos(i * np.pi * u) for i in range(16)], 1)

        # ① 壳
        a_shell = nnls(S[mask], tgt[mask]) if rhos else np.zeros(0)
        shell = (S @ a_shell) if rhos else np.zeros(NR)
        e_shell = rel(np.maximum(shell[mask], 0), tgt[mask]) if rhos else float('nan')

        # ② 联合：**正规方程**，与 JS 里的 Cholesky 同一实现。
        # 不能用 lstsq/SVD —— 它会返回最小范数解，把共线抵消掩盖掉（实测
        # 用 SVD 时涡的 |c| 总量只差 0.01，用正规方程才看到它涨到 11.6）。
        A = np.concatenate([S, D], 1)
        Am = A[mask].T @ A[mask] + 1e-9 * np.eye(A.shape[1])
        cj = np.linalg.solve(Am, A[mask].T @ tgt[mask])
        e_joint = rel(np.maximum(A @ cj, 0)[mask], tgt[mask])
        csum_joint = float(np.abs(cj[len(rhos):]).sum())

        # ③ 分开（壳 -> 残差 -> DCT）。与 JS **同一套**：正规方程 + 曲率惩罚 + 钉 u=0。
        # 不用 lstsq/SVD —— 它给最小范数解，会把共线与过拟合都掩盖掉。
        res = np.where(mask, tgt - shell, 0.0)
        Md = D[mask].T @ D[mask]
        tr = float(np.trace(Md))
        lam2 = (tr / 16) * 2e-2          # 二阶差分惩罚：剖面是连续介质，不该有高频
        v2 = np.array([1.0, -2.0, 1.0])
        for kk in range(14):
            Md[kk:kk + 3, kk:kk + 3] += lam2 * np.outer(v2, v2)
        wv = 4.0                          # 钉 u=0：DCT 在中心的取值接上 r=RMIN 处的残差
        Md += (wv ** 2) * np.ones((16, 16))
        bd = D[mask].T @ res[mask] + (wv ** 2) * res[np.argmax(mask)] * np.ones(16)
        Md[np.diag_indices(16)] += 1e-6
        cd = np.linalg.solve(Md, bd)
        fit = np.maximum(shell + D @ cd, 0)
        e_sep = rel(fit[mask], tgt[mask])
        csum_sep = float(np.abs(cd).sum())

        if len(rhos) == 1:
            gate = '关(n=1)'
        print('    %-5s %4d %6.2f | %7.1f%% %7.1f%% | %8.2f %8.2f | %s'
              % (name, len(rhos), bestA,
                 100 * e_shell if e_shell == e_shell else -1,
                 100 * e_joint, csum_sep, csum_joint, gate))
        rows.append((name, r, tgt, shell, fit, mask, rhos, e_sep))

    print('\n    => 联合解的 |c| 总量明显比分开解大（共线抵消）；门控关掉的三个：')
    print('       三瓣/法阵（ρ 是方位平均的伪量）、椭圆（只壳已经 6%）。')
    draw(os.path.join(ROOT, 'prof_fit.png'), rows)


def draw(path, rows):
    from PIL import Image, ImageDraw, ImageFont
    try:
        f17 = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 17)
        f12 = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 12)
    except Exception:
        f17 = f12 = ImageFont.load_default()
    CW, CH = 250, 180
    LEFT, TOP, GAP = 96, 48, 8
    n = len(rows)
    img = Image.new('RGB', (LEFT + CW * 2 + 3 * GAP + 12, TOP + n * (CH + GAP) + 12),
                    (10, 12, 20))
    d = ImageDraw.Draw(img)
    d.text((14, 12), 'rho(r)（Abel）vs 壳 + DCT8 —— 分开解', font=f17, fill=(232, 238, 248))
    for j, h in enumerate(['rho 与重构（白=目标 红=只壳 绿=壳+DCT）', '残差']):
        d.text((LEFT + j * (CW + GAP) + 4, TOP - 18), h, font=f12, fill=(150, 162, 182))
    for i, (name, r, tgt, shell, fit, mask, rhos, e_sep) in enumerate(rows):
        y0 = TOP + i * (CH + GAP)
        d.text((12, y0 + 4), name, font=f17, fill=(228, 234, 244))
        d.text((12, y0 + 26), '壳 %d' % len(rhos), font=f12, fill=(160, 170, 190))
        d.text((12, y0 + 42), '%.0f%%' % (100 * e_sep), font=f12, fill=(120, 235, 160))

        def frame(j):
            ox = LEFT + j * (CW + GAP)
            d.rectangle([ox, y0, ox + CW - 8, y0 + CH - 8], outline=(38, 44, 60))
            return ox + 4, y0 + 4, CW - 18, CH - 18

        bx, by, bw, bh = frame(0)
        mx = max(tgt.max(), fit.max(), 1e-9) * 1.05
        for arr, col, wd in ((tgt, (235, 238, 245), 2), (shell, (255, 120, 120), 1),
                             (fit, (120, 235, 160), 2)):
            pts = [(bx + bw * rr / R_SH, by + bh * (1 - vv / mx)) for rr, vv in zip(r, arr)]
            d.line(pts, fill=col, width=wd)
        for r0 in rhos:
            cxx = bx + bw * r0 / R_SH
            d.line([cxx, by, cxx, by + bh], fill=(72, 82, 100))
        d.line([bx, by + bh, bx + bw, by + bh], fill=(46, 54, 72))

        bx, by, bw, bh = frame(1)
        res = np.where(mask, tgt - fit, 0.0)
        sc = bh * 0.46 / max(np.abs(res).max(), 1e-9)
        pts = [(bx + bw * rr / R_SH, by + bh * 0.5 - vv * sc) for rr, vv in zip(r, res)]
        d.line(pts, fill=(255, 200, 90), width=1)
        d.line([bx, by + bh * 0.5, bx + bw, by + bh * 0.5], fill=(46, 54, 72))

    img.save(path)
    print('\n出图 ->', path)


if __name__ == '__main__':
    main()
