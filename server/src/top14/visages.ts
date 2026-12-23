// Cadrage des photos des joueurs sur leur visage.
// visages.json : fichier Wikimedia Commons → [gauche, haut, largeur, hauteur] du carré à montrer, en millièmes de la photo.
// null : photo de groupe ou prise de trop loin, l'appli dessine un visage à la place.
import { readFileSync } from 'node:fs';

const FACES = JSON.parse(readFileSync(new URL('./visages.json', import.meta.url), 'utf8')) as Record<string, [number, number, number, number] | null>;

const COMMONS_FILE = /^https:\/\/commons\.wikimedia\.org\/wiki\/File:(.+)$/;

function commonsFile(source: string): string | null {
  const name = COMMONS_FILE.exec(source)?.[1];
  if (!name) return null;
  try {
    return decodeURIComponent(name).replace(/_/g, ' ');
  } catch {
    return null;
  }
}

/** Adresse d'une photo pour l'appli : « /photos/12-abc.jpg#g,h,l,h » quand on sait où est le visage. */
export function photoPath(file: string | null | undefined, source: string | null | undefined): string | null {
  if (!file) return null;
  const name = source ? commonsFile(source) : null;
  if (!name || !Object.hasOwn(FACES, name)) return `/photos/${file}`;
  const face = FACES[name];
  return face ? `/photos/${file}#${face.join(',')}` : null;
}
