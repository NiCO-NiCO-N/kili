"""3D 场的切片图：速度幅值（不是密度 —— 密度只活 0.6 个单位高，看不出羽流全貌）。"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__))))
from fluid3d_eval import Field


def shot(fld, plane, at, size=300):
    from PIL import Image
    im = Image.new('RGB', (size, size), (8, 10, 18))
    px = im.load()
    B = fld.BOX
    # 峰值用内点的 99 分位，避免单点尖峰把整图压黑
    vals = []
    for j in range(1, fld.N - 1, 2):
        for i in range(1, fld.N - 1, 2):
            for k in range(1, fld.N - 1, 2):
                b = (j * fld.N + i) * fld.N + k
                vals.append(math.sqrt(fld.u[b] ** 2 + fld.v[b] ** 2 + fld.w[b] ** 2))
    vals.sort()
    peak = vals[-1] or 1.0        # 用真峰值：99 分位会把源区整片压到 1.0（上一版全白）

    for py in range(size):
        for pxx in range(size):
            a = -B + 2 * B * pxx / (size - 1.0)
            c = -B + 2 * B * (size - 1 - py) / (size - 1.0)
            if plane == 'xz':
                uu = fld.at(fld.u, a, at, c); vv = fld.at(fld.v, a, at, c); ww = fld.at(fld.w, a, at, c)
            else:
                uu = fld.at(fld.u, a, c, at); vv = fld.at(fld.v, a, c, at); ww = fld.at(fld.w, a, c, at)
            t = min(1.0, math.sqrt(uu * uu + vv * vv + ww * ww) / peak) ** 0.35
            px[pxx, py] = (int(16 + 239 * t ** 1.9),
                           int(20 + 210 * t ** 1.2),
                           int(40 + 170 * t ** 0.8))
    return im


def main():
    from PIL import Image, ImageDraw, ImageFont
    # plane='xy' 固定 z（竖直切片）；plane='xz' 固定 y（水平切片）
    panels = [
        ('_c_0_0', 'xy', 0.0, '自然羽流 · 竖直切片 z=0'),
        ('_c_0_0', 'xz', 0.0, '自然羽流 · 水平切片 y=0'),
        ('_c_0.15_0', 'xy', 0.0, '横风 0.15 · 竖直切片 z=0'),
        ('_c_0.15_0', 'xz', 0.0, '横风 0.15 · 水平切片 y=0'),
    ]
    S = 300
    out = Image.new('RGB', (S * 2, S * 2), (8, 10, 18))
    d = ImageDraw.Draw(out)
    try:
        font = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 17)
    except Exception:
        font = ImageFont.load_default()
    cache = {}
    for idx, (nm, plane, at, lab) in enumerate(panels):
        if nm not in cache:
            cache[nm] = Field('_shots/%s.bin' % nm)
        im = shot(cache[nm], plane, at, S)
        x, y = (idx % 2) * S, (idx // 2) * S
        out.paste(im, (x, y))
        d.rectangle([x, y, x + S - 1, y + 28], fill=(10, 13, 22))
        d.text((x + 9, y + 5), lab, font=font, fill=(180, 220, 250))
    out.save('fluid3d_slices.png')
    print('ok', out.size)


if __name__ == '__main__':
    main()
