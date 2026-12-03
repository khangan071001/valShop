"""Ghép ảnh chụp màn hình thành ảnh nộp App Store / Google Play.

Dùng: python scripts/make_store_shots.py <thư mục ảnh gốc> <thư mục xuất>
Ảnh gốc (1080x2400, chụp từ máy ảo, không có Riot ID): 1_shop, 2_skin, 3_collections, 4_value, 5_recap (.png)
Xuất: <xuất>/ios (1290x2796, iPhone 6.7") và <xuất>/play (1080x2160, Google Play tối đa 2:1).
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

SRC, OUT = sys.argv[1], sys.argv[2]

BG = (15, 25, 35)
BG_LIGHT = (34, 50, 66)
RED = (255, 70, 85)
WHITE = (236, 232, 225)

SHOTS = [
    ('1_shop', 'Shop hôm nay', 'và số tiền cần nạp'),
    ('2_skin', 'Xem chi tiết', 'từng skin & biến thể'),
    ('3_collections', 'Sưu tầm', 'theo từng bộ skin'),
    ('4_value', 'Kho skin của bạn', 'đáng bao nhiêu?'),
    ('5_recap', 'Tổng kết tháng', 'chia sẻ cùng bạn bè'),
]

SIZES = {'ios': (1290, 2796), 'play': (1080, 2160)}


def font(size, bold=True):
    names = ['C:/Windows/Fonts/segoeuib.ttf'] if bold else ['C:/Windows/Fonts/segoeui.ttf']
    for n in names + ['C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/arial.ttf']:
        try:
            return ImageFont.truetype(n, size)
        except OSError:
            continue
    return ImageFont.load_default()


def background(w, h):
    bg = Image.new('RGB', (w, h), BG)
    glow = Image.new('L', (w, h), 0)
    r = w * 0.75
    ImageDraw.Draw(glow).ellipse((w / 2 - r, h * 0.18 - r, w / 2 + r, h * 0.18 + r), fill=255)
    glow = glow.filter(ImageFilter.GaussianBlur(w * 0.25))
    return Image.composite(Image.new('RGB', (w, h), BG_LIGHT), bg, glow)


def compose(raw, title, subtitle, w, h):
    canvas = background(w, h).convert('RGBA')
    d = ImageDraw.Draw(canvas)
    u = w / 1290  # tỉ lệ theo bản iOS
    top = int(110 * u)
    d.text((w / 2, top), title, font=font(int(104 * u)), fill=RED, anchor='ma')
    d.text((w / 2, top + int(130 * u)), subtitle, font=font(int(80 * u), bold=False), fill=WHITE, anchor='ma')

    # Ảnh màn hình: bo góc, viền mảnh, đổ bóng; phần dưới có thể tràn khỏi khung (cắt bớt).
    phone_top = top + int(300 * u)
    pw = int(w * 0.80)
    ph = int(raw.height * pw / raw.width)
    shot = raw.convert('RGB').resize((pw, ph), Image.LANCZOS)
    radius = int(70 * u)
    mask = Image.new('L', (pw, ph), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, pw - 1, ph - 1), radius=radius, fill=255)
    x = (w - pw) // 2

    shadow = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((x, phone_top + int(20 * u), x + pw, phone_top + ph + int(20 * u)), radius=radius, fill=(0, 0, 0, 150))
    canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(int(30 * u))))
    canvas.paste(shot, (x, phone_top), mask)
    ImageDraw.Draw(canvas).rounded_rectangle(
        (x - 2, phone_top - 2, x + pw + 1, phone_top + ph + 1), radius=radius + 2, outline=(70, 86, 100), width=max(2, int(4 * u))
    )
    return canvas.convert('RGB')


for kind, (w, h) in SIZES.items():
    out_dir = os.path.join(OUT, kind)
    os.makedirs(out_dir, exist_ok=True)
    for name, title, subtitle in SHOTS:
        raw = Image.open(os.path.join(SRC, f'{name}.png'))
        compose(raw, title, subtitle, w, h).save(os.path.join(out_dir, f'{name}.png'), optimize=True)
print('ok')
