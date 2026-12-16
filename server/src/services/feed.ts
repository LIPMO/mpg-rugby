// Fil d'actu automatique du Comptoir (sans dépendance vers les autres services).
import { type Db, run } from '../db.ts';

/** Message automatique. Avec ref, un message existant est remplacé (ex. résultats recalculés). */
export function postSystem(db: Db, leagueId: number, body: string, ref?: string) {
  if (ref) {
    run(
      db,
      `INSERT INTO league_messages (league_id, kind, body, ref) VALUES (?, 'system', ?, ?)
       ON CONFLICT (league_id, ref) DO UPDATE SET body = excluded.body`,
      [leagueId, body, ref],
    );
  } else {
    run(db, "INSERT INTO league_messages (league_id, kind, body) VALUES (?, 'system', ?)", [leagueId, body]);
  }
}
