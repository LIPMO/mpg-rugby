import { forbidden, HttpError } from '../errors.ts';
import type { UserRow } from './users.ts';

export const ROLES = ['admin', 'modo', 'membre'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = {
  'chat.moderate': 'Supprimer des messages du salon général',
  'chat.mute': 'Rendre muet un joueur',
  'chat.reports': 'Voir et traiter les signalements',
  'chat.pin': 'Écrire quand le salon général est fermé ou en mode lent',
  'users.view': 'Voir les fiches de modération des joueurs',
  'leagues.manage': 'Gérer les ligues (renommer, exclure un manager)',
  'players.manage': 'Gérer les joueurs du Top 14 (prix, disponibilité)',
} as const;
export type Permission = keyof typeof PERMISSIONS;
export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as Permission[];

const ROLE_DEFAULTS: Record<Role, Permission[]> = {
  admin: PERMISSION_KEYS,
  modo: ['chat.moderate', 'chat.mute', 'chat.reports', 'chat.pin', 'users.view'],
  membre: [],
};

export function roleOf(u: Pick<UserRow, 'role'>): Role {
  return (ROLES as readonly string[]).includes(u.role ?? '') ? (u.role as Role) : 'membre';
}

export function explicitPermissions(u: Pick<UserRow, 'permissions'>): Permission[] {
  try {
    const list = JSON.parse(u.permissions ?? '[]');
    return Array.isArray(list) ? list.filter((p): p is Permission => PERMISSION_KEYS.includes(p)) : [];
  } catch {
    return [];
  }
}

export function effectivePermissions(u: Pick<UserRow, 'role' | 'permissions'>): Permission[] {
  const set = new Set<Permission>([...ROLE_DEFAULTS[roleOf(u)], ...explicitPermissions(u)]);
  return PERMISSION_KEYS.filter((p) => set.has(p));
}

export const hasPerm = (u: Pick<UserRow, 'role' | 'permissions'>, p: Permission) => effectivePermissions(u).includes(p);

export function requirePerm(u: Pick<UserRow, 'role' | 'permissions'>, p: Permission) {
  if (!hasPerm(u, p)) throw forbidden(`Il te faut la permission « ${PERMISSIONS[p]} »`);
}

export const isStaff = (u: Pick<UserRow, 'role'>) => roleOf(u) !== 'membre';

const RANK: Record<Role, number> = { admin: 2, modo: 1, membre: 0 };
/** Un modo ne peut pas sanctionner un admin ni un autre modo. */
export function assertCanSanction(actor: Pick<UserRow, 'role' | 'id'>, target: Pick<UserRow, 'role' | 'id'>) {
  if (actor.id === target.id) throw new HttpError(400, 'Tu ne peux pas te sanctionner toi-même');
  if (RANK[roleOf(target)] >= RANK[roleOf(actor)]) throw forbidden('Tu ne peux pas sanctionner un membre de l’équipe de modération de rang égal ou supérieur');
}

export function mutedUntil(u: Pick<UserRow, 'muted_until'>): string | null {
  return u.muted_until && new Date(u.muted_until).getTime() > Date.now() ? u.muted_until : null;
}
