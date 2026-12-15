"""P21 画廊图：把同一机位拍的花按「阶段」与「种类」拼成两行五列。

用法：python tools/fig_flower.py <输出.png>
输入（工作目录里的 shot.sh 特写，机位 yaw=.72 pitch=.42 dist=1.9 ty=-.74、age=20）：
  行 1 阶段（三瓣，wage = 1.0 / 2.8 / 4.2 / 10 / 21）：_p21_st_*.png
  行 2 种类（wage = 10）：法阵 8 瓣 / 椭圆 4 瓣 / 羽流 4 瓣 / 环 无折·草 / 盘 无折·草
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

CROP = (250, 100, 600, 440)     # 左 600px 画布里的花区（避开左上标题与左下 HUD）
TW, TH = 280, 272               # 每格尺寸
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
    ('三瓣 · 从种子到谢（世界的钟：种子 2 s → 开花 → 花 15 s → 谢）', [
        ('_p21_st_1.png', '1.0 s · 种子', '还在土里（不画）'),
        ('_p21_st_2p8.png', '2.8 s · 芽', 'Growing 0.6 · 苞'),
        ('_p21_st_4p2.png', '4.2 s · 初开', '越过 0.90 → Bloom'),
        ('_p21_st_10.png', '10 s · 盛开', '花 15 s 的钟在走'),
        ('_p21_st_21.png', '21 s · 谢', 'wilt(season) · 枯株不删'),
    ]),
    ('九种形状，只有四种有「折」　H = Size × Grown × 膨压；瓣数 = 角向谱 m=3..8 去底噪后的主导阶', [
        ('_t_port_fz.png', '法阵 · 8 瓣', 'A8 = 0.26 · 青白'),
        ('_p21_k_ell.png', '椭圆 · 4 瓣', 'A4 = 0.07 · 青白'),
        ('_p21_k_plume.png', '羽流 · 4 瓣', 'A4 = 0.18 · 品红/琥珀'),
        ('_p21_k_huan.png', '环 · 无折 → 草', 'A≤3 = 0.000 · 只长叶'),
        ('_p21_k_pan.png', '盘 · 无折 → 草', 'A≤3 = 0.005 · 只长叶'),
    ]),
]


def main(out):
    f13, f15, f12 = font(13), font(15), font(12)
    W = 5 * (TW + PAD) + PAD
    H = PAD + len(ROWS) * (HEAD - PAD + TH + CAPT + PAD)
    sheet = Image.new('RGB', (W, H), (10, 12, 16))
    d = ImageDraw.Draw(sheet)
    y = PAD
    for title, items in ROWS:
        d.text((PAD + 2, y), title, font=f15, fill=(226, 230, 238))
        y += HEAD - PAD
        for i, (name, big, small) in enumerate(items):
            x = PAD + i * (TW + PAD)
            if os.path.exists(name):
                im = Image.open(name).convert('RGB').crop(CROP).resize((TW, TH), Image.LANCZOS)
                sheet.paste(im, (x, y))
            else:
                d.rectangle([x, y, x + TW, y + TH], fill=(22, 24, 30))
                d.text((x + 8, y + 8), '缺失 ' + name, font=f13, fill=(200, 90, 80))
            d.text((x + 4, y + TH + 4), big, font=f15, fill=(236, 238, 244))
            d.text((x + 4, y + TH + 21), small, font=f12, fill=(140, 152, 176))
        y += TH + CAPT + PAD
    sheet.save(out)
    print('%s  %d×%d' % (out, W, H))


if __name__ == '__main__':
    main(sys.argv[1])
