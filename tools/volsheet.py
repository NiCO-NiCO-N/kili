"""体渲染对比图：为什么「像几个 2D 切面拼接」，以及什么样的场才不是。

上面那张切片图本身没法证明任何 3D 的事 —— 切片天生是 2D 的。
这里同一份体数据走射线积分，再绕竖直轴转四个方位：
  自然羽流（单喷口）→ 四张一模一样（轴对称误差 3.7%，m1/m2/m3 全 0）
  双喷口          → 四张不同（两个柱在不同方位上投影宽度不同）

一模一样的四张不是渲染偷懒，是场真的绕 y 轴不变：驱动只有竖直重力和正圆喷口，
两个都绕 y 轴不变。加分辨率没用（81³ 与 41³ 一样），加旋流也没用
（刚体旋转本身也绕 y 轴不变）。
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import fluid3d_vol as V  # noqa: E402
from fluid3d_eval import Field, modal, axisym_err  # noqa: E402

import random  # noqa: E402

random.seed(7)
PTS = [(random.uniform(-.6, .6), random.uniform(-.7, .7), random.uniform(-.6, .6))
       for _ in range(1200)]


def stat(name):
    f = Field(os.path.join(ROOT, '_shots', name + '.bin'))
    em, tot = modal(f, 'd')
    return f, (100.0 * axisym_err(f, PTS),
               100.0 * em[0] / tot, 100.0 * em[1] / tot, 100.0 * em[2] / tot)


def main():
    from PIL import Image, ImageDraw, ImageFont
    try:
        fnt = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 16)
        fnt_b = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 19)
    except Exception:
        fnt = fnt_b = ImageFont.load_default()

    S = 260
    AZ = [0, 90, 180, 270]
    rows = [
        ('fluid3d_base250', '单喷口 · 自然羽流'),
        ('fluid3d_dual250', '双喷口 0.46 · 两股互相卷吸'),
    ]
    HEAD = 30
    out = Image.new('RGB', (S * 4, (S + HEAD) * len(rows) + 8), (6, 8, 14))
    d = ImageDraw.Draw(out)

    for ri, (nm, title) in enumerate(rows):
        p = os.path.join(ROOT, '_shots', nm + '.bin')
        if not os.path.exists(p):
            print('missing', p)
            continue
        f, (ax, m0, m1, m2) = stat(nm)
        arr = V.smooth3(f.t, f.N, 1.4)
        y0 = ri * (S + HEAD) + 4
        d.rectangle([0, y0, S * 4, y0 + HEAD - 1], fill=(10, 14, 24))
        d.text((8, y0 + 5),
               '%s     轴对称误差 %.1f%%   m0=%.1f%% m1=%.1f%% m2=%.1f%%'
               % (title, ax, m0, m1, m2), font=fnt_b, fill=(170, 205, 240))
        for ci, az in enumerate(AZ):
            px, sz = V.render(f, arr, az, 20, S, 110, 3.1,
                              kem=6.0, kab=1.4, gam=0.55, em=1.8,
                              target=(0.0, -0.34, 0.0))
            im = V.to_img(px, sz)
            out.paste(im, (ci * S, y0 + HEAD))
            d.rectangle([ci * S, y0 + HEAD, ci * S + 74, y0 + HEAD + 19],
                        fill=(6, 8, 14))
            d.text((ci * S + 5, y0 + HEAD + 2), '方位 %d°' % az, font=fnt,
                   fill=(120, 165, 205))
        print('row', nm, 'done', flush=True)

    p = os.path.join(ROOT, 'vol_3d_proof.png')
    out.save(p)
    print('->', p)


if __name__ == '__main__':
    main()
