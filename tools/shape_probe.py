"""沿射线亮度剖面有几个折点 —— PLAN_magic §5 第一条代理量。

「有体积、有结构」在画面上等价于：亮度沿径向**不再是单调下降**。
旧版把任何形状都渲染成"一个球的光"，径向亮度是从中心一路单调掉下来的；
真法线 + 相态之后，壳与壳之间、瓣与瓣之间会出现谷和峰。

严格的做法是沿相机射线取 fieldDensity（要复刻整个场）。这里用渲染结果做
**径向平均**的近似：以亮度质心为中心、按半径分箱取平均亮度 —— 沿射线积分
之后，"有几个壳"就变成"径向曲线有几个转折"。谷必须真的有落差（prominence），
否则浮点噪声也会数出折点。

用法：python tools/shape_probe.py <png> <png> ...
输出：每张图的折点数、各折点的半径与相对高度。
"""
import sys

import numpy as np
from PIL import Image

PANEL_X = 600          # 右侧面板从这里开始，不参与统计
DR_MIN = 3.0           # 折点最小落差（% of max），低于它是噪声
SMOOTH = 3             # 半径方向平滑窗口（bin）


def profile(path, xmax=PANEL_X):
    im = Image.open(path).convert('RGB')
    a = np.asarray(im, dtype=np.float64) / 255.0
    h, w, _ = a.shape
    w = min(w, xmax)
    a = a[:, :w]
    # 亮度：ACES + 2.2 之后的显示值。绿通道权重大，蓝小的发光体也不吃亏
    lum = 0.30 * a[:, :, 0] + 0.55 * a[:, :, 1] + 0.15 * a[:, :, 2]
    # 背景是 0.004..0.016 的渐变，扣掉一个小底再统计
    lum = np.maximum(lum - 0.02, 0.0)

    ys, xs = np.mgrid[0:h, 0:w]
    m = lum.sum()
    if m < 1e-6:
        return None
    cx = (lum * xs).sum() / m
    cy = (lum * ys).sum() / m
    r = np.sqrt((xs - cx) ** 2 + (ys - cy) ** 2)

    nb = 40
    rmax = 340.0
    idx = np.clip((r / rmax * nb).astype(int), 0, nb - 1)
    prof = np.zeros(nb)
    cnt = np.zeros(nb)
    np.add.at(prof, idx.ravel(), lum.ravel())
    np.add.at(cnt, idx.ravel(), 1.0)
    prof /= np.maximum(cnt, 1.0)
    # 平滑
    k = np.ones(SMOOTH) / SMOOTH
    sp = np.convolve(prof, k, mode='same')
    return sp, cx, cy, prof


def extrema(sp):
    """折点 = 径向剖面的一阶导数变号处。

    落差（prominence）用「相邻折点」算，而不是全局：一个峰只要比它两侧
    最近的谷高一点点，就算折点；要求它相对**全局最大值**有落差的话，
    落在远处的壳永远过不了门。
    """
    mx = sp.max()
    if mx <= 0:
        return [], []
    # 一阶导数变号（先粗化再判，避免平台抖动判出成串的伪折点）
    ext = []                     # (index, +1 峰 / −1 谷)
    for i in range(1, len(sp) - 1):
        if sp[i] >= sp[i - 1] and sp[i] > sp[i + 1]:
            ext.append((i, +1))
        elif sp[i] <= sp[i - 1] and sp[i] < sp[i + 1]:
            ext.append((i, -1))
    peaks, dips = [], []
    for k, (i, kind) in enumerate(ext):
        lv = sp[ext[k - 1][0]] if k > 0 else sp[0]
        rv = sp[ext[k + 1][0]] if k + 1 < len(ext) else sp[-1]
        if kind > 0:
            prom = (sp[i] - max(lv, rv)) / mx
            if prom > DR_MIN / 100:
                peaks.append((i, prom))
        else:
            prom = (min(lv, rv) - sp[i]) / mx
            if prom > DR_MIN / 100:
                dips.append((i, prom))
    return peaks, dips


def contrast(path, xmax=PANEL_X):
    """局部对比度 = |拉普拉斯| 的均值 ÷ 亮度均值。

    「有体积、有结构」在画面上最直白的代理量就是它：光滑的球只有一个
    大尺度的明暗梯度（低频），结构（谷、丝、硬边）全在拉普拉斯里。
    归一化到亮度均值，是为了不让"整体变亮"冒充"变有结构"。
    """
    im = Image.open(path).convert('RGB')
    a = np.asarray(im, dtype=np.float64) / 255.0
    h, w, _ = a.shape
    a = a[:, :min(w, xmax)]
    lum = 0.30 * a[:, :, 0] + 0.55 * a[:, :, 1] + 0.15 * a[:, :, 2]
    lum = np.maximum(lum - 0.02, 0.0)
    lap = (np.roll(lum, 1, 0) + np.roll(lum, -1, 0)
           + np.roll(lum, 1, 1) + np.roll(lum, -1, 1) - 4.0 * lum)
    m = lum.mean()
    return float(np.abs(lap).mean() / max(m, 1e-9)), m


def main(paths):
    print('%-24s %-8s %-8s %-6s %-6s %s'
          % ('图', '亮度均值', '局部对比', '峰', '谷', '折点（bin·落差%）'))
    for p in paths:
        res = profile(p)
        if res is None:
            print('%-24s  空' % p.split('/')[-1])
            continue
        sp, cx, cy, raw = res
        pk, dp = extrema(sp)
        c, m = contrast(p)
        marks = ['峰%d %.0f%%' % (i, 100 * v) for i, v in pk]
        marks += ['谷%d %.0f%%' % (i, 100 * v) for i, v in dp]
        print('%-24s %-8.4f %-8.4f %-6d %-6d %s'
              % (p.split('/')[-1], m, c, len(pk), len(dp), ' '.join(marks)))


if __name__ == '__main__':
    main(sys.argv[1:])
