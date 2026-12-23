// Moteur commun des jeux de comptoir : boucle d'animation et touche d'action au clavier.
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

/** Appelle `frame(dt)` à chaque image tant que `active` est vrai (dt en secondes, plafonné si l'onglet a dormi). */
export function useGameLoop(active: boolean, frame: (dt: number) => void) {
  const latest = useRef(frame);
  useEffect(() => {
    latest.current = frame;
  });
  useEffect(() => {
    if (!active) return;
    let id = 0;
    let before = 0;
    const tick = (now: number) => {
      const dt = before ? Math.min(0.05, (now - before) / 1000) : 0;
      before = now;
      latest.current(dt);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [active]);
}

/** Sur ordinateur : la barre d'espace (ou les touches données) fait la même chose qu'un toucher. */
export function useKeys(active: boolean, handler: (key: string, down: boolean) => boolean) {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    if (!active || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const on = (down: boolean) => (e: KeyboardEvent) => {
      if (down && e.repeat) {
        if (e.key === ' ' || e.key.startsWith('Arrow')) e.preventDefault();
        return;
      }
      if (latest.current(e.key, down)) e.preventDefault();
    };
    const downListener = on(true);
    const upListener = on(false);
    window.addEventListener('keydown', downListener);
    window.addEventListener('keyup', upListener);
    return () => {
      window.removeEventListener('keydown', downListener);
      window.removeEventListener('keyup', upListener);
    };
  }, [active]);
}

/** Sur le web, un Pressable attend 50 ms avant de réagir et ignore les touchers plus brefs : trop lent pour un jeu de réflexe. */
export const instantPress: object = Platform.OS === 'web' ? { delayPressIn: 0 } : {};
/** Un appui long ne doit pas sélectionner les textes du jeu. */
export const noSelect: object = Platform.OS === 'web' ? { userSelect: 'none' } : {};

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
export const between = (min: number, max: number) => min + Math.random() * (max - min);

/** Ce que chaque jeu reçoit : la taille de l'aire de jeu et quoi faire à la fin. */
export interface GameProps {
  width: number;
  height: number;
  onOver: (score: number) => void;
}
