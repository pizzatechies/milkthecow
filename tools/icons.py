"""Cuts tools/daisy.png into every icon and launch-screen size the phone apps need."""
from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parent.parent
cow = Image.open(root / 'tools/daisy.png').convert('RGBA')
SKY = '#6d9cf0'


def plate(size, share=1.0, background=SKY):
    """Daisy on a square, filling the given share of it."""
    out = Image.new('RGBA', (size, size), background or (0, 0, 0, 0))
    n = round(size * share)
    at = (size - n) // 2
    out.alpha_composite(cow.resize((n, n), Image.LANCZOS), (at, at))
    return out


def shaped(size, radius):
    big = size * 4
    mask = Image.new('L', (big, big))
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, big - 1, big - 1), big * radius, fill=255)
    out = plate(size)
    out.putalpha(mask.resize((size, size), Image.LANCZOS))
    return out


def launch(w, h):
    out = Image.new('RGB', (w, h), SKY)
    n = round(min(w, h) * 0.42)
    badge = shaped(n, 0.5)
    ring = Image.new('RGBA', (n * 4, n * 4))
    ImageDraw.Draw(ring).ellipse((0, 0, n * 4 - 1, n * 4 - 1), outline='#fbfdfa', width=max(4, n // 6))
    badge.alpha_composite(ring.resize((n, n), Image.LANCZOS))
    out.paste(badge, ((w - n) // 2, (h - n) // 2), badge)
    return out


res = root / 'android/app/src/main/res'
for name, scale in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    folder = res / f'mipmap-{name}'
    shaped(round(48 * scale), 0.2).save(folder / 'ic_launcher.png')
    shaped(round(48 * scale), 0.5).save(folder / 'ic_launcher_round.png')
    # Phones crop the outer third of this layer into their own shape.
    plate(round(108 * scale), 0.74, None).save(folder / 'ic_launcher_foreground.png')
for splash in res.glob('drawable*/splash.png'):
    launch(*Image.open(splash).size).save(splash, optimize=True)

ios = root / 'ios/App/App/Assets.xcassets'
plate(1024).convert('RGB').save(ios / 'AppIcon.appiconset/AppIcon-512@2x.png')
for splash in (ios / 'Splash.imageset').glob('*.png'):
    launch(2732, 2732).quantize(128).save(splash, optimize=True)
