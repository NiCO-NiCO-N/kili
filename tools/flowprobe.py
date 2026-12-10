"""流场探针：流场是二阶量，验收不看「速度场像不像火焰」，看「场被怎么动了」。

四个原语各自应该产生一个**可测、且方向正确**的变化：
  射流 jet   → 质心上移、竖直方向拉长
  环流 swirl → 角向图案旋转（用三瓣量主方向）
  源   src   → 半径变大
  剪切 shear → 质心侧移（x）

如果某个原语的效果是反的（射流把场往下拽），说明采样点的正负号错了 ——
这个错误在数值上完全看不出来（拟合误差一样），只有探针能抓到。
"""
import math
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pngdiff import load_png

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EDGE = r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
W, H = 900, 580
CX, CY = 300.0, 290.0        # 画布中心（画布约 600×580，右侧是面板）
XMAX = 600


def shot(out, extra):
    import time
    ud = os.path.join(os.environ.get('TEMP', '.'), 'edge-fl-%d' % int(time.time() * 1000))
    url = ('file:///' + os.path.join(ROOT, 'index.html').replace('\\', '/') +
           '?still=1&steps=44&scale=0.75&' + '&'.join(extra))
    subprocess.run([EDGE, '--headless=new', '--disable-gpu', '--enable-unsafe-swiftshader',
                    '--use-angle=swiftshader', '--user-data-dir=' + ud,
                    '--screenshot=' + os.path.join(ROOT, out),
                    '--window-size=%d,%d' % (W, H), '--virtual-time-budget=1400', url],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def load_lum(path):
    w, h, ch, px = load_png(path)
    lum = []
    for y in range(h):
        row = y * w * ch
        for x in range(XMAX):
            i = row + x * ch
            lum.append(0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2])
    return XMAX, lum


def stats(path, bgx=(40, 150), bgy=(190, 390)):
    w, lum = load_lum(path)
    # 背景基线：取画布左侧空白列
    bg = 0.0
    n = 0
    for y in range(bgy[0], bgy[1]):
        for x in range(bgx[0], bgx[1]):
            bg += lum[y * w + x]
            n += 1
    bg /= max(1, n)
    # 光晕把二阶矩撑到 225 像素 —— 那是 bloom 的半径，不是场的半径。
    # 只用「核心」：超过峰值 30% 的像素。阈值是相对量，不写死。
    peak = 0.0
    for y in range(H):
        for x in range(XMAX):
            v = lum[y * w + x] - bg
            if v > peak:
                peak = v
    cut = peak * 0.30
    m = sxx = syy = sxy = mx = my = 0.0
    for y in range(H):
        for x in range(XMAX):
            v = lum[y * w + x] - bg
            if v <= cut:
                continue
            m += v
            mx += v * x
            my += v * y
    if m <= 0:
        return None
    mx /= m
    my /= m
    for y in range(H):
        for x in range(XMAX):
            v = lum[y * w + x] - bg
            if v <= cut:
                continue
            dx, dy = x - mx, y - my
            sxx += v * dx * dx
            syy += v * dy * dy
            sxy += v * dx * dy
    return {
        'cx': mx, 'cy': my,
        'rms': math.sqrt((sxx + syy) / m),
        'ry': math.sqrt(syy / m), 'rx': math.sqrt(sxx / m),
        'sxy': sxy / m,      # 倾斜：剪切会让它非零
        'mass': m / 1e6,
    }


def angle_of(path, bgx=(40, 150), bgy=(190, 390)):
    """三瓣的主方向：对亮度做 3θ 傅里叶分量，取相位。"""
    w, lum = load_lum(path)
    bg = 0.0
    n = 0
    for y in range(bgy[0], bgy[1]):
        for x in range(bgx[0], bgx[1]):
            bg += lum[y * w + x]
            n += 1
    bg /= max(1, n)
    c = s = 0.0
    for y in range(H):
        for x in range(XMAX):
            v = lum[y * w + x] - bg
            if v <= 1.0:
                continue
            th = math.atan2(-(y - CY), x - CX)     # 屏幕 y 向下 → 翻转
            c += v * math.cos(2 * th)              # 涡是**双臂**：m=2，不是 3
            s += v * math.sin(2 * th)
    return math.degrees(math.atan2(s, c)) / 2.0


def main():
    # 用**盘**测：射流/源/剪切都是中心原语，环的半径 0.9 在射流宽度 0.45 之外，
    # 测它等于测「没效果」—— 上一版就是这么得出 Δcy=-0.5 的。
    cases = [
        ('基线', ['p=盘']),
        ('基线环', ['p=环']),
        ('src环', ['p=环', 'fl=0,0,1,0', 'flw=0.14']),
        ('jet', ['p=盘', 'fl=1,0,0,0', 'flw=0.14']),
        ('shear', ['p=盘', 'fl=0,0,0,1', 'flw=0.14']),
        ('swirl', ['p=盘', 'fl=0,1,0,0', 'flw=0.14']),
    ]
    print('%-7s %8s %8s %8s %8s %8s %9s' % ('', 'cx', 'cy', 'rms', 'rx', 'ry', 'sxy'))
    base = None
    for name, args in cases:
        f = '_shots/_fl_%s.png' % name
        shot(f, args)
        st = stats(os.path.join(ROOT, f))
        if st is None:
            print('%-7s  空' % name)
            continue
        if base is None:
            base = st
        print('%-7s %8.1f %8.1f %8.2f %8.2f %8.2f %9.1f   Δcx=%+5.1f Δcy=%+5.1f Δrms=%+6.2f'
              % (name, st['cx'], st['cy'], st['rms'], st['rx'], st['ry'], st['sxy'],
                 st['cx'] - base['cx'], st['cy'] - base['cy'], st['rms'] - base['rms']))

    print('\n涡的双臂主方向（swirl 应当旋转）：')
    for name, args in (('基线', ['p=涡']), ('swirl', ['p=涡', 'fl=0,1,0,0', 'flw=0.14'])):
        f = '_shots/_fl3_%s.png' % name
        shot(f, args)
        print('  %-5s %+7.2f°' % (name, angle_of(os.path.join(ROOT, f))))


if __name__ == '__main__':
    main()
