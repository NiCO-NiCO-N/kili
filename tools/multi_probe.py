#!/usr/bin/env python3
"""P14 判据验证：同样的 2-means + 同样的「中缝空带」判据，跑一遍九个预设。

**为什么不能只看两簇中心距**：k-means 对任何一团点都会劈成两半，
劈出来的两簇中心距天然就接近该团的尺度 ⇒ `sep/(rA+rB)` 对环、盘、涡
全都 > 1.5，"分成两簇"这个事实本身不携带信息（k-means 的老毛病）。
第一版判据就是这么写错的：九个预设全部"触发"。

真正区分「两个团」与「一个团被劈开」的是**投影上的空带**：
把点投影到两簇中心的连线上，一个团在任何方向上的投影都是连续的；
两个团之间有一段**真的没有点**。这个判据在物理上也正确 ——
场在那一带本来就是 0，所以 Voronoi 分片切在那里是看不出来的。

墨迹来自 tools/_ink.json（由 ink_extract.js 从 index.html 抠出来跑）。
"""
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
INK = os.path.join(HERE, '_ink.json')

NB = 28            # 投影分箱数（与 index.html 一致）
GAP_MIN = 0.10     # 中间空带至少占整条投影的这么多
EMPTY_Q = 0.06     # 低于 peak 的这个比例算「空」
MIN_SHARE = 0.20   # 小的一簇至少占这么多点


def cluster(points):
    n = len(points)
    cx = sum(p[0] for p in points) / n
    cy = sum(p[1] for p in points) / n
    rel = [(p[0] - cx, p[1] - cy) for p in points]
    ax, ay = max(rel, key=lambda p: p[0] * p[0] + p[1] * p[1])
    bx, by = max(rel, key=lambda p: (p[0] - ax) ** 2 + (p[1] - ay) ** 2)
    g1, g2 = rel, []
    for _ in range(12):
        g1, g2 = [], []
        for p in rel:
            if (p[0] - ax) ** 2 + (p[1] - ay) ** 2 <= (p[0] - bx) ** 2 + (p[1] - by) ** 2:
                g1.append(p)
            else:
                g2.append(p)
        if not g1 or not g2:
            break
        ax = sum(p[0] for p in g1) / len(g1); ay = sum(p[1] for p in g1) / len(g1)
        bx = sum(p[0] for p in g2) / len(g2); by = sum(p[1] for p in g2) / len(g2)
    ra = sum(math.hypot(p[0] - ax, p[1] - ay) for p in g1) / max(len(g1), 1)
    rb = sum(math.hypot(p[0] - bx, p[1] - by) for p in g2) / max(len(g2), 1)
    sep = math.hypot(bx - ax, by - ay)
    share = min(len(g1), len(g2)) / n

    # ---- 中缝空带 ----
    ux = (bx - ax) / max(sep, 1e-9)
    uy = (by - ay) / max(sep, 1e-9)
    mx, my = (ax + bx) / 2, (ay + by) / 2
    tv = [(p[0] - mx) * ux + (p[1] - my) * uy for p in rel]
    lo, hi = min(tv), max(tv)
    span = max(hi - lo, 1e-9)
    hist = [0] * NB
    for t in tv:
        hist[min(NB - 1, max(0, int((t - lo) / span * NB)))] += 1
    peak = max(hist)
    thr = max(1, EMPTY_Q * peak)
    b0 = min(NB - 1, max(0, int((0 - lo) / span * NB)))
    L = R = b0
    while L > 0 and hist[L - 1] <= thr:
        L -= 1
    while R < NB - 1 and hist[R + 1] <= thr:
        R += 1
    has_l = L > 0 and hist[L - 1] > thr
    has_r = R < NB - 1 and hist[R + 1] > thr
    gap = (R - L + 1) / NB if (has_l and has_r) else 0.0
    return dict(sep=sep, ra=ra, rb=rb, share=share, gap=gap,
                n1=len(g1), n2=len(g2), empty=hist[b0] <= thr)


def main():
    ink = json.load(open(INK, encoding='utf-8'))
    print('%-6s %7s %6s %6s %6s %7s  %s' %
          ('预设', 'sep', 'rA', 'rB', '中缝', '小簇占比', '判定'))
    rows = []
    for name, strokes in ink.items():
        pts = [tuple(p) for st in strokes for p in st]
        c = cluster(pts)
        hit = (c['empty'] and c['gap'] >= GAP_MIN and c['share'] >= MIN_SHARE
               and c['ra'] > 0.02 and c['rb'] > 0.02)
        rows.append((name, c, hit))
        print('%-6s %7.3f %6.3f %6.3f %6.3f %7.2f  %s' %
              (name, c['sep'], c['ra'], c['rb'], c['gap'], c['share'],
               '多体 ✓' if hit else '单核'))
    hits = [r[0] for r in rows if r[2]]
    print('\n判据：中缝宽 ≥ %.2f 且中点真的是空的，小簇 ≥ %.0f%%，两簇半径 > 0.02'
          % (GAP_MIN, 100 * MIN_SHARE))
    print('触发：%s ／ %d 个预设单核' % ('、'.join(hits) or '（无）', len(rows) - len(hits)))
    miss = [(r[0], r[1]['gap']) for r in rows if not r[2]]
    if miss:
        nm, g = max(miss, key=lambda x: x[1])
        print('最接近门槛的单核预设：%s  中缝 %.3f（门槛 %.2f）' % (nm, g, GAP_MIN))


if __name__ == '__main__':
    main()
