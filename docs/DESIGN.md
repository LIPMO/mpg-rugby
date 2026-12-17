# Mon Brémus — charte « Le Comptoir » (v1.0)

Ambiance : le bar du club après le match. Bois sombre, lumière ambrée, planche à saucisson, table de ping-pong, chaleur. Effet verre (glassmorphism façon Apple) partout.

## Couleurs
| Jeton | Valeur | Usage |
|---|---|---|
| bg | `#120c09` | fond (avec dégradé radial ambré en haut : `#2a1810` → `#120c09`) |
| bg2 | `#1c120d` | fond secondaire |
| glass | `rgba(255,240,220,0.07)` | panneaux verre |
| glassStrong | `rgba(255,240,220,0.12)` | panneaux verre actifs / survol |
| glassBorder | `rgba(255,230,200,0.14)` | bordure 1px des panneaux |
| text | `#fbf1e3` | texte principal (crème) |
| muted | `#c9b49c` | texte secondaire |
| faint | `#8a7562` | texte discret |
| amber (accent) | `#f5a524` | accent principal (bière / lumière) |
| amberSoft | `#ffcf7a` | accent clair |
| saucisson | `#b4232c` | rouge saucisson (alertes, actions fortes) |
| rose | `#e8a0a0` | gras du saucisson (touches) |
| table | `#1f6f4a` | vert table de ping-pong (succès, terrain) |
| tableLine | `#e8f1ea` | lignes blanches |
| success | `#4ade80` | validations |
| danger | `#ef4444` | erreurs |

## Matière
- Panneau verre : fond `glass`, `backdrop-filter: blur(24px) saturate(160%)`, bordure 1px `glassBorder`, rayon 22px, ombre `0 10px 40px rgba(0,0,0,.35)`, liseré lumineux en haut (`inset 0 1px 0 rgba(255,255,255,.08)`).
- Rayons : 12 (petit), 18 (moyen), 22 (carte), 999 (pilule).
- Boutons : pilule ; primaire = dégradé `#ffcf7a` → `#f5a524`, texte `#2a1607` ; secondaire = verre ; danger = `saucisson`.
- Police : pile système Apple (`-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", "Segoe UI", Roboto, sans-serif`), titres 700–800 serrés (`letter-spacing: -0.02em`).
- Mouvements doux (200–300 ms, `cubic-bezier(.2,.8,.2,1)`), respecter `prefers-reduced-motion`.

## Ton
Convivial, troisième mi-temps, tutoiement. Jamais le mot « fantasy ».
