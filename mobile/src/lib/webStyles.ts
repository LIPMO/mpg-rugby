// Habillage spécifique au web / PC : barres de défilement aux couleurs du jeu, sélection de texte, etc.
import { Platform } from 'react-native';
import { colors, fonts } from './theme';

const CSS = `
html, body { color-scheme: dark; background-color: ${colors.bg}; }
body {
  background:
    radial-gradient(1100px 620px at 12% -8%, rgba(245,165,36,.20), transparent 60%),
    radial-gradient(900px 560px at 105% 4%, rgba(180,35,44,.16), transparent 60%),
    radial-gradient(1000px 700px at 40% 115%, rgba(31,111,74,.14), transparent 60%),
    linear-gradient(180deg, #2a1810 0%, #1a110c 38%, ${colors.bg} 100%) fixed;
  background-attachment: fixed;
  font-family: ${JSON.stringify(fonts.family ?? 'system-ui')};
  -webkit-font-smoothing: antialiased;
}
body::before {
  content: ""; position: fixed; inset: 0; pointer-events: none; z-index: 0; opacity: .05;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");
}
#root { position: relative; z-index: 1; }
* { scrollbar-width: thin; scrollbar-color: rgba(255,207,122,.35) transparent; }
*::-webkit-scrollbar { width: 10px; height: 8px; }
*::-webkit-scrollbar-track { background: transparent; }
*::-webkit-scrollbar-thumb {
  background: linear-gradient(180deg, rgba(255,207,122,.45), rgba(180,35,44,.45));
  border-radius: 999px;
  border: 3px solid transparent;
  background-clip: padding-box;
}
*::-webkit-scrollbar-thumb:hover { background: ${colors.accent}; background-clip: padding-box; }
*::-webkit-scrollbar-corner { background: transparent; }
::selection { background: rgba(245,165,36,.35); color: #fff; }
input, textarea { caret-color: ${colors.accent}; outline: none; }
input:focus-visible, textarea:focus-visible { box-shadow: 0 0 0 3px rgba(245,165,36,.35); border-radius: 18px; }
[role="button"], [role="tab"], button { -webkit-tap-highlight-color: transparent; transition: transform .2s cubic-bezier(.2,.8,.2,1), filter .2s, background-color .2s, opacity .2s; }
@media (hover: hover) {
  [role="button"]:hover, [role="tab"]:hover { filter: brightness(1.08); }
}
@media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
`;

export function installWebStyles() {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || document.getElementById('bremus-styles')) return;
  const style = document.createElement('style');
  style.id = 'bremus-styles';
  style.textContent = CSS;
  document.head.appendChild(style);
}
