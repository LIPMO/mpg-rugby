// Comptes à rebours : « 2 j 04 h 12 min », à la seconde dans la dernière heure.
import { useEffect, useState } from 'react';

export function countdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  if (d > 0) return `${d} j ${two(h)} h ${two(m)} min`;
  if (h > 0) return `${h} h ${two(m)} min ${two(s)} s`;
  return `${m} min ${two(s)} s`;
}

/** Temps restant avant une date, mis à jour tout seul. `onEnd` est appelé une fois à l'échéance. */
export function useCountdown(at: string | null | undefined, onEnd?: () => void) {
  const end = at ? new Date(at).getTime() : null;
  const [now, setNow] = useState(() => Date.now());
  const over = end !== null && end <= now;
  useEffect(() => {
    if (end === null || over) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [end, over]);
  useEffect(() => {
    if (over) onEnd?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);
  return end === null ? null : countdown(end - now);
}
