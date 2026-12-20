# Scale a reference PNG to the check viewport width and draw a CSS-px grid, to read block coordinates for design-check specs.
# Usage: python3 scripts/ref-grid.py refs/s1/main-v3-light.png [width=390] → .shots/ref-grid/<name>-<width>.png
import sys, os
from PIL import Image, ImageDraw
src = sys.argv[1]; W = int(sys.argv[2]) if len(sys.argv) > 2 else 390
im = Image.open(src).convert("RGB"); k = W / im.width
im = im.resize((W, round(im.height * k)), Image.LANCZOS)
big = im.resize((W * 2, im.height * 2), Image.LANCZOS)  # 2x so labels stay readable
d = ImageDraw.Draw(big)
for x in range(0, W + 1, 10):
    c = (255, 0, 120) if x % 50 == 0 else (0, 170, 255)
    d.line([(x * 2, 0), (x * 2, big.height)], fill=c, width=2 if x % 50 == 0 else 1)
    if x % 50 == 0: d.text((x * 2 + 3, 3), str(x), fill=(255, 0, 120))
for y in range(0, im.height + 1, 10):
    c = (255, 0, 120) if y % 50 == 0 else (0, 170, 255)
    d.line([(0, y * 2), (big.width, y * 2)], fill=c, width=2 if y % 50 == 0 else 1)
    if y % 50 == 0: d.text((3, y * 2 + 3), str(y), fill=(255, 0, 120))
os.makedirs(".shots/ref-grid", exist_ok=True)
out = f".shots/ref-grid/{os.path.splitext(os.path.basename(src))[0]}-{W}.png"
big.save(out); print(out, f"{W}x{im.height} css px (image is 2x)")
