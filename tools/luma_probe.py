#!/usr/bin/env python3
"""整幅画面的平均亮度（遮掉 HUD/面板），用于曝光归一的验收。

用法：python tools/luma_probe.py <目录> [--lin]
输出：name  meanLuma  meanLin   （meanLin = 反解 ACES+gamma 后的线性平均，--lin 时加列）
"""
import glob
import os
import sys

import numpy as np
from PIL import Image

Y0, Y1, X0, X1 = 98, 512, 4, 596


def lum_of(path):
    a = np.asarray(Image.open(path).convert("RGB"), dtype=np.float64) / 255.0
    a = a[Y0:Y1, X0:X1]
    return a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722


def inv_aces(y):
    """反解 aces(x)=y（单调），用于把显示亮度还原成线性场景亮度。"""
    lo = np.zeros_like(y)
    hi = np.full_like(y, 40.0)
    for _ in range(40):
        mid = 0.5 * (lo + hi)
        f = np.clip((mid * (2.51 * mid + 0.03)) / (mid * (2.43 * mid + 0.59) + 0.14), 0, 1)
        lo = np.where(f < y, mid, lo)
        hi = np.where(f < y, hi, mid)
    return 0.5 * (lo + hi)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    want_lin = "--lin" in sys.argv
    for d in args:
        print("== %s ==" % d)
        print("name\tmeanLuma\tmeanLin" if want_lin else "name\tmeanLuma")
        vals = []
        for p in sorted(glob.glob(os.path.join(d, "*.png"))):
            l = lum_of(p)
            m = float(l.mean())
            vals.append(m)
            if want_lin:
                lin = inv_aces(np.power(l, 2.2))
                print("%s\t%.5f\t%.5f" % (os.path.splitext(os.path.basename(p))[0], m, float(lin.mean())))
            else:
                print("%s\t%.5f" % (os.path.splitext(os.path.basename(p))[0], m))
        if vals:
            print("极差 max/min = %.2f" % (max(vals) / max(min(vals), 1e-9)))


if __name__ == "__main__":
    main()
