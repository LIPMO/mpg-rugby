#!/usr/bin/env python3
"""Essai de l'appli sur un Android branché ou virtuel : installe l'APK, joue le parcours d'un nouveau joueur, garde les captures.

    python3 scripts/essai-android.py mon-bremus-1.1.0.apk [dossier-des-captures]

Le compte créé sur le serveur est supprimé à la fin, avec sa ligue.
"""
import json
import re
import secrets
import subprocess
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

APK = sys.argv[1]
DOSSIER = Path(sys.argv[2] if len(sys.argv) > 2 else 'captures-android')
PAQUET, SERVEUR = 'com.lipmo.bremus', 'https://bremus.online'
NOM, MDP = f'essai-{secrets.token_hex(3)}', secrets.token_hex(8)
erreurs: list[str] = []
numero = 0


def adb(*args: str, delai: int = 120) -> str:
    r = subprocess.run(['adb', *args], capture_output=True, timeout=delai)
    return (r.stdout + r.stderr).decode('utf-8', 'replace')


def shell(commande: str, delai: int = 120) -> str:
    return adb('shell', commande, delai=delai)


def ecran() -> list[dict]:
    """Textes et boutons affichés, avec leur position."""
    for _ in range(5):
        xml = shell('uiautomator dump /sdcard/v.xml >/dev/null 2>&1 && cat /sdcard/v.xml')
        debut = xml.find('<?xml')
        if debut >= 0:
            try:
                racine = ET.fromstring(xml[debut:xml.rfind('>') + 1])
                break
            except ET.ParseError:
                pass
        time.sleep(1)
    else:
        return []
    vus = []
    for n in racine.iter('node'):
        x1, y1, x2, y2 = map(int, re.findall(r'-?\d+', n.get('bounds', '[0,0][0,0]')))
        if x2 > x1 and y2 > y1:
            texte = ' '.join(filter(None, (n.get('text'), n.get('content-desc')))).replace('\u00a0', ' ').replace('\u202f', ' ')
            vus.append({'texte': texte, 'classe': n.get('class', ''), 'x': (x1 + x2) // 2, 'y': (y1 + y2) // 2, 'h': y2 - y1})
    return vus


def chercher(motif: str, vus: list[dict] | None = None, dernier: bool = False) -> dict | None:
    trouves = [v for v in (ecran() if vus is None else vus) if re.search(motif, v['texte'])]
    return (trouves[-1] if dernier else trouves[0]) if trouves else None


def attendre(motif: str, secondes: int = 40, dernier: bool = False) -> dict:
    fin = time.time() + secondes
    while time.time() < fin:
        v = chercher(motif, dernier=dernier)
        if v:
            return v
        time.sleep(1)
    raise RuntimeError(f'« {motif} » introuvable. À l’écran : ' + ' | '.join(v['texte'] for v in ecran() if v['texte'])[:300])


def toucher(motif: str, secondes: int = 40, dernier: bool = False) -> None:
    v = attendre(motif, secondes, dernier)
    # Sous la barre d'onglets ou hors de l'écran : on remonte la page.
    for _ in range(4):
        if v['y'] < HAUTEUR * 0.84 or re.search('^(Accueil|Jouer|Le Bar|Messages|Potes|Suivant)', motif):
            break
        glisser(0.35)
        v = attendre(motif, 10, dernier)
    shell(f"input tap {v['x']} {v['y']}")
    time.sleep(1.5)


def glisser(part: float) -> None:
    shell(f'input swipe {LARGEUR // 2} {int(HAUTEUR * 0.75)} {LARGEUR // 2} {int(HAUTEUR * (0.75 - part))} 500')
    time.sleep(1.2)


def saisir(rang: int, texte: str) -> None:
    champs = [v for v in ecran() if 'EditText' in v['classe']]
    shell(f"input tap {champs[rang]['x']} {champs[rang]['y']}")
    time.sleep(1)
    shell(f"input text '{texte}'")
    time.sleep(1)


def etape(nom: str, action) -> bool:
    global numero
    numero += 1
    debut, ok = time.time(), True
    try:
        action()
    except Exception as e:  # noqa: BLE001 - on note et on continue
        ok = False
        erreurs.append(f'{nom} : {e}')
    time.sleep(1.5)
    image = subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True, timeout=60).stdout
    (DOSSIER / f'{numero:02d}-{re.sub("[^a-z0-9]+", "-", nom.lower())}.png').write_bytes(image)
    print(f"{'✅' if ok else '❌'} {numero:02d} {nom} ({time.time() - debut:.0f} s)", flush=True)
    return ok


def api(chemin: str, corps: dict, jeton: str | None = None) -> dict:
    entetes = {'content-type': 'application/json', 'user-agent': 'mon-bremus-essai'} | ({'authorization': f'Bearer {jeton}'} if jeton else {})
    with urllib.request.urlopen(urllib.request.Request(SERVEUR + chemin, json.dumps(corps).encode(), entetes), timeout=30) as r:
        return json.load(r)


def assistant() -> None:
    for _ in range(12):
        vus = ecran()
        if chercher('Créer un compte', vus):
            return
        serveur = chercher('Rejoindre ce serveur', vus)
        suite = serveur or chercher('Suivant|C.est parti|Commencer|Terminer', vus, dernier=True)
        if suite:
            shell(f"input tap {suite['x']} {suite['y']}")
        time.sleep(4 if serveur else 1.5)
    raise RuntimeError('l’assistant ne se termine pas')


def inscription() -> None:
    toucher('^Créer un compte')
    saisir(0, NOM)
    saisir(1, MDP)
    shell('input keyevent 4')  # range le clavier
    time.sleep(1)
    case = attendre('J.ai lu et j.accepte')
    shell(f"input tap {case['x'] // 4} {case['y'] - case['h'] // 4}")
    time.sleep(1)
    toucher('^Créer mon compte', dernier=True)
    attendre('Partie express')


DOSSIER.mkdir(parents=True, exist_ok=True)
LARGEUR, HAUTEUR = map(int, re.findall(r'(\d+)x(\d+)', shell('wm size'))[-1])
print('Android', shell('getprop ro.build.version.release').strip(), '·', shell('getprop ro.product.cpu.abilist').strip(), f'· {LARGEUR}x{HAUTEUR}')
for reglage in ('window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'):
    shell(f'settings put global {reglage} 0')
print(adb('install', '-r', APK, delai=300).strip()[-200:])
shell(f'pm grant {PAQUET} android.permission.POST_NOTIFICATIONS')
shell('logcat -c')
try:
    lancer = f'am start -W -n {PAQUET}/.MainActivity'
    if etape('Premier lancement', lambda: (print('  ', re.sub(r'\s+', ' ', shell(lancer))[-120:]), attendre('Bienvenue', 120))):
        etape('Assistant', assistant)
        etape('Inscription', inscription)
        etape('Partie express', lambda: (toucher('^C.est parti'), attendre('Voir mon XV')))
        etape('Mon XV', lambda: (toucher('Voir mon XV'), attendre('Compo auto')))
        etape('Le terrain', lambda: glisser(0.55))
        etape('Retour arrière', lambda: (shell('input keyevent 4'), attendre('Prochaine échéance|PROCHAINE ÉCHÉANCE')))
        etape('Onglet Jouer', lambda: (toucher('^Jouer$|^🎮', dernier=True), attendre('Trouver un adversaire')))
        etape('Duel express', lambda: (toucher('Trouver un adversaire'), toucher('^Facile'), attendre('Compo auto')))
        etape('Retour au jeu', lambda: (shell('input keyevent 4'), time.sleep(1), shell('input keyevent 4'), attendre('Trouver un adversaire')))
        etape('Le Bar', lambda: (toucher('^Le Bar', dernier=True), attendre('Bienvenue au Bar|Paie ta tournée')))
        etape('Clavier au Bar', lambda: saisir(-1, 'essai'))
        etape('Potes', lambda: (shell('input keyevent 4'), time.sleep(1), toucher('^Potes', dernier=True), attendre('Annuaire|Les potes')))
        etape('Lien d’invitation', lambda: (shell(f'am start -W -a android.intent.action.VIEW -d "{SERVEUR}/jouer/rejoindre?code=ABC123" {PAQUET}'), attendre('Rejoindre une ligue'), attendre('ABC123')))
        etape('Lien, appli fermée', lambda: (shell(f'am force-stop {PAQUET}'), shell(f'am start -W -a android.intent.action.VIEW -d "{SERVEUR}/jouer/rejoindre?code=XYZ789" {PAQUET}'), attendre('XYZ789', 90)))
        etape('Relance', lambda: (shell(f'am force-stop {PAQUET}'), print('  ', re.sub(r'\s+', ' ', shell(lancer))[-120:]), attendre('Prochaine échéance|PROCHAINE ÉCHÉANCE', 90)))
        etape('Sans réseau', lambda: (shell('svc wifi disable; svc data disable'), time.sleep(3), shell(f'am force-stop {PAQUET}'), shell(lancer), attendre('La ligue de|hors ligne|Hors ligne|Pas de réseau', 90)))
        shell('svc wifi enable; svc data enable')
        print('Liens vérifiés par Android :', re.sub(r'\s+', ' ', shell(f'pm get-app-links {PAQUET}'))[-160:])
finally:
    try:
        jeton = api('/api/auth/login', {'username': NOM, 'password': MDP})['token']
        api('/api/me/delete', {'password': MDP}, jeton)
        print('Compte d’essai supprimé')
    except Exception as e:  # noqa: BLE001
        print('Aucun compte à supprimer', e)
    (DOSSIER / 'journal.txt').write_text(adb('logcat', '-d', '-v', 'time', delai=60))

plantages = adb('logcat', '-d', '-b', 'crash')
if PAQUET in plantages:
    erreurs.append('plantage : ' + plantages[plantages.find('FATAL'):][:900])
print('\n'.join(['', 'ERREURS', *erreurs]) if erreurs else '\nTout est bon.')
sys.exit(1 if erreurs else 0)
