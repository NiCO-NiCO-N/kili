"""两张 PNG 的逐像素对比（只用标准库）。

用途：回归金标。改完映射链，先确认"本该不变"的形态（环 / 盘）逐位不变，
再看"本该变"的形态差了多少 —— 这比肉眼看截图可靠。

支持 8-bit RGB / RGBA / 灰度、非隔行 —— 无头 Edge 的截图都落在这个范围。
"""
import sys
import zlib
import struct


def load_png(path):
    with open(path, 'rb') as f:
        data = f.read()
    assert data[:8] == b'\x89PNG\r\n\x1a\n', 'not a png'
    pos = 8
    w = h = depth = ctype = None
    idat = bytearray()
    while pos < len(data):
        ln = struct.unpack('>I', data[pos:pos + 4])[0]
        typ = data[pos + 4:pos + 8]
        body = data[pos + 8:pos + 8 + ln]
        if typ == b'IHDR':
            w, h, depth, ctype, _comp, _filt, inter = struct.unpack('>IIBBBBB', body)
            assert depth == 8, f'bit depth {depth} unsupported'
            assert inter == 0, 'interlaced png unsupported'
        elif typ == b'IDAT':
            idat += body
        elif typ == b'IEND':
            break
        pos += 12 + ln
    ch = {0: 1, 2: 3, 4: 2, 6: 4}[ctype]
    raw = zlib.decompress(bytes(idat))
    stride = w * ch
    out = bytearray(h * stride)
    prev = bytearray(stride)
    p = 0
    for y in range(h):
        ft = raw[p]
        p += 1
        line = bytearray(raw[p:p + stride])
        p += stride
        if ft == 1:      # Sub
            for i in range(ch, stride):
                line[i] = (line[i] + line[i - ch]) & 0xFF
        elif ft == 2:    # Up
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 0xFF
        elif ft == 3:    # Average
            for i in range(stride):
                a = line[i - ch] if i >= ch else 0
                line[i] = (line[i] + ((a + prev[i]) >> 1)) & 0xFF
        elif ft == 4:    # Paeth
            for i in range(stride):
                a = line[i - ch] if i >= ch else 0
                b = prev[i]
                c = prev[i - ch] if i >= ch else 0
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pr) & 0xFF
        out[y * stride:(y + 1) * stride] = line
        prev = line
    return w, h, ch, out


def main(a, b, thresh=2, xmax=None):
    wa, ha, ca, da = load_png(a)
    wb, hb, cb, db = load_png(b)
    if (wa, ha, ca) != (wb, hb, cb):
        print(f'SIZE MISMATCH {wa}x{ha}x{ca} vs {wb}x{hb}x{cb}')
        return 2
    # 只比画布区域：右侧是参数面板，改一行读数就会全变，和场无关
    if xmax is None:
        xmax = wa
    n = 0
    diff_px = 0
    maxd = 0
    total = 0
    # 只比 RGB（忽略 alpha）
    for y in range(ha):
        base = y * wa * ca
        for x in range(xmax):
            i = base + x * ca
            d = 0
            for k in range(min(3, ca)):
                d = max(d, abs(da[i + k] - db[i + k]))
            n += 1
            total += d
            if d > maxd:
                maxd = d
            if d > thresh:
                diff_px += 1
    print(f'{wa}x{ha} (x<{xmax})  差异像素 {diff_px}/{n} = {100.0*diff_px/n:.2f}%  '
          f'最大差 {maxd}  平均差 {total/max(1,n):.3f}')
    return 0 if diff_px == 0 else 1


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    xm = None
    for a in sys.argv[1:]:
        if a.startswith('--xmax='):
            xm = int(a.split('=')[1])
    sys.exit(main(args[0], args[1], xmax=xm))
