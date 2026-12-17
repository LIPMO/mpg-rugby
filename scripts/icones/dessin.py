# Icône « Mon Brémus » : un saucisson planté d'un couteau + un petit ballon de rugby. Style plat.
import math, sys, random
from PIL import Image, ImageDraw, ImageFilter
SS = 4
NAVY = (15, 23, 42); NAVY2 = (30, 58, 95); SKY = (56, 189, 248); WHITE = (248, 250, 252)
CASING = (150, 52, 48); CASING_D = (112, 34, 34); MEAT = (214, 92, 96); FAT = (255, 228, 228)

def rot(p, c, a):
    x, y = p[0] - c[0], p[1] - c[1]; ca, sa = math.cos(a), math.sin(a)
    return (c[0] + x * ca - y * sa, c[1] + x * sa + y * ca)

def capsule(cx, cy, L, R, a, n=60):
    pts = []
    for i in range(n + 1):  # bout droit arrondi
        t = -math.pi / 2 + math.pi * i / n; pts.append((cx + L / 2 + R * math.cos(t), cy + R * math.sin(t)))
    for i in range(n + 1):
        t = math.pi / 2 + math.pi * i / n; pts.append((cx - L / 2 + R * math.cos(t), cy + R * math.sin(t)))
    return [rot(p, (cx, cy), a) for p in pts]

