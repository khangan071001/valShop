"""Tạo icon Valo Shop Tracker: thẻ giá đỏ + tâm ngắm trắng trên nền xanh đen."""
import math
import os
import sys

from PIL import Image, ImageDraw, ImageFilter

OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
os.makedirs(OUT, exist_ok=True)

BG = (15, 25, 35)
BG_LIGHT = (32, 48, 63)
RED = (255, 70, 85)
WHITE = (236, 232, 225)

S = 4096  # vẽ lớn rồi thu nhỏ để khử răng cưa


def rounded(mask, radius):
    """Bo tròn mọi góc của mask (làm mờ rồi cắt ngưỡng)."""
    return mask.filter(ImageFilter.GaussianBlur(radius)).point(lambda v: 255 if v >= 128 else 0)


def rot(x, y, deg):
    """Xoay điểm (x, y) quanh gốc; y hướng xuống, góc dương = theo chiều kim đồng hồ trên màn hình."""
    t = math.radians(deg)
    return x * math.cos(t) - y * math.sin(t), x * math.sin(t) + y * math.cos(t)


# Thẻ giá nằm ngang (đầu nhọn bên trái), đơn vị = 1% cạnh ảnh, tâm (0, 0).
TAG = [(-20, -24), (40, -24), (40, 24), (-20, 24), (-44, 0)]
HOLE = (-26, 0, 4.4)
RETICLE_AT = (12, 0)
ANGLE = 45  # đầu nhọn chỉ lên trên-trái


def reticle_mask(size, cx, cy, u):
    m = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(m)
    r, w = 11 * u, 3.2 * u
    d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=255, width=int(w))
    inner, outer, hw = 5 * u, 16.5 * u, w / 2
    d.rectangle((cx - hw, cy - outer, cx + hw, cy - inner), fill=255)
    d.rectangle((cx - hw, cy + inner, cx + hw, cy + outer), fill=255)
    d.rectangle((cx - outer, cy - hw, cx - inner, cy + hw), fill=255)
    d.rectangle((cx + inner, cy - hw, cx + outer, cy + hw), fill=255)
    dot = 2.3 * u
    d.ellipse((cx - dot, cy - dot, cx + dot, cy + dot), fill=255)
    return m


def motif_masks(size):
    """(thẻ, tâm ngắm, độ rộng khung bao / cạnh). Thẻ xoay 45°, tâm ngắm đứng thẳng, cả cụm căn giữa."""
    u = size / 100
    pts = [rot(x, y, -ANGLE) for x, y in TAG]
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    ox = -(min(xs) + max(xs)) / 2
    oy = -(min(ys) + max(ys)) / 2
    c = size / 2
    to_px = lambda x, y: (c + (x + ox) * u, c + (y + oy) * u)  # noqa: E731
    tag = Image.new('L', (size, size), 0)
    ImageDraw.Draw(tag).polygon([to_px(*p) for p in pts], fill=255)
    tag = rounded(tag, 2.4 * u)
    hx, hy = to_px(*rot(HOLE[0], HOLE[1], -ANGLE))
    hr = HOLE[2] * u
    ImageDraw.Draw(tag).ellipse((hx - hr, hy - hr, hx + hr, hy + hr), fill=0)
    rx, ry = to_px(*rot(RETICLE_AT[0], RETICLE_AT[1], -ANGLE))
    ret = reticle_mask(size, rx, ry, u)
    extent = max(max(xs) - min(xs), max(ys) - min(ys)) / 100
    return tag, ret, extent


def colored(tag, ret, tag_rgb=RED, mark_rgb=WHITE):
    size = tag.size[0]
    layer = Image.new('RGBA', (size, size), tag_rgb + (0,))
    layer.putalpha(tag)
    mark = Image.new('RGBA', (size, size), mark_rgb + (0,))
    mark.putalpha(Image.composite(ret, Image.new('L', (size, size), 0), tag))
    layer.alpha_composite(mark)
    return layer


def background(size, base=BG, light=BG_LIGHT):
    bg = Image.new('RGB', (size, size), base)
    glow = Image.new('L', (size, size), 0)
    r = size * 0.5
    ImageDraw.Draw(glow).ellipse((size / 2 - r, size / 2 - r, size / 2 + r, size / 2 + r), fill=255)
    glow = glow.filter(ImageFilter.GaussianBlur(size * 0.2))
    return Image.composite(Image.new('RGB', (size, size), light), bg, glow)


