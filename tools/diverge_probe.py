#!/usr/bin/env python3
"""P20 diverge_probe：九张静帧的五个特征 + 两两距离 + 分簇验收。

用法：
    python tools/diverge_probe.py _shots/dv/p18
    python tools/diverge_probe.py _shots/dv/p16 --vs=_shots/dv/p17

只量画布（遮掉 HUD 与右侧面板）：ROI = x∈[4,596], y∈[98,512]。
五个特征（全部不靠眼睛）：
  hue   色相直方图峰位（度）         —— 第一眼的颜色
  spec  高亮+局部对比像素占比         —— 有没有「面 / 高光」
  edge  梯度幅值 95 分位             —— 边界硬不硬
  hf    ‖图−3×3模糊‖² / ‖图‖²        —— 纹理碎不碎
  turn  径向亮度剖面的显著转折数     —— 有没有内部结构
"""
import os
import sys
import glob
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFont

Y0, Y1, X0, X1 = 98, 512, 4, 596
# P16 列联表给出的相态主相（用于分簇验收）
GROUPS = {
    "晶": ["环", "三瓣", "椭圆", "法阵", "双子"],
    "浆": ["涡"],
    "流": ["盘", "焰"],
    "混": ["羽流"],
}


def font(sz):
    for p in ("C:/Windows/Fonts/msyh.ttc", "C:/Windows/Fonts/simhei.ttf"):
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, sz)
            except Exception:
                pass
    return ImageFont.load_default()


def load(path):
    a = np.asarray(Image.open(path).convert("RGB"), dtype=np.float64) / 255.0
    a = a[Y0:Y1, X0:X1]
    lum = a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722
    return a, lum


def blur3(v):
    p = np.pad(v, 1, mode="edge")
    return (p[:-2, :-2] + p[:-2, 1:-1] + p[:-2, 2:]
            + p[1:-1, :-2] + p[1:-1, 1:-1] + p[1:-1, 2:]
            + p[2:, :-2] + p[2:, 1:-1] + p[2:, 2:]) / 9.0


def hue_of(a, lum):
    """色相直方图峰位（度）。只在看得见的像素上统计。"""
    m = lum > 0.09
    if m.sum() < 50:
        return float("nan"), 0.0
    rgb = a[m]
    r, g, b = rgb[:, 0], rgb[:, 1], rgb[:, 2]
    mx = rgb.max(1)
    mn = rgb.min(1)
    d = mx - mn + 1e-9
    h = np.zeros_like(mx)
    i = (mx == r) & (mx != g)
    h[i] = ((g[i] - b[i]) / d[i]) % 6.0
    i = (mx == g) & (mx != r)
    h[i] = (b[i] - r[i]) / d[i] + 2.0
    i = (mx == b) & (mx != r)
    h[i] = (r[i] - g[i]) / d[i] + 4.0
    h = (h * 60.0) % 360.0
    w = (mx - mn)  # 饱和度加权：近白像素不该决定色相
    hist, _ = np.histogram(h, bins=36, range=(0, 360), weights=w)
    # 圆滑 3 箱（环）
    k = np.array([0.25, 0.5, 0.25])
    hs = np.convolve(np.concatenate([hist[-1:], hist, hist[:1]]), k, "valid")
    pk = int(np.argmax(hs))
    return (pk + 0.5) * 10.0, float(m.sum()) / lum.size


def features(path):
    a, lum = load(path)
    mask = lum > 0.055
    if mask.sum() < 50:
        return dict(hue=float("nan"), spec=0.0, edge=0.0, hf=0.0, turn=0, n=int(mask.sum()))
    hue, bright = hue_of(a, lum)

    # 局部对比：像素相对 3×3 均值的超出量
    b3 = blur3(lum)
    lo = lum - b3
    spec = np.mean((lum > 0.72) & (lo > 0.05)) / max(np.mean(mask), 1e-6)

    # 梯度幅值
    gy, gx = np.gradient(lum)
    g = np.hypot(gx, gy)
    edge = float(np.percentile(g[mask], 95))

    # 高频能量占比
    hf = float(np.sum((lum - b3)[mask] ** 2) / max(np.sum(lum[mask] ** 2), 1e-9))

    # 径向亮度剖面：以亮度重心为中心，2px 一箱
    w = np.maximum(lum - 0.02, 0.0)
    ys, xs = np.mgrid[0:lum.shape[0], 0:lum.shape[1]]
    sw = w.sum() + 1e-9
    cy = float((ys * w).sum() / sw)
    cx = float((xs * w).sum() / sw)
    rr = np.hypot(xs - cx, ys - cy).ravel()
    lv = lum.ravel()
    nb = 70
    idx = np.clip((rr / 2.0).astype(int), 0, nb - 1)
    prof = np.bincount(idx, weights=lv, minlength=nb) / np.maximum(np.bincount(idx, minlength=nb), 1)
    prof = np.convolve(prof, np.array([0.25, 0.5, 0.25]), "same")
    # 只看到亮区消失（半径）为止，之后是背景噪声
    rmax = rr[rr < 2.0 * nb]
    top = np.max(prof[:60])
    last = 0
    for i in range(60):
        if prof[i] > 0.06 * top:
            last = i
    turns = 0
    if last > 3:
        p = prof[:last + 1]
        d = np.diff(p)
        # 显著转折：斜率变号且两侧幅度 > 2% 峰值
        thr = 0.02 * top
        for i in range(1, len(d)):
            if d[i - 1] * d[i] < 0 and min(abs(d[i - 1]), abs(d[i])) > thr / 1.0:
                turns += 1
    return dict(hue=hue, spec=float(spec), edge=edge, hf=hf, turn=int(turns), n=int(mask.sum()))


