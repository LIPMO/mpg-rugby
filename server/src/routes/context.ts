// Contexte partagé par les modules de routes (src/routes/*.ts).
// Chaque module exporte `export function register(app: FastifyInstance, ctx: RouteContext) { ... }`
// et est branché dans src/routes/index.ts (une ligne par module).
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from '../db.ts';
import type { UserRow } from '../services/users.ts';

export interface RouteContext {
  db: Db;
  /** Utilisateur connecté (jeton Bearer) ; lève 401 sinon. */
  currentUser: (req: FastifyRequest) => UserRow;
  /** Vérifie l'en-tête x-admin-key ; lève 401 sinon. */
  requireAdmin: (req: FastifyRequest) => void;
  /** Limite de requêtes par IP : rateLimit(req, 'clé', max, fenêtreMs). */
  rateLimit: (req: FastifyRequest, key: string, max: number, windowMs: number) => void;
}

export type RouteModule = (app: FastifyInstance, ctx: RouteContext) => void;
