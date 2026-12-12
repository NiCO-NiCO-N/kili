#!/usr/bin/env python3
"""P12 时间扫帧：总亮度 / 亮区半径 / 边缘高频，输出 CSV 与曲线图。

用法：python tools/time_probe.py "_shots/p12/t_*.png" p12_time.png
截图须保持同一相机、steps、scale；文件名中的最后一个下划线字段是 age。
"""
import glob
import math
import os
import re
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont


def font(size):
    for p in ("C:/Windows/Fonts/msyh.ttc", "C:/Windows/Fonts/simhei.ttf"):
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def age_of(path):
    m = re.search(r"(-?\d+(?:\.\d+))\.png$", os.path.basename(path))
    if not m:
        raise ValueError("文件名末尾必须是 age：t_2.40.png -> " + path)
    return float(m.group(1))


def lum_of(path):
    im = np.asarray(Image.open(path).convert("RGB"), dtype=np.float64) / 255.0
    h, w = im.shape[:2]
    # 只量场，不量右侧 HUD。
    x1 = int(w * 0.065)
    x2 = min(int(w * 0.67), x1 + int(h * 1.05))
    y1, y2 = int(h * 0.035), int(h * 0.965)
    a = im[y1:y2, x1:x2]
    return a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722


def measure(path, empty=None):
    """empty = 场已消失时截的一帧。背景不是常数（中心有一团固定的柔光），
    只减角落中位数会把那团柔光当成「亮区」—— 实测空场也能量出 r=43.7、
    6000 像素，与 age=0.15 的初生球读数**一模一样**。所以必须减整帧背景。"""
    lum = lum_of(path)
    if empty is not None:
        ref = lum_of(empty)
        if ref.shape != lum.shape:
            raise SystemExit("空场参照尺寸不一致：应在相同窗口/scale 下截取")
        v = np.maximum(lum - ref, 0.0)
    else:
        corners = np.concatenate((lum[:20, :20].ravel(), lum[-20:, -20:].ravel()))
        v = np.maximum(lum - float(np.median(corners)), 0.0)
    mask = v > 0.045
    area = int(mask.sum())
    radius = math.sqrt(area / math.pi) if area else 0.0
    lap = (-4.0 * v[1:-1, 1:-1] + v[:-2, 1:-1] + v[2:, 1:-1]
           + v[1:-1, :-2] + v[1:-1, 2:])
    edge = float(np.abs(lap)[mask[1:-1, 1:-1]].mean()) if area > 4 else 0.0
    return float(v.mean()), radius, edge, area


def main():
    empty, out = None, "p12_time.png"
    pats = []
    for x in sys.argv[1:]:
        if x.startswith("--empty="):
            empty = x.split("=", 1)[1]
        elif x.startswith("--out="):
            out = x.split("=", 1)[1]
        else:
            pats.append(x)
    paths = []
    for p in pats:
        paths += glob.glob(p)
    paths = sorted(set(paths), key=age_of)
    if len(paths) < 3:
        raise SystemExit("至少需要三帧")
    rows = [(age_of(p), *measure(p, empty)) for p in paths]
    print("age,brightness,radius,edge,area" + ("   (已减空场参照)" if empty else ""))
    for r in rows:
        print("%.3f,%.6f,%.3f,%.6f,%d" % r)
    a = np.array([r[:4] for r in rows], dtype=np.float64)
    print("非单调拐点（亮度/半径/高频）：", end=" ")
    turns = []
    for k in range(1, 4):
        v = a[:, k]
        turns.append(int(np.sum((v[1:-1] - v[:-2]) * (v[2:] - v[1:-1]) < -1e-10)))
    print(turns, "；末帧亮度/峰值 = %.3f" % (a[-1, 1] / max(a[:, 1].max(), 1e-9)))

    W, H = 980, 480
    sheet = Image.new("RGB", (W, H), (13, 14, 18))
    d = ImageDraw.Draw(sheet)
    f18, f13 = font(20), font(14)
    d.text((24, 16), "P12 生命周期 · 同一笔墨迹的时间曲线", font=f18, fill=(232, 233, 238))
    x0, y0, pw, ph = 68, 72, 860, 320
    d.rectangle((x0, y0, x0 + pw, y0 + ph), outline=(70, 73, 84))
    colors = [(238, 112, 82), (90, 174, 255), (196, 126, 255)]
    labels = ["总亮度", "亮区半径", "边缘高频"]
    ages = a[:, 0]
    for k in range(1, 4):
        v = a[:, k]
        vn = v / max(v.max(), 1e-9)
        pts = []
        for i, val in enumerate(vn):
            x = x0 + (ages[i] - ages[0]) / max(ages[-1] - ages[0], 1e-9) * pw
            y = y0 + ph - val * ph
            pts.append((x, y))
        d.line(pts, fill=colors[k - 1], width=3)
        for x, y in pts:
            d.ellipse((x - 3, y - 3, x + 3, y + 3), fill=colors[k - 1])
    # 图例放框上方，避免和曲线叠在一起
    for k in range(1, 4):
        d.text((x0 + 14 + (k - 1) * 130, y0 - 20), labels[k - 1],
               font=f13, fill=colors[k - 1])
    step = max(1, len(rows) // 12)
    for i in range(0, len(rows), step):
        x = x0 + (ages[i] - ages[0]) / max(ages[-1] - ages[0], 1e-9) * pw
        d.text((x - 15, y0 + ph + 12), "%.2f" % ages[i], font=f13, fill=(160, 164, 176))
    d.text((24, H - 36), "目标：不是「长满后直线变暗」；有盛期波动、有碎片尾、末端归零。",
           font=f13, fill=(176, 179, 188))
    sheet.save(out)
    print("saved", out)


if __name__ == "__main__":
    main()
