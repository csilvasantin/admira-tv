#!/usr/bin/env python3
"""Codifica una imagen para la SY11-ab (480×800, BWRY) tal como lo hace la app AI Cast Assistant:
   reescala a 480×800, satura 1.25, tramado Atkinson sobre la paleta negro/blanco/rojo/amarillo,
   espejo horizontal (zip 0011) y giro, y empaquetado a 2 bits/píxel por columnas (00 negro, 01 blanco, 10 amarillo, 11 rojo).
   Uso: eink_encode.py entrada.png salida.bin [--rotate 90|180|270|0] [--mirror|--no-mirror] [--preview previo.png]"""
import sys, argparse
from PIL import Image, ImageEnhance

PALETTE = [(0, 0, 0), (255, 255, 255), (255, 0, 0), (255, 255, 0)]
CODES = {0: 0b00, 1: 0b01, 2: 0b11, 3: 0b10}  # índice de paleta → código de 2 bits (rojo 11, amarillo 10)

def nearest(r, g, b):
    best, bd = 0, None
    for i, (pr, pg, pb) in enumerate(PALETTE):
        d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2
        if bd is None or d < bd: best, bd = i, d
    return best

def atkinson(img):
    """Tramado Atkinson (1/8 del error a 6 vecinos), como com.noke.locksdk.a.a.a(bitmap, true, …)."""
    w, h = img.size
    px = [list(p) for p in img.getdata()]
    out = [0] * (w * h)
    clamp = lambda v: 0 if v < 0 else 255 if v > 255 else v
    for y in range(h):
        row = y * w
        for x in range(w):
            r, g, b = px[row + x]
            i = nearest(r, g, b); out[row + x] = i
            pr, pg, pb = PALETTE[i]
            er, eg, eb = round((r - pr) / 8), round((g - pg) / 8), round((b - pb) / 8)
            for dx, dy in ((1, 0), (2, 0), (-1, 1), (0, 1), (1, 1), (0, 2)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and ny < h:
                    q = px[ny * w + nx]
                    q[0], q[1], q[2] = clamp(q[0] + er), clamp(q[1] + eg), clamp(q[2] + eb)
    return out

def encode(path, out, rotate=180, mirror=False, preview=None, width=480, height=800):
    img = Image.open(path).convert('RGB').resize((width, height), Image.LANCZOS)
    img = ImageEnhance.Color(img).enhance(1.25)
    idx = atkinson(img)
    quant = Image.new('RGB', (width, height)); quant.putdata([PALETTE[i] for i in idx])
    if preview: quant.save(preview)
    if mirror: quant = quant.transpose(Image.FLIP_LEFT_RIGHT)        # roatePicture(true): rotateY(180)
    if rotate == 90: quant = quant.transpose(Image.ROTATE_270)        # rotateBitmap(90): horario
    elif rotate == 180: quant = quant.transpose(Image.ROTATE_180)
    elif rotate == 270: quant = quant.transpose(Image.ROTATE_90)
    w, h = quant.size
    data = list(quant.getdata())
    per_col = (h + 3) // 4
    buf = bytearray(per_col * w)
    for x in range(w):
        for y in range(h):
            r, g, b = data[y * w + x]
            code = CODES[nearest(r, g, b)]
            byte_i = x * per_col + y // 4
            buf[byte_i] |= code << (6 - 2 * (y % 4))   # primer píxel en los bits altos
    with open(out, 'wb') as f: f.write(buf)
    return len(buf), (w, h)

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('entrada'); ap.add_argument('salida')
    ap.add_argument('--rotate', type=int, default=180); ap.add_argument('--mirror', dest='mirror', action='store_true', default=False)
    ap.add_argument('--no-mirror', dest='mirror', action='store_false'); ap.add_argument('--preview')
    a = ap.parse_args(); n, size = encode(a.entrada, a.salida, a.rotate, a.mirror, a.preview)
    print(f'{n} bytes · imagen girada {size[0]}x{size[1]}')
