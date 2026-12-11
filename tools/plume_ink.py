"""把 `plumePts()` 的墨迹几何画出来 —— 只看笔画，不看场。

目的：回答「羽流是什么」。它不是一张火焰图，是**一组被安排过的竖缕**：
每笔的横向位置 x = cx(u) + t·w(u)，其中
  cx(u) = 0.30u²        中心线（要测出来的脊线）
  w(u)  = 0.08 + 0.26u  半宽（要测出来的锥形扩张）
  t ∈ {-1,-0.5,0,0.5,1} 5 笔等距排开
所以「宽度随高度增长」在墨迹里表现为**笔在扇开**，这是后面所有怪相的源头。

用法：python tools/plume_ink.py
"""
import os
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H = 720, 900
PAD = 90
Y0, Y1 = -0.80, 0.84          # 与 plumePts 的 y 范围一致
XL, XR = -0.75, 0.85


def to_px(x, y):
    px = PAD + (x - XL) / (XR - XL) * (W - 2 * PAD)
    py = H - PAD - (y - Y0) / (Y1 - Y0) * (H - 2 * PAD)
    return px, py


def stroke(j, NL=5, n=160):
    t = (j / (NL - 1)) * 2 - 1 if NL > 1 else 0.0
    out = []
    for i in range(n + 1):
        u = i / n
        y = -0.80 + 1.64 * u
        cx = 0.30 * u * u
        w = 0.08 + 0.26 * u
        wob = 0.022 * np.sin(u * np.pi * 5 + j * 1.9)
        out.append((cx + t * w + wob, y, u, t))
    return out


def main():
    img = Image.new('RGB', (W, H), (10, 12, 20))
    d = ImageDraw.Draw(img)

    # 网格：每 0.2 一条
    for g in np.arange(-0.6, 0.81, 0.2):
        a = to_px(XL, g); b = to_px(XR, g)
        d.line([a, b], fill=(26, 30, 44))
    for g in np.arange(-0.6, 0.81, 0.2):
        a = to_px(g, Y0); b = to_px(g, Y1)
        d.line([a, b], fill=(26, 30, 44))

    # 中心线 cx(u)
    cl = [(0.30 * (i / 100) ** 2, -0.80 + 1.64 * (i / 100)) for i in range(101)]
    d.line([to_px(x, y) for x, y in cl], fill=(70, 60, 40), width=2)

    # 包络 ±w(u)
    for s in (+1, -1):
        env = [(0.30 * (i / 100) ** 2 + s * (0.08 + 0.26 * (i / 100)),
                -0.80 + 1.64 * (i / 100)) for i in range(101)]
        d.line([to_px(x, y) for x, y in env], fill=(40, 90, 120), width=2)

    # 5 笔
    cols = [(120, 200, 255), (150, 220, 210), (235, 235, 245),
            (150, 220, 210), (120, 200, 255)]
    for j in range(5):
        p = stroke(j)
        d.line([to_px(x, y) for x, y, _, _ in p], fill=cols[j], width=3)

    # 几个高度上标出笔间距（顶部间距 0.17 vs 底部 0.04）
    for u, lab in ((0.0, 'u=0'), (0.5, 'u=0.5'), (1.0, 'u=1')):
        y = -0.80 + 1.64 * u
        w = 0.08 + 0.26 * u
        cx = 0.30 * u * u
        a = to_px(cx - w, y); b = to_px(cx + w, y)
        d.line([a, b], fill=(200, 150, 60), width=2)
        for s in (-1, -0.5, 0, 0.5, 1):
            px, py = to_px(cx + s * w, y)
            d.ellipse([px - 3, py - 3, px + 3, py + 3], fill=(255, 200, 90))
        d.text((b[0] + 8, b[1] - 6), 'gap %.2f' % (0.5 * w), fill=(215, 175, 100))

    d.text((PAD, 40), 'plumePts(): 5 strokes, x = 0.30u^2 + t*(0.08+0.26u)',
           fill=(225, 230, 240))
    d.text((PAD, 62), 'width grows by SPREADING the strokes apart, not by thickening one',
           fill=(150, 160, 180))
    d.text((PAD, H - 62), 'orange = gap between neighbouring strokes (0.04 at bottom -> 0.17 at top)',
           fill=(180, 150, 100))

    out = os.path.join(ROOT, 'plume_ink.png')
    img.save(out)
    print('wrote', out, img.size)

    # 数字：笔间距 vs 典型壳半径，判断会不会融合
    print('\n   u    gap=0.5w   stroke spacing / 笔宽')
    for u in (0.0, 0.25, 0.5, 0.75, 1.0):
        w = 0.08 + 0.26 * u
        print('  %.2f   %.3f' % (u, 0.5 * w))


if __name__ == '__main__':
    main()
