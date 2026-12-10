#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把两张截图裁掉右侧面板后并排，用于 before/after 对比。

用法：python tools/sbs.py out.png left.png right.png [--xmax=600] [--gap=8]
"""
import sys

try:
    from PIL import Image
except ImportError:
    print('需要 pillow: pip install pillow')
    sys.exit(2)


def main(a):
    out, left, right = a[0], a[1], a[2]
    xmax, gap = 600, 8
    for s in a[3:]:
        if s.startswith('--xmax='):
            xmax = int(s.split('=')[1])
        elif s.startswith('--gap='):
            gap = int(s.split('=')[1])

    li = Image.open(left).convert('RGB')
    ri = Image.open(right).convert('RGB')
    w = min(xmax, li.width, ri.width)
    h = min(li.height, ri.height)
    li = li.crop((0, 0, w, h))
    ri = ri.crop((0, 0, w, h))

    canvas = Image.new('RGB', (w * 2 + gap, h), (12, 14, 20))
    canvas.paste(li, (0, 0))
    canvas.paste(ri, (w + gap, 0))
    canvas.save(out)
    print(f'{out}  {canvas.width}x{canvas.height}')


if __name__ == '__main__':
    if len(sys.argv) < 4:
        print(__doc__)
        sys.exit(1)
    main(sys.argv[1:])
