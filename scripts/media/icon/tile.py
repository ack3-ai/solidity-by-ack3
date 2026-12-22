"""Put a transparent render on the icon card: flat ack3 page colour, rounded corners."""
import sys
from PIL import Image, ImageDraw
src, out = sys.argv[1], sys.argv[2]
size = int(sys.argv[3]) if len(sys.argv) > 3 else 512
radius = float(sys.argv[4]) if len(sys.argv) > 4 else 0.17
fg = Image.open(src).convert('RGBA'); S = fg.size[0]
card = Image.new('RGBA', (S, S), (0x0E, 0x0F, 0x12, 255)); card.alpha_composite(fg)
m = Image.new('L', (S * 2, S * 2), 0)
ImageDraw.Draw(m).rounded_rectangle([0, 0, S * 2 - 1, S * 2 - 1], radius=int(S * 2 * radius), fill=255)
card.putalpha(m.resize((S, S), Image.LANCZOS))
card.resize((size, size), Image.LANCZOS).save(out)
