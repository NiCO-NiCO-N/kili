"""壳厚 δ 到底能不能读？—— 给 P8 那句「厚度仍不测」做裁决。

P8 的原文：「厚度仍不测（δ 的 Abel 峰宽被 bin 0.0096/核 0.030 卡住，都读 0.02）」。
但 `ink_prof.py` 里 `peaks_of` 的注释记了另一件事：那个「都读 0.02」是**判据写反**
的产物 —— 第一版走半高的条件是 `p[L] <= p[L-1]`（要求「不再下降」），等于一步都不走，
所有峰的半高宽退化成地板 0.012，看起来像尺子的极限。修好之后，环读到 0.077。

所以问题不是「墨迹里有没有厚度」，而是「那个 0.02 是谁量的」。
这个脚本把三条来源分开：

  A. 尺子的 PSF        —— 理想 δ 圆（点精确在圆上）：核宽 + Abel 端点奇点贡献
  B. 墨迹自身的法向离散 —— 同一个圆加横向抖动 σ = 0.01 / 0.02 / 0.04
  C. 相邻笔的撑宽      —— 两笔靠到 0.06 以内时，峰还分得开吗

判据（三条都要过才算「读得出」）：
  1. 分化：八个预设的 δ 读数，极差/中位 > 20%（否则就是一个常量，写死更诚实）
  2. 单调：抖动 σ 增大时 δ 单调上升，斜率 > 0.5（斜率 ≈ 1 才是真的在测抖动）
  3. 超 PSF：预设读数必须显著高于 A（理想 δ 圆的读数），否则测到的是尺子

换算：shader 的壳剖面是 exp(−x²·1.35)，x = (r−ρ)/w
      ⇒ 半高 HWHM = sqrt(ln2/1.35)·w = 0.7165·w ⇒ w = HWHM / 0.7165
      当前 WID = max(0.006, 0.052·(1 − 0.14i))，即 w = 0.052 / 0.045 / 0.038

用法：python tools/delta_probe.py
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ink_prof as ip                                     # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

K_HWHM = 0.7165        # HWHM / w
W_NOW = [0.052, 0.045, 0.038]


def profile(strokes, h=0.030, nr=ip.NR):
    """墨迹 → (r, ρ)。与 ink_prof.main 同一套，只是把核宽暴露出来。"""
    sw = ip.stroke_weights(strokes)
    c, e1, e2, l1, l2, W = ip.principal(sw)
    t, w = ip.project(sw, e2)
    x, p = ip.density(t, w, h=h, nr=nr)
    r = (np.arange(nr) + 0.5) * (ip.R_SH / nr)
    xp = np.linspace(0, ip.R_SH, nr)
    pp = np.interp(xp, x[x >= 0], p[x >= 0])
    rho = np.maximum(ip.abel_inv(xp, pp, r), 0.0)
    return r, rho


def read(strokes, h=0.030, thr=0.10, shells=3):
    r, rho = profile(strokes, h=h)
    pk = ip.peaks_of(r, rho, thr=thr)[:shells]
    return [(k[0], k[1] / K_HWHM, k[2]) for k in pk], rho.max()


def rms_width(r, rho, center, half=0.22):
    """二阶矩宽度：sqrt(∫(r−ρ)²ρ dr / ∫ρ dr)，窗口 ±half。
    比半高宽稳 —— 半高宽要「走到相邻谷」，一有噪声就停在最近的小谷上（见 B 段）。"""
    m = np.abs(r - center) < half
    w = rho[m]
    if w.sum() <= 1e-12:
        return float('nan')
    dx = r[m] - center
    return float(math.sqrt(max((w * dx * dx).sum() / w.sum(), 0.0)))


def median_gap(strokes):
    """法向点间距的中位数（弧长意义上的）—— 用来判定 δ 读数是不是「采样密度」。"""
    gaps = []
    for s in strokes:
        p = np.asarray(s, dtype=float)
        if len(p) < 2:
            continue
        gaps.extend(np.linalg.norm(np.diff(p, axis=0), axis=1).tolist())
    return float(np.median(gaps)) if gaps else float('nan')


# ------------------------------------------------------------------ 合成对照
def circle(r0=0.72, n=400, jitter=0.0, seed=0):
    rng = np.random.default_rng(seed)
    th = np.linspace(0, 2 * math.pi, n, endpoint=False)
    rr = r0 + rng.normal(0.0, jitter, n) if jitter > 0 else np.full(n, r0)
    return [[[rr[i] * math.cos(th[i]), rr[i] * math.sin(th[i])] for i in range(n)]]


def two_rings(r0=0.72, gap=0.06, n=400):
    a = circle(r0, n)[0]
    b = circle(r0 + gap, n)[0]
    return [a, b]


def fmt(pk):
    if not pk:
        return '—'
    return ' '.join('%.3f(w%.3f)' % (p, w) for p, w, _ in pk)


def main():
    ink = json.load(open(os.path.join(HERE, '_ink.json'), encoding='utf-8'))

    print('=== A. 尺子的 PSF：理想 δ 圆（点精确落在圆上）===')
    for h in (0.030, 0.020, 0.012):
        pk, _ = read(circle(0.72, 400, 0.0), h=h)
        print('  核宽 h=%.3f  峰 %s  →  HWHM %.4f' %
              (h, fmt(pk), pk[0][1] * K_HWHM if pk else float('nan')))

    print('\n=== B. 墨迹法向抖动：δ 跟着 σ 走吗（核 h=0.030 / 0.012）===')
    for h in (0.030, 0.012):
        base = None
        print('  -- 核 h=%.3f，用二阶矩宽度（比半高宽稳）' % h)
        for s in (0.0, 0.005, 0.010, 0.020, 0.040, 0.080):
            r, rho = profile(circle(0.72, 400, s), h=h)
            sig = rms_width(r, rho, 0.72)
            if base is None:
                base = sig
            print('    σ=%.3f  二阶矩 %.4f  (Δ %.4f)  → 理论 1.64σ + 基线 %.4f = %.4f'
                  % (s, sig, sig - base, base, 1.64 * s + base * (1 if False else 1)))
    print('  说明：二阶矩 ≈ sqrt(PSF² + (1.64σ)²)。若 σ 段单调上升，则「法向离散」可测；')
    print('        半高宽那段（见运行前版本）在 σ≥0.01 就崩，因为它会停到最近的小谷。')

    print('\n=== C. 相邻笔撑宽：两圈间距 vs 可分辨 ===')
    for gap in (0.04, 0.06, 0.10, 0.16):
        pk, _ = read(two_rings(0.72, gap), h=0.030)
        print('  间距 %.2f  →  %d 个峰  %s' % (gap, len(pk), fmt(pk)))

    print('\n  —— 合并（与 index.html 同一规则：间距 < 0.10 按峰高加权）')
    SHRES = 0.10
    for gap in (0.04, 0.06, 0.10):
        pk, _ = read(two_rings(0.72, gap), h=0.030)
        mg = [list(p) for p in pk]
        for i in range(len(mg) - 2, -1, -1):
            if mg[i + 1][0] - mg[i][0] < SHRES:
                a0, a1 = mg[i][2], mg[i + 1][2]
                s = a0 + a1
                mg[i] = [(a0 * mg[i][0] + a1 * mg[i + 1][0]) / s if s > 0 else mg[i][0],
                         mg[i][1], s]
                mg.pop(i + 1)
        print('    间距 %.2f  →  %s   真值中点 %.3f'
              % (gap, fmt([(m[0], m[1], m[2]) for m in mg]) or '—', 0.72 + gap / 2))

    print('\n=== 八个预设（核 h=0.030 / 0.012 各一遍）===')
    print('%-5s %-26s %-26s %-9s %s' % ('预设', 'h=0.030', 'h=0.012', '点间距', '二阶矩'))
    agg = []
    for name, strokes in ink.items():
        pk3, _ = read(strokes, h=0.030)
        pk1, _ = read(strokes, h=0.012)
        ws = [p[1] for p in pk3]
        gap = median_gap(strokes)
        r, rho = profile(strokes, h=0.012)
        pk_all = ip.peaks_of(r, rho, thr=0.10)[:1]
        rms = rms_width(r, rho, pk_all[0][0]) if pk_all else float('nan')
        print('%-5s %-26s %-26s %-9.4f %.4f' % (name, fmt(pk3), fmt(pk1), gap, rms))
        if ws:
            agg.append((name, float(np.median(ws)), max(ws), min(ws)))

    print('\n=== δ 读数是不是「采样密度」？ ===')
    pairs = []
    for name, strokes in ink.items():
        pk1, _ = read(strokes, h=0.012)
        if pk1:
            pairs.append((median_gap(strokes), max(p[1] for p in pk1)))
    if len(pairs) >= 3:
        g = np.array([p[0] for p in pairs])
        wv = np.array([p[1] for p in pairs])
        cc = float(np.corrcoef(g, wv)[0, 1])
        print('  点间距 vs h=0.012 的 w：相关 %.2f（%d 个预设）' % (cc, len(pairs)))
        print('  若相关 > 0.7，说明读出来的是「墨迹不是连续线」，不是笔的粗细。')

    print('\n=== 判据 ===')
    if agg:
        med = np.median([a[1] for a in agg])
        lo = min(a[d] for a in agg for d in (2, 3))
        hi = max(a[2] for a in agg)
        print('  1 分化：中位 w=%.3f  极差 %.3f–%.3f  → 极差/中位 %.0f%%  %s'
              % (med, lo, hi, 100 * (hi - lo) / max(med, 1e-9),
                 '过' if (hi - lo) / max(med, 1e-9) > 0.20 else '不过（写死更诚实）'))

    # 图：每预设 ρ + 峰位/半高宽
    draw(ink)


def draw(ink):
    from PIL import Image, ImageDraw, ImageFont
    try:
        f16 = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 16)
        f12 = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 12)
    except Exception:
        f16 = f12 = ImageFont.load_default()

    names = list(ink.keys())
    CW, CH, GAP, TOP, LEFT = 300, 170, 10, 54, 110
    W = LEFT + 2 * CW + GAP + 16
    H = TOP + ((len(names) + 1) // 2) * (CH + GAP) + 16
    img = Image.new('RGB', (W, H), (248, 249, 252))     # light 主题
    d = ImageDraw.Draw(img)
    d.text((14, 12), '壳厚 δ：Abel 反演 ρ(r) 的峰与半高宽（实线=ρ，竖线=峰位，横杠=±HWHM）',
           font=f16, fill=(28, 32, 44))

    for i, name in enumerate(['__PSF__'] + names):
        col = i % 2
        row = i // 2
        ox = LEFT + col * (CW + GAP)
        oy = TOP + row * (CH + GAP)
        d.rectangle([ox, oy, ox + CW - 10, oy + CH - 10], outline=(206, 212, 226))

        if name == '__PSF__':
            strokes = circle(0.72, 400, 0.0)
            label, note = '理想 δ 圆（尺子）', '测到的是核宽+奇点'
        else:
            strokes = ink[name]
            label, note = name, ''
        r, rho = profile(strokes, h=0.030)
        pk = ip.peaks_of(r, rho, thr=0.10)[:3]

        mx = max(rho.max(), 1e-9) * 1.08
        bx, by, bw, bh = ox + 6, oy + 26, CW - 24, CH - 44

        def X(v):
            return bx + bw * v / ip.R_SH

        def Y(v):
            return by + bh * (1 - v / mx)

        d.text((ox + 6, oy + 6), label, font=f16, fill=(28, 32, 44))
        if note:
            d.text((ox + 90, oy + 9), note, font=f12, fill=(150, 158, 174))

        d.line([bx, by + bh, bx + bw, by + bh], fill=(210, 216, 228))
        d.line([(X(a), Y(b)) for a, b in zip(r, rho)], fill=(56, 84, 160), width=2)

        for j, (p, wh, ht) in enumerate(pk):
            d.line([X(p), by, X(p), by + bh], fill=(214, 96, 72))
            # 半高处的横杠：高度 = 0.5 × 该峰的实际高度（ht 是 p[i]/p.max()）
            yh = Y(0.5 * ht * rho.max())
            d.line([X(p - wh), yh, X(p + wh), yh], fill=(240, 160, 60), width=2)
            # 标注只给够高的峰，且错开 y —— 否则挤在一起全糊
            if ht >= 0.18:
                d.text((X(p) + 2, by + 2 + j * 13), '%.2f w%.3f' % (p, wh / K_HWHM),
                       font=f12, fill=(190, 70, 50))

    img.save(os.path.join(ROOT, 'delta_prof.png'))
    print('\n出图 →', os.path.join(ROOT, 'delta_prof.png'))


if __name__ == '__main__':
    main()
