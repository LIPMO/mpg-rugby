// Liste des modules de routes. Ajoute UNE ligne d'import et UNE entrée dans MODULES par module.
import type { RouteModule } from './context.ts';
import { register as admin } from './admin.ts';
import { register as maj } from './maj.ts';
import { register as matchs } from './matchs.ts';
import { register as mercato2 } from './mercato2.ts';
import { register as photos } from './photos.ts';
import { register as social } from './social.ts';
import { register as stats2 } from './stats2.ts';
import { register as ux } from './ux.ts';
import { register as updates } from './updates.ts';
import { register as community } from './community.ts';
import { register as adminplus } from './adminplus.ts';
import { register as mcp } from './mcp.ts';
import { register as top14 } from './top14.ts';
import { register as express } from './express.ts';
import { register as play } from './play.ts';

export const MODULES: RouteModule[] = [
  admin,
  maj,
  matchs,
  mercato2,
  photos,
  social,
  stats2,
  ux,
  updates,
  community,
  adminplus,
  mcp,
  top14,
  express,
  play,
];