KEYS = ["hue", "spec", "edge", "hf", "turn"]


def load_set(d):
    out = {}
    for p in sorted(glob.glob(os.path.join(d, "*.png"))):
        out[os.path.splitext(os.path.basename(p))[0]] = features(p)
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    d = args[0] if args else "_shots/dv/p18"
    vs = None
    for a in sys.argv[1:]:
        if a.startswith("--vs="):
            vs = a.split("=", 1)[1]
    tab = load_set(d)
    names = list(tab.keys())
    if not names:
        raise SystemExit("没有 PNG：" + d)
    cur = tab
    old = load_set(vs) if vs else None

    print("=== 特征表（%s） ===" % d)
    print("name\thue\tspec\tedge\thf\tturn\tbright")
    for n in names:
        r = cur[n]
        print("%s\t%.0f\t%.4f\t%.4f\t%.4f\t%d\t%.3f" % (
            n, r["hue"], r["spec"], r["edge"], r["hf"], r["turn"], r["n"] / float((Y1 - Y0) * (X1 - X0))))
    if old:
        print("\n=== 对 %s 的增量 ===" % vs)
        print("name\tdhue\tspec\tedge\thf\tturn")
        for n in names:
            if n not in old:
                continue
            a, b = old[n], cur[n]
            dh = (b["hue"] - a["hue"] + 540) % 360 - 180
            print("%s\t%+.0f\t%+.4f\t%+.4f\t%+.4f\t%+d" % (
                n, dh, b["spec"] - a["spec"], b["edge"] - a["edge"], b["hf"] - a["hf"], b["turn"] - a["turn"]))

    # 归一化（在九张图上取 min-max；hue 用圆周距离另算）
    arr = np.array([[cur[n][k] for k in KEYS] for n in names], dtype=np.float64)
    rng = arr.max(0) - arr.min(0)
    rng[rng < 1e-12] = 1.0
    Z = (arr - arr.min(0)) / rng

    def dist(i, j):
        d = np.linalg.norm(Z[i] - Z[j])
        dh = abs((cur[names[i]]["hue"] - cur[names[j]]["hue"] + 180) % 360 - 180) / 180.0
        return float(math.sqrt(d * d + dh * dh * 0.25))

    print("\n=== 特征欧氏距离（归一化后 + 0.5×色相圆周距离） ===")
    print("\t".join([""] + names))
    for i, n in enumerate(names):
        print("\t".join([n] + ["%.2f" % dist(i, j) for j in range(len(names))]))

    idx = {n: i for i, n in enumerate(names)}
    print("\n=== 分簇（按相态主相） ===")
    intra, inter = [], []
    for g, mem in GROUPS.items():
        mem = [m for m in mem if m in idx]
        if len(mem) < 2:
            continue
        for a in range(len(mem)):
            for b in range(a + 1, len(mem)):
                intra.append(dist(idx[mem[a]], idx[mem[b]]))
    for g1, m1 in GROUPS.items():
        for g2, m2 in GROUPS.items():
            if g1 >= g2:
                continue
            for a in m1:
                for b in m2:
                    if a in idx and b in idx:
                        inter.append(dist(idx[a], idx[b]))
    if intra and inter:
        print("簇内均值 %.3f  簇间均值 %.3f  比值 %.2f（验收：簇内 < 簇间×0.6）" % (
            np.mean(intra), np.mean(inter), np.mean(intra) / max(np.mean(inter), 1e-9)))
        print("簇内距离：", " ".join("%.2f" % v for v in intra))
        print("簇间距离：", " ".join("%.2f" % v for v in inter))

    # 高频占比：浆 ≥ 2× 流
    if "涡" in idx and all(k in idx for k in ("盘", "焰")):
        hp = cur["涡"]["hf"]
        fl = 0.5 * (cur["盘"]["hf"] + cur["焰"]["hf"])
        print("hf：浆(涡) %.4f vs 流(盘/焰均值) %.4f  →  %.2f×（验收 ≥ 2×）" % (hp, fl, hp / max(fl, 1e-9)))
    # 色相峰位：三相两两差 ≥ 30°
    if all(k in idx for k in ("环", "涡", "盘")):
        h = {k: cur[k]["hue"] for k in ("环", "涡", "盘")}
        def cd(a, b):
            return abs((a - b + 180) % 360 - 180)
        print("hue：晶(环) %.0f° 浆(涡) %.0f° 流(盘) %.0f°  →  差 %.0f / %.0f / %.0f（验收 ≥ 30°）" % (
            h["环"], h["涡"], h["盘"], cd(h["环"], h["涡"]), cd(h["涡"], h["盘"]), cd(h["盘"], h["环"])))


if __name__ == "__main__":
    main()
