"""P21.2 / v9.1 / v9.2 画廊图：生成是后期魔法 —— 只有完整法阵、显式提交「生成」才长花。
门槛（v9.2 起）= 2 闭 + 2 开 + 1 嵌套 + 1 折：回路 ≥ 2 圈 · 开放笔 ≥ 2 · 嵌套 ≥ 2 层 · 有折 ≥ 3 瓣。

用法：python tools/fig_flower.py <输出.png>
输入（工作目录里的 shot.sh 特写，机位 yaw=.72 pitch=.42 dist=1.9 ty=-.74、age=20）：
  行 1 阶段（法阵 + cast=flower，wage = 1.0 / 2.8 / 4.6 / 10 / 21）：_p212_st_*.png
  行 2 拒收（普通法术 + cast=flower，无花；默认机位全帧）：_p212_r_*.png
  行 3 面板「世界 · 生成花」组（_ui.html 滚到 #genGroup，900×720）：_u22_*.png
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont, ImageOps

# 每行的源裁剪（左, 上, 右, 下，**900×580 / 900×720 原图像素**）；按格子宽高比居中裁剪再缩放
SCENE_CROP = (273, 124, 627, 546)     # 特写：花/芽 + 地面环（避开左上标题与左下 HUD、右侧面板）
WIDE_CROP = (196, 30, 612, 560)       # 默认机位：中间那片场（避开右侧面板）
UI_CROP = (616, 14, 900, 240)         # 面板上部（注入滚动后 #genGroup 在顶端；下沿含按钮、切在「预设」之前）
CELLS = [(250, 296), (250, 296), (300, 230)]   # 每行格子尺寸（UI 组是横向的）
PAD, HEAD, CAPT = 8, 46, 34


def font(sz):
    for p in ('C:/Windows/Fonts/msyh.ttc', 'C:/Windows/Fonts/simhei.ttf'):
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, sz)
            except Exception:
                pass
    return ImageFont.load_default()


ROWS = [
    ('法阵 · 从种子到谢（只有完整法阵能生成；世界的钟：种子 2 s → 芽 → 4.37 s 开花 → 花 15 s → 19.37 s 谢）', SCENE_CROP, [
        ('_p212_st_1.png', '1.0 s · 种子', '还在土里（不画）· 生长 0.00'),
        ('_p212_st_2p8.png', '2.8 s · 芽', '生长 0.39 · 苞'),
        ('_p212_st_4p6.png', '4.6 s · 初开', '越过 0.90（4.37 s）→ Bloom'),
        ('_p212_st_10.png', '10 s · 盛开', '花 15 s 的钟在走'),
        ('_p212_st_21.png', '21 s · 谢', 'wilt(season) · 枯株不删'),
    ]),
    ('普通法术 + 显式「生成」请求 → 世界拒收（点火只是显现；门槛：回路 ≥ 2 圈 · 开放笔 ≥ 2 · 嵌套 ≥ 2 层 · 有折 ≥ 3 瓣 = 2 闭 + 2 开 + 1 嵌套 + 1 折）', WIDE_CROP, [
        ('_p212_r_sb.png', '三瓣 · 拒收', '缺 回路 1/2 圈 · 开放笔 0/2'),
        ('_p212_r_ell.png', '椭圆 · 拒收', '缺 回路 1/2 圈 · 开放笔 0/2'),
        ('_p212_r_pl.png', '羽流 · 拒收', '缺 回路 0/2 圈'),
        ('_p212_r_huan.png', '环 · 拒收', '缺 回路 1/2 圈 · 开放笔 0/2 · 折 0/3 瓣'),
        ('_p212_r_tw.png', '双子 · 拒收', '缺 开放笔 0/2 · 折 0/3 瓣'),
    ]),
    ('面板「世界 · 生成花」组（WORLD.md §4.4）：生成不是点火的附带效果 —— 完整法阵 + 显式提交', UI_CROP, [
        ('_u22_ready.png', '法阵（未提交）', '法阵完整 · 可提交「生成」'),
        ('_u22_done.png', '提交生成 · wage 10 s', '已生成 · 8 瓣 · 开花'),
        ('_u22_ref.png', '三瓣 + 提交', '世界拒收：缺 回路 1/2 圈 · 开放笔 0/2'),
    ]),
]


def main(out):
    f13, f15, f12 = font(13), font(15), font(12)
    W = 5 * (250 + PAD) + PAD
    H = PAD + sum(HEAD - PAD + ch + CAPT + PAD for cw, ch in CELLS)
    sheet = Image.new('RGB', (W, H), (10, 12, 16))
    d = ImageDraw.Draw(sheet)
    y = PAD
    for (title, crop, items), (cw, ch) in zip(ROWS, CELLS):
        d.text((PAD + 2, y), title, font=f15, fill=(226, 230, 238))
        y += HEAD - PAD
        x0 = PAD + ((5 - len(items)) * (cw + PAD)) // 2
        for i, (name, big, small) in enumerate(items):
            x = x0 + i * (cw + PAD)
            if os.path.exists(name):
                im = Image.open(name).convert('RGB').crop(crop)
                im = ImageOps.fit(im, (cw, ch), Image.LANCZOS)
                sheet.paste(im, (x, y))
            else:
                d.rectangle([x, y, x + cw, y + ch], fill=(22, 24, 30))
                d.text((x + 8, y + 8), '缺失 ' + name, font=f13, fill=(200, 90, 80))
            d.text((x + 4, y + ch + 4), big, font=f15, fill=(236, 238, 244))
            d.text((x + 4, y + ch + 21), small, font=f12, fill=(140, 152, 176))
        y += ch + CAPT + PAD
    sheet.save(out)
    print('%s  %d×%d' % (out, W, H))


if __name__ == '__main__':
    main(sys.argv[1])