def emblem(size, scale=1.0, seed=7):
    S = size * SS; k = S * scale
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    cx, cy = S / 2, S / 2 + k * 0.06
    A = math.radians(-24); L, R = k * 0.56, k * 0.17
    # ombre portée
    sh = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(sh).polygon(capsule(cx + k * 0.02, cy + k * 0.05, L, R, A), fill=(0, 0, 0, 110))
    im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(k * 0.02)))
    # saucisson (boyau)
    d.polygon(capsule(cx, cy, L, R, A), fill=CASING)
    # reflet le long du dessus
    hl = [rot((cx + x, cy - R * 0.55), (cx, cy), A) for x in (-L * 0.42, L * 0.38)]
    d.line(hl, fill=(196, 92, 84), width=int(R * 0.22))
    # ombre le long du dessous
    lo = [rot((cx + x, cy + R * 0.62), (cx, cy), A) for x in (-L * 0.45, L * 0.45)]
    d.line(lo, fill=CASING_D, width=int(R * 0.2))
    # fleur blanche du boyau (petits points)
    rnd = random.Random(seed)
    for _ in range(26):
        x = rnd.uniform(-L * 0.48, L * 0.5); y = rnd.uniform(-R * 0.75, R * 0.75); r = R * rnd.uniform(0.05, 0.09)
        px, py = rot((cx + x, cy + y), (cx, cy), A)
        d.ellipse([px - r, py - r, px + r, py + r], fill=(235, 210, 205))
    # bout gauche : tranche coupée (ellipse rose + gras)
    ex, ey = rot((cx - L / 2 - R * 0.05, cy), (cx, cy), A)
    tr = Image.new('RGBA', (int(R * 2.4), int(R * 2.4)), (0, 0, 0, 0)); td = ImageDraw.Draw(tr)
    tw, th = R * 0.62, R * 0.98; o = tr.width / 2
    td.ellipse([o - tw, o - th, o + tw, o + th], fill=CASING_D)
    td.ellipse([o - tw * 0.86, o - th * 0.9, o + tw * 0.86, o + th * 0.9], fill=MEAT)
    for _ in range(14):
        a = rnd.uniform(0, 2 * math.pi); rr = rnd.uniform(0, 0.72)
        x = o + math.cos(a) * tw * 0.86 * rr; y = o + math.sin(a) * th * 0.9 * rr; r = R * rnd.uniform(0.06, 0.1)
        td.ellipse([x - r, y - r, x + r, y + r], fill=FAT)
    tr = tr.rotate(-math.degrees(A), resample=Image.BICUBIC)
    im.alpha_composite(tr, (int(ex - tr.width / 2), int(ey - tr.height / 2)))
    # bout droit : ficelle
    fx, fy = rot((cx + L / 2 + R * 0.95, cy), (cx, cy), A)
    d.ellipse([fx - R * 0.16, fy - R * 0.16, fx + R * 0.16, fy + R * 0.16], fill=(226, 205, 160))
    lx, ly = rot((cx + L / 2 + R * 1.45, cy - R * 0.35), (cx, cy), A)
    d.line([(fx, fy), (lx, ly)], fill=(226, 205, 160), width=int(R * 0.1))
    # couteau planté (lame qui rentre dans le saucisson)
    kx, ky = rot((cx + L * 0.12, cy - R * 0.25), (cx, cy), A)
    B = math.radians(14)
    bw, bl = k * 0.075, k * 0.30
    blade = [(kx - bw / 2, ky), (kx - bw / 2, ky - bl), (kx + bw / 2, ky - bl), (kx + bw / 2, ky - bw * 0.6)]
    blade = [rot(p, (kx, ky), B) for p in blade]
    d.polygon(blade, fill=(203, 213, 225))
    edge = [rot(p, (kx, ky), B) for p in [(kx + bw * 0.1, ky - bl * 0.05), (kx + bw * 0.1, ky - bl)]]
    d.line(edge, fill=(241, 245, 249), width=int(bw * 0.25))
    # garde + manche bleu (couleur de l'appli)
    g = [rot(p, (kx, ky), B) for p in [(kx - bw * 0.85, ky - bl), (kx + bw * 0.85, ky - bl), (kx + bw * 0.85, ky - bl - bw * 0.35), (kx - bw * 0.85, ky - bl - bw * 0.35)]]
    d.polygon(g, fill=(100, 116, 139))
    hb = ky - bl - bw * 0.35; hl_ = k * 0.20; hw = bw * 1.15
    hpts = [(kx - hw / 2, hb), (kx + hw / 2, hb), (kx + hw / 2, hb - hl_ + hw / 2), (kx - hw / 2, hb - hl_ + hw / 2)]
    d.polygon([rot(p, (kx, ky), B) for p in hpts], fill=SKY)
    c2 = rot((kx, hb - hl_ + hw / 2), (kx, ky), B)
    d.ellipse([c2[0] - hw / 2, c2[1] - hw / 2, c2[0] + hw / 2, c2[1] + hw / 2], fill=SKY)
    for t in (0.3, 0.65):
        r = hw * 0.13; p = rot((kx, hb - hl_ * t), (kx, ky), B)
        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=NAVY)
    # tranche coupée posée devant (le saucisson est entamé)
    # petit ballon de rugby en bas à droite
    bx, by = cx + k * 0.27, cy + k * 0.26; BW, BH = k * 0.24, k * 0.15
    ball = Image.new('RGBA', (int(BW * 1.4), int(BW * 1.4)), (0, 0, 0, 0)); bd = ImageDraw.Draw(ball); o = ball.width / 2
    pts = [(o - BW / 2 * math.cos(math.pi * i / 90), o - BH / 2 * math.sin(math.pi * i / 90) ** 1.2) for i in range(91)]
    pts += [(o + BW / 2 * math.cos(math.pi * i / 90), o + BH / 2 * math.sin(math.pi * i / 90) ** 1.2) for i in range(91)]
    bd.polygon(pts, fill=WHITE)
    lw = max(2, int(BH * 0.075))
    bd.line([(o - BW * 0.15, o), (o + BW * 0.15, o)], fill=NAVY, width=lw)
    for j in (-1, 0, 1):
        x = o + j * BW * 0.085; bd.line([(x, o - BH * 0.16), (x, o + BH * 0.16)], fill=NAVY, width=lw)
    ball = ball.rotate(30, resample=Image.BICUBIC)
    bsh = Image.new('RGBA', ball.size, (0, 0, 0, 0)); bsh.putalpha(ball.split()[3].point(lambda v: int(v * 0.45)))
    im.alpha_composite(bsh.filter(ImageFilter.GaussianBlur(k * 0.012)), (int(bx - o + k * 0.012), int(by - o + k * 0.02)))
    im.alpha_composite(ball, (int(bx - o), int(by - o)))
    return im.resize((size, size), Image.LANCZOS)

def background(size, rounded=False):
    S = size * SS
    bg = Image.new('RGBA', (S, S), NAVY + (255,))
    glow = Image.new('L', (S, S), 0); ImageDraw.Draw(glow).ellipse([S * 0.12, S * 0.12, S * 0.88, S * 0.88], fill=150)
    bg.paste(Image.new('RGBA', (S, S), NAVY2 + (255,)), (0, 0), glow.filter(ImageFilter.GaussianBlur(S * 0.14)))
    if rounded:
        m = Image.new('L', (S, S), 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, S - 1, S - 1], radius=S * 0.22, fill=255); bg.putalpha(m)
    return bg.resize((size, size), Image.LANCZOS)

def full(size, scale=0.9, rounded=False):
    b = background(size, rounded); b.alpha_composite(emblem(size, scale)); return b

if __name__ == '__main__':
    full(1024).save(sys.argv[1] + '/apercu2.png')
    im = full(192, rounded=True); im.save(sys.argv[1] + '/apercu2-petit.png')
