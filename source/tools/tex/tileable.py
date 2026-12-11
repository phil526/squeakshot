"""Make a painted texture tile seamlessly: cross-fade it with a copy shifted by half its size, so the edges come
from the middle of the picture (which is continuous) and the old edges are hidden in a soft blend.
python3 tileable.py in.jpg out.jpg [size=512] [blend=0.18]"""
import sys
import numpy as np
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
size = int(sys.argv[3]) if len(sys.argv) > 3 else 512
band = float(sys.argv[4]) if len(sys.argv) > 4 else 0.18
im = Image.open(src).convert('RGB').resize((size, size), Image.LANCZOS)
a = np.asarray(im).astype(np.float32)
b = np.roll(a, (size // 2, size // 2), (0, 1))
x = np.linspace(0, 1, size)
edge = np.minimum(x, 1 - x)                       # 0 at the edges, 0.5 in the middle
w1 = np.clip(edge / max(band, 1e-6), 0, 1)        # 1 away from the edges
w = np.outer(w1, w1)[..., None]
o = a * w + b * (1 - w) if band > 0 else a   # band 0: already a clean grid (tiles), just resize
Image.fromarray(o.clip(0, 255).astype(np.uint8)).save(out, quality=88, optimize=True, progressive=True)
print(out, size)
