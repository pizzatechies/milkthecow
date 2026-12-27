"""Cuts Daisy's portraits into every icon and launch-screen size the game and its apps need.

The portraits come from tools/icon/portrait.html; see the README for how to take new ones.
"""
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

root = Path(__file__).resolve().parent.parent
GOLD = '#ffc42e'
SEEN = 2 / 3                       # how much of the wide portrait an icon shows; Android slides the rest about


def load(name):
    return Image.open(root / 'tools/icon' / name)


face, whole = load('face.webp').convert('RGBA'), load('whole.webp').convert('RGBA')
WIDE = face.width
farm = ImageEnhance.Color(load('farm.jpg').convert('RGB').resize((WIDE, WIDE), Image.LANCZOS)).enhance(1.25)
farm = farm.filter(ImageFilter.GaussianBlur(WIDE / 110)).convert('RGBA')


def smaller(share, face=face):
    """Daisy with more farm around her, still standing on the bottom edge."""
    n = round(WIDE * share)
    out = Image.new('RGBA', (WIDE, WIDE))
    out.alpha_composite(face.resize((n, n), Image.LANCZOS), ((WIDE - n) // 2, WIDE - n))
    return out


def plate(size, share=1.0):
    """What an icon shows: Daisy in front of the farm."""
    out = farm.copy()
    out.alpha_composite(smaller(share))
    edge = round(WIDE * (1 - SEEN) / 2)
    return out.crop((edge, edge, WIDE - edge, WIDE - edge)).resize((size, size), Image.LANCZOS)


def shaped(size, radius, share):
    big = size * 4
    mask = Image.new('L', (big, big))
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, big - 1, big - 1), big * radius, fill=255)
    out = plate(size, share)
    out.putalpha(mask.resize((size, size), Image.LANCZOS))
    return out


# One-colour icons keep the dark parts and let the light ones show through.
def ink(art):
    ImageDraw.Draw(art).ellipse((646, 1026, 712, 1064), fill='black')          # her nostrils
    ImageDraw.Draw(art).ellipse((863, 1006, 929, 1044), fill='black')
    light = art.convert('L').filter(ImageFilter.GaussianBlur(WIDE / 250)).point(lambda v: max(0, min(255, (95 - v) * 9)))
    out = Image.new('RGBA', art.size, 'white')
    out.putalpha(ImageChops.multiply(art.getchannel('A'), light))
    return out


badge = Image.open(root / 'art/powered-by.png').convert('RGBA')


def standing():
    """All of her, with a soft shadow at her feet."""
    x0, y0, x1, y1 = whole.getbbox()
    pad = round((x1 - x0) * 0.04)
    ground = Image.new('L', whole.size)
    draw = ImageDraw.Draw(ground)
    w, h = x1 - x0, y1 - y0
    draw.ellipse((x0 + w * 0.02, y1 - h * 0.20, x1 - w * 0.10, y1 + h * 0.005), fill=120)
    ground = ground.filter(ImageFilter.GaussianBlur(w / 40))
    out = Image.new('RGBA', whole.size, '#4a2500')
    out.putalpha(ground)
    out.alpha_composite(whole)
    return out.crop((x0 - pad, y0, x1 + pad, min(whole.height, y1 + pad)))


daisy = standing()


def tall(art, height):
    return art.resize((round(art.width * height / art.height), round(height)), Image.LANCZOS)


def launch(long, w, h, ground=True):
    """Daisy over the badge, in the same proportions as #splash in style.css."""
    out = Image.new('RGBA', (w, h), GOLD if ground else (0, 0, 0, 0))
    top, bottom, gap = tall(daisy, long * 0.24), tall(badge, long * 0.105), long * 0.016
    y = (h - top.height - gap - bottom.height) / 2
    out.alpha_composite(top, ((w - top.width) // 2, round(y)))
    out.alpha_composite(bottom, ((w - bottom.width) // 2, round(y + top.height + gap)))
    return out


res = root / 'android/app/src/main/res'
for name, scale in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    folder = res / f'mipmap-{name}'
    shaped(round(48 * scale), 0.22, 0.97).save(folder / 'ic_launcher.png')
    shaped(round(48 * scale), 0.5, 0.86).save(folder / 'ic_launcher_round.png')
    # Phones crop the outer third of these into their own shape.
    n = (round(108 * scale),) * 2
    farm.convert('RGB').resize(n, Image.LANCZOS).save(folder / 'ic_launcher_background.png')
    smaller(0.86).resize(n, Image.LANCZOS).save(folder / 'ic_launcher_foreground.png')
    smaller(0.80, ink(load('flat.webp').convert('RGBA'))).resize(n, Image.LANCZOS).save(folder / 'ic_launcher_monochrome.png')
# Older phones show this in the middle of a gold screen; newer ones show the icon over the badge.
launch(840 * 3, 340 * 3, 320 * 3, ground=False).save(res / 'drawable-xxhdpi/splash.png', optimize=True)
brand = Image.new('RGBA', (600, 240))
small = tall(badge, 166)
brand.alpha_composite(small, ((600 - small.width) // 2, (240 - small.height) // 2))
brand.save(res / 'drawable-xxhdpi/branding.png', optimize=True)

ios = root / 'ios/App/App/Assets.xcassets'
plate(1024).convert('RGB').save(ios / 'AppIcon.appiconset/AppIcon-512@2x.png')
for splash in (ios / 'Splash.imageset').glob('*.png'):
    launch(2732, 2732, 2732).convert('RGB').quantize(224).save(splash, optimize=True)

plate(512, 0.92).convert('RGB').save(root / 'icon.png', optimize=True)
(root / 'art').mkdir(exist_ok=True)
tall(daisy, 560).save(root / 'art/daisy.png', optimize=True)
