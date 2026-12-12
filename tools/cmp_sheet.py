"""新旧对照图：一行旧、一行新，同一个预设上下对齐。

用法：python tools/cmp_sheet.py <旧目录> <新目录> <输出.png> [标题]
两边的文件名必须一致（预设名.png）。只裁左侧 600px（右边是读数面板）。
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

CW, CH = 430, 277          # 每格尺寸（保持 1.55:1，与 900×580 接近）
XMAX = 600                 # 面板从 600 开始


def font(sz):
    for p in ('C:/Windows/Fonts/msyh.ttc', 'C:/Windows/Fonts/simhei.ttf'):
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, sz)
            except Exception:
                pass
    return ImageFont.load_default()


def cell(path):
    im = Image.open(path).convert('RGB')
    w, h = im.size
    im = im.crop((0, 0, min(w, XMAX), h)).resize((CW, CH), Image.LANCZOS)
    return im


def main(old_dir, new_dir, out, title=''):
    names = sorted(n for n in os.listdir(new_dir) if n.lower().endswith('.png'))
    n = len(names)
    pad, head = 6, 34
    W = n * (CW + pad) + pad
    H = head + 2 * (CH + pad) + pad
    sheet = Image.new('RGB', (W, H), (12, 12, 15))
    d = ImageDraw.Draw(sheet)
    f14, f16 = font(15), font(17)
    d.text((10, 9), title or 'P11 · 上：旧（nrm=0 phase=0）　下：新', font=f16, fill=(228, 228, 232))

    for i, nm in enumerate(names):
        x = pad + i * (CW + pad)
        for row, src in enumerate((old_dir, new_dir)):
            p = os.path.join(src, nm)
            y = head + row * (CH + pad)
            if not os.path.exists(p):
                d.rectangle([x, y, x + CW, y + CH], fill=(24, 24, 28))
                d.text((x + 8, y + 8), '缺失 ' + nm, font=f14, fill=(200, 90, 80))
                continue
            sheet.paste(cell(p), (x, y))
        d.text((x + 4, head + 2 * (CH + pad) - 2), nm, font=f14, fill=(190, 190, 196))
    sheet.save(out)
    print('%s  %d×%d  %d 列' % (out, W, H, n))


if __name__ == '__main__':
    a = sys.argv[1:]
    main(a[0], a[1], a[2], a[3] if len(a) > 3 else '')