def place(canvas, layer, extent_now, extent_target, shadow=True):
    """Thu phóng motif để khung bao chiếm `extent_target` cạnh canvas, đặt giữa."""
    size = canvas.size[0]
    k = extent_target / extent_now
    m = layer.resize((int(size * k), int(size * k)), Image.LANCZOS)
    off = ((size - m.size[0]) // 2, (size - m.size[1]) // 2)
    if shadow:
        sh = Image.new('RGBA', m.size, (0, 0, 0, 0))
        sh.putalpha(m.split()[3].point(lambda a: int(a * 0.5)))
        sh = sh.filter(ImageFilter.GaussianBlur(size * 0.015))
        canvas.alpha_composite(sh, (off[0], off[1] + int(size * 0.015)))
    canvas.alpha_composite(m, off)
    return canvas


tag, ret, ext = motif_masks(S)
art = colored(tag, ret)

# 1) Icon chính (iOS / mặc định): 1024, không trong suốt.
icon = background(S).convert('RGBA')
place(icon, art, ext, 0.70)
icon.resize((1024, 1024), Image.LANCZOS).convert('RGB').save(os.path.join(OUT, 'icon.png'))

# 2) Android adaptive: foreground trong suốt, nằm trong vùng an toàn (≈ 66% ở giữa).
fg = Image.new('RGBA', (S, S), (0, 0, 0, 0))
place(fg, art, ext, 0.50)
fg.resize((1024, 1024), Image.LANCZOS).save(os.path.join(OUT, 'android-icon-foreground.png'))
background(1024).save(os.path.join(OUT, 'android-icon-background.png'))

# 3) Android monochrome: silhouette trắng, tâm ngắm và lỗ là phần khoét.
mono_alpha = Image.composite(Image.new('L', (S, S), 0), tag, ret)
mono = Image.new('RGBA', (S, S), (255, 255, 255, 0))
mono.putalpha(mono_alpha)
mono_canvas = Image.new('RGBA', (S, S), (0, 0, 0, 0))
place(mono_canvas, mono, ext, 0.50, shadow=False)
mono_canvas.resize((432, 432), Image.LANCZOS).save(os.path.join(OUT, 'android-icon-monochrome.png'))

# 4) Splash: motif trong suốt (nền splash do app.json tô màu).
sp = Image.new('RGBA', (S, S), (0, 0, 0, 0))
place(sp, art, ext, 0.96, shadow=False)
sp.resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, 'splash-icon.png'))

# 5) Favicon web.
icon.resize((48, 48), Image.LANCZOS).convert('RGB').save(os.path.join(OUT, 'favicon.png'))

# Ảnh xem trước: iOS bo góc nhiều cỡ + Android tròn + đơn sắc.
prev = Image.new('RGB', (1560, 560), (40, 40, 44))
mask = Image.new('L', (480, 480), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, 480, 480), radius=108, fill=255)
prev.paste(icon.resize((480, 480), Image.LANCZOS).convert('RGB'), (40, 40), mask)
x = 580
for sz in (180, 120, 60):
    mk = Image.new('L', (sz, sz), 0)
    ImageDraw.Draw(mk).rounded_rectangle((0, 0, sz, sz), radius=int(sz * 0.225), fill=255)
    prev.paste(icon.resize((sz, sz), Image.LANCZOS).convert('RGB'), (x, 280 - sz // 2), mk)
    x += sz + 40
adm = Image.new('L', (220, 220), 0)
ImageDraw.Draw(adm).ellipse((0, 0, 220, 220), fill=255)
a_full = Image.open(os.path.join(OUT, 'android-icon-background.png')).convert('RGBA').resize((220, 220))
a_full.alpha_composite(Image.open(os.path.join(OUT, 'android-icon-foreground.png')).resize((220, 220), Image.LANCZOS))
prev.paste(a_full.convert('RGB'), (1040, 170), adm)
mono_prev = Image.new('RGBA', (220, 220), (60, 70, 80, 255))
mono_prev.alpha_composite(Image.open(os.path.join(OUT, 'android-icon-monochrome.png')).resize((220, 220), Image.LANCZOS))
prev.paste(mono_prev.convert('RGB'), (1300, 170), adm)
# Chỉ lưu ảnh xem trước khi đặt ICON_PREVIEW=<đường dẫn.png> (tránh ghi file thừa vào assets).
if os.environ.get('ICON_PREVIEW'):
    prev.save(os.environ['ICON_PREVIEW'])
print('ok')


# 6) Icon thay thế (Pro): đổi màu thẻ giá. Tên phải khớp app.json (plugin expo-alternate-app-icons)
#    và ALT_ICONS trong src/services/appIcon.ts.
VARIANTS = [
    # tên, màu thẻ, màu tâm ngắm, nền (gốc, sáng)
    ('Blue', (61, 165, 255), WHITE, BG, BG_LIGHT),
    ('Purple', (167, 123, 255), WHITE, BG, BG_LIGHT),
    ('Gold', (245, 184, 61), BG, BG, BG_LIGHT),
    ('Pink', (255, 95, 162), WHITE, BG, BG_LIGHT),
    ('Inverse', WHITE, RED, (214, 52, 68), (255, 82, 97)),
]
alt_dir = os.path.join(OUT, 'alt-icons')
os.makedirs(alt_dir, exist_ok=True)
for name, tag_rgb, mark_rgb, base, light in VARIANTS:
    v_art = colored(tag, ret, tag_rgb, mark_rgb)
    v_icon = background(S, base, light).convert('RGBA')
    place(v_icon, v_art, ext, 0.70)
    v_icon.resize((1024, 1024), Image.LANCZOS).convert('RGB').save(os.path.join(alt_dir, f'{name.lower()}.png'))
    v_fg = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    place(v_fg, v_art, ext, 0.50)
    v_fg.resize((1024, 1024), Image.LANCZOS).save(os.path.join(alt_dir, f'{name.lower()}-foreground.png'))
    # Ảnh nhỏ cho màn chọn icon trong app.
    v_icon.resize((180, 180), Image.LANCZOS).convert('RGB').save(os.path.join(alt_dir, f'{name.lower()}-thumb.png'))
# Ảnh nhỏ của icon mặc định.
icon.resize((180, 180), Image.LANCZOS).convert('RGB').save(os.path.join(alt_dir, 'default-thumb.png'))
print('alt icons ok')
