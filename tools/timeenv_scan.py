"""扫一遍时间轴：同一墨迹，在若干 age 上量中心区平均亮度。

目的不是「好看」，是验证 shader 里的 env(s) 真的按基算出来的曲线走 ——
如果只有离线表对、渲染没动，那 P3 就是假的。
"""
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pngdiff import load_png

TE = '3.814,-13.823,9.774,-7.343,6.004,-4.509,2.971,-2.312,1.436,-0.847,0.477,-0.238'
TE_END = 2.35          # 涡预设：life 1.6 + fadeT 0.75
AGES = [TE_END * s for s in (0.10, 0.25, 0.40, 0.55, 0.70, 0.85)]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def brightness(path, x0=200, x1=400, y0=190, y1=390):
    w, h, ch, px = load_png(path)
    tot = 0.0
    n = 0
    for y in range(y0, y1):
        row = y * w * ch
        for x in range(x0, x1):
            i = row + x * ch
            tot += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]
            n += 1
    return tot / n


EDGE = r'C://Program Files (x86)\Microsoft\Edge\Application\msedge.exe'


def shot(out, extra):
    """直接调 Edge（Windows 上不能 exec bash 脚本）。参数与 shot.sh 一致。"""
    import time
    ud = os.path.join(os.environ.get('TEMP', '.'), 'edge-te-%d' % int(time.time() * 1000))
    url = ('file:///' + os.path.join(ROOT, 'index.html').replace('\\', '/') +
           '?still=1&steps=44&scale=0.75&' + '&'.join(extra))
    subprocess.run([EDGE, '--headless=new', '--disable-gpu', '--enable-unsafe-swiftshader',
                    '--use-angle=swiftshader', '--user-data-dir=' + ud,
                    '--screenshot=' + os.path.join(ROOT, out),
                    '--window-size=900,580', '--virtual-time-budget=1400', url],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


rows = []
for a in AGES:
    f0 = '_shots/_sc0_%.2f.png' % a
    f1 = '_shots/_sc1_%.2f.png' % a
    shot(f0, ['p=涡', 'age=%.2f' % a])
    shot(f1, ['p=涡', 'age=%.2f' % a, 'te=' + TE, 'tew=1', 'ted=%.2f' % TE_END])
    b0, b1 = brightness(os.path.join(ROOT, f0)), brightness(os.path.join(ROOT, f1))
    # 减掉画布空白区的基线：否则「场已经消失」的帧会被当成 0.74 的包络
    bg = brightness(os.path.join(ROOT, f0), 40, 150, 190, 390)
    b0, b1 = max(0.0, b0 - bg), max(0.0, b1 - bg)
    rows.append((a, b0, b1))
    print('age %.2f  legacy %7.2f   +时间基 %7.2f   ×%.2f' % (a, b0, b1, b1 / max(1e-6, b0)))

m0 = max(r[1] for r in rows) or 1.0
m1 = max(r[2] for r in rows) or 1.0
print('\n归一化（各自峰值 = 1）：')
for a, b0, b1 in rows:
    print('  s=%.2f   legacy %.3f   +时间基 %.3f' % (a / TE_END, b0 / m0, b1 / m1))
