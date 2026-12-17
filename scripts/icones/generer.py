# Régénère toutes les icônes (appli, web, site, Play Store) : python3 scripts/icones/generer.py  (besoin de Pillow)
import sys, io
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from dessin import full, emblem, background, NAVY
from PIL import Image, ImageDraw, ImageFont
import os
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..') + '/'
def save(im, p, rgb=False):
    (im.convert('RGB') if rgb else im).save(R + p, optimize=True); print(p, im.size)
# Appli Android / Expo
save(full(1024), 'mobile/assets/icon.png', rgb=True)
save(emblem(1024, 0.62), 'mobile/assets/android-icon-foreground.png')
save(background(1024), 'mobile/assets/android-icon-background.png', rgb=True)
sp = Image.new('RGBA', (1200, 1080), (0, 0, 0, 0)); sp.alpha_composite(emblem(1080, 0.95), (60, 0)); save(sp, 'mobile/assets/splash-icon.png')
lg = Image.new('RGBA', (1000, 900), (0, 0, 0, 0)); lg.alpha_composite(full(900, rounded=True), (50, 0)); save(lg, 'mobile/assets/logo.png')
save(full(48, rounded=True), 'mobile/assets/favicon.png')
# Appli web (PWA / TWA)
save(full(192, rounded=True), 'mobile/public/icons/icon-192.png')
save(full(512, rounded=True), 'mobile/public/icons/icon-512.png')
save(full(512, scale=0.72), 'mobile/public/icons/maskable-512.png', rgb=True)
# Site
save(full(32, rounded=True), 'server/public/site/img/favicon-32.png')
full(48, rounded=True).save(R + 'server/public/site/img/favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
save(full(180), 'server/public/site/img/icone-180.png', rgb=True)
save(full(192, rounded=True).convert('RGB') if False else full(192, rounded=True), 'server/public/site/img/logo-192.png')
save(full(512, rounded=True), 'server/public/site/img/logo.png')
# Play Store : icône 512 carrée (Google arrondit lui-même)
save(full(512), 'docs/play-store/icone-512.png', rgb=True)

def banner(W, H, path, tag):
    bg = background(max(W, H)).resize((W, W)).crop((0, (W - H) // 2, W, (W - H) // 2 + H))
    ic = full(int(H * 0.62), rounded=True); bg.alpha_composite(ic, (int(W * 0.07), (H - ic.height) // 2))
    d = ImageDraw.Draw(bg); x = int(W * 0.07) + ic.width + int(W * 0.045)
    f1 = ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf', int(H * 0.15))
    f2 = ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-SemiBold.otf', int(H * 0.056))
    y = int(H * 0.30)
    d.text((x, y), 'Mon Brémus', font=f1, fill=(248, 250, 252))
    d.text((x, y + int(H * 0.24)), tag[0], font=f2, fill=(56, 189, 248))
    d.text((x, y + int(H * 0.33)), tag[1], font=f2, fill=(148, 163, 184))
    save(bg, path, rgb=True)
banner(1024, 500, 'docs/play-store/banniere-1024x500.png', ('Fantasy rugby entre potes', 'Mercato à l\'aveugle · Duels 1 contre 1'))
banner(1200, 630, 'server/public/site/img/partage.png', ('Fantasy rugby entre potes', 'Mercato à l\'aveugle · Duels 1 contre 1'))
