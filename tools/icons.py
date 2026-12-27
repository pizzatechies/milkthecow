"""Cuts Daisy's portrait into every icon and launch-screen size the game and its apps need.

The portrait itself comes from tools/icon/portrait.html; see tools/icon/render.cjs.
"""
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw

root = Path(__file__).resolve().parent.parent
MIDDLE, EDGE = (255, 220, 107), (255, 185, 31)
GOLD = '#ffc42e'


def centred(name):
    """The portrait on a square, moved so that she sits in the middle of it."""
    art = Image.open(root / 'tools/icon' / name).convert('RGBA')
    n = art.width
    x0, y0, x1, y1 = art.getbbox()
    out = Image.new('RGBA', art.size)
    out.paste(art, (round((n - x0 - x1) / 2), round((n - y0 - y1) / 2 - n * 0.006)))
    return out


cow, shape = centred('daisy.png'), centred('daisy-flat.png')
# One-colour icons keep the dark parts and let the light ones show through.
dark = ImageChops.multiply(shape.getchannel('A'), ImageChops.invert(shape.convert('L')))
ink = Image.new('RGBA', shape.size, 'white')
ink.putalpha(dark)


def gold(size):
    """Warm gold, brightest behind her head."""
    glow = ImageChops.invert(Image.radial_gradient('L')).resize((size * 2, size * 2), Image.BICUBIC)
    glow = glow.crop((size // 2, round(size * 0.58), size // 2 + size, round(size * 0.58) + size))
    low, high = glow.getextrema()
    glow = glow.point(lambda v: (v - low) * 255 // max(1, high - low))
    return Image.composite(Image.new('RGB', glow.size, MIDDLE), Image.new('RGB', glow.size, EDGE), glow).convert('RGBA')


def plate(size, share=1.0, art=cow, ground=True):
    out = gold(size) if ground else Image.new('RGBA', (size, size))
    n = round(size * share)
    out.alpha_composite(art.resize((n, n), Image.LANCZOS), ((size - n) // 2, (size - n) // 2))
    return out


def shaped(size, radius, share):
    big = size * 4
    mask = Image.new('L', (big, big))
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, big - 1, big - 1), big * radius, fill=255)
    out = plate(size, share)
    out.putalpha(mask.resize((size, size), Image.LANCZOS))
    return out


badge = Image.open(root / 'art/powered-by.png').convert('RGBA')
daisy = cow.crop(cow.getbbox())


def tall(art, height):
    return art.resize((round(art.width * height / art.height), round(height)), Image.LANCZOS)


def launch(long, w, h, ground=True):
    """Daisy over the badge, in the same proportions as #splash in style.css."""
    out = Image.new('RGBA', (w, h), GOLD if ground else (0, 0, 0, 0))
    top, bottom, gap = tall(daisy, long * 0.21), tall(badge, long * 0.105), long * 0.016
    y = (h - top.height - gap - bottom.height) / 2
    out.alpha_composite(top, ((w - top.width) // 2, round(y)))
    out.alpha_composite(bottom, ((w - bottom.width) // 2, round(y + top.height + gap)))
    return out


res = root / 'android/app/src/main/res'
for name, scale in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    folder = res / f'mipmap-{name}'
    shaped(round(48 * scale), 0.22, 0.96).save(folder / 'ic_launcher.png')
    shaped(round(48 * scale), 0.5, 0.84).save(folder / 'ic_launcher_round.png')
    # Phones crop the outer third of these into their own shape.
    plate(round(108 * scale), 0.6, ground=False).save(folder / 'ic_launcher_foreground.png')
    plate(round(108 * scale), 0.56, ink, ground=False).save(folder / 'ic_launcher_monochrome.png')
# Older phones show this in the middle of a gold screen; newer ones show the icon over the badge.
launch(840 * 3, 340 * 3, 290 * 3, ground=False).save(res / 'drawable-xxhdpi/splash.png', optimize=True)
brand = Image.new('RGBA', (600, 240))
small = tall(badge, 166)
brand.alpha_composite(small, ((600 - small.width) // 2, (240 - small.height) // 2))
brand.save(res / 'drawable-xxhdpi/branding.png', optimize=True)

ios = root / 'ios/App/App/Assets.xcassets'
plate(1024).convert('RGB').save(ios / 'AppIcon.appiconset/AppIcon-512@2x.png')
for splash in (ios / 'Splash.imageset').glob('*.png'):
    launch(2732, 2732, 2732).convert('RGB').quantize(224).save(splash, optimize=True)

plate(512, 0.86).convert('RGB').save(root / 'icon.png', optimize=True)
(root / 'art').mkdir(exist_ok=True)
tall(daisy, 560).save(root / 'art/daisy.png', optimize=True)
