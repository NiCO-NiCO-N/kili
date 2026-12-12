#!/usr/bin/env python3
"""把同一笔墨迹的一组静帧拼成条带（生命周期 / 时间轴对照）。

用法：python tools/life_strip.py out.png "标题" a.png b.png ...
      （文件名里的数字当标签，按数字升序排列）

为什么要裁剪：截图是 900×580 的整页，右侧 1/3 是 HUD。不裁的话
每条带里有一半是读数面板，图就没法看了。裁切窗口按当前相机固定。
"""
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFont

CROP = (172, 96, 592, 478)     # 左侧场区（右边界躲开 HUD 的 600，左边躲开调试读数）
CW = 300                        # 每格宽


def font(size):
    for p in ("C:/Windows/Fonts/msyh.ttc", "C:/Windows/Fonts/simhei.ttf"):
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def label_of(path):
    m = re.search(r"(-?\d+(?:\.\d+)?)\.png$", os.path.basename(path))
    return m.group(1) if m else os.path.basename(path)[:-4]


def main():
    out, title = sys.argv[1], sys.argv[2]
    paths = sys.argv[3:]
    paths.sort(key=lambda p: float(label_of(p)))
    ch = int(CW * (CROP[3] - CROP[1]) / (CROP[2] - CROP[0]))
    sheet = Image.new("RGB", (len(paths) * (CW + 4) + 4, ch + 46), (12, 13, 17))
    d = ImageDraw.Draw(sheet)
    f15, f13 = font(15), font(13)
    d.text((10, 8), title, font=f15, fill=(230, 231, 236))
    for i, p in enumerate(paths):
        im = Image.open(p).convert("RGB").crop(CROP).resize((CW, ch), Image.LANCZOS)
        x = 4 + i * (CW + 4)
        sheet.paste(im, (x, 32))
        d.text((x + 6, ch + 34), "age " + label_of(p), font=f13, fill=(184, 188, 198))
    sheet.save(out)
    print("saved", out, sheet.size)


if __name__ == "__main__":
    main()
