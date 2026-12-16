// Habillage spécifique au web / PC : barres de défilement aux couleurs du jeu, sélection de texte, etc.
import { Platform } from 'react-native';
import { colors } from './theme';

const CSS = `
html, body { background: ${colors.bg}; color-scheme: dark; }
* { scrollbar-width: thin; scrollbar-color: ${colors.border} transparent; }
*::-webkit-scrollbar { width: 10px; height: 8px; }
*::-webkit-scrollbar-track { background: transparent; }
*::-webkit-scrollbar-thumb {
  background: linear-gradient(180deg, ${colors.border}, #2a3a52);
  border-radius: 999px;
  border: 2px solid ${colors.bg};
}
*::-webkit-scrollbar-thumb:hover { background: ${colors.accent}; }
*::-webkit-scrollbar-corner { background: transparent; }
::selection { background: ${colors.accent}55; color: #fff; }
input, textarea { caret-color: ${colors.accent}; outline: none; }
input:focus-visible, textarea:focus-visible { box-shadow: 0 0 0 2px ${colors.accent}66; border-radius: 10px; }
[role="button"], button { -webkit-tap-highlight-color: transparent; }
@media (hover: hover) {
  [role="button"]:hover { filter: brightness(1.08); }
}
`;

export function installWebStyles() {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || document.getElementById('bremus-styles')) return;
  const style = document.createElement('style');
  style.id = 'bremus-styles';
  style.textContent = CSS;
  document.head.appendChild(style);
}
