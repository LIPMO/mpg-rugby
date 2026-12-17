// Photos des joueurs réels : service des fichiers (/photos/<fichier>) et gestion depuis /admin.
import { z } from 'zod';
import { contentType, deletePhoto, findWikimediaPhotos, readPhoto, savePhotoBase64, setPhotoCredit } from '../services/photos.ts';
import type { RouteModule } from './context.ts';

const id = z.coerce.number().int().positive();
const credit = z.string().trim().max(300, 'Crédit trop long (300 caractères max)').optional().nullable();

export const register: RouteModule = (app, ctx) => {
  const { db, requireAdmin } = ctx;

  // Même domaine que l'appli et /admin : la CSP « img-src 'self' » suffit.
  app.get('/photos/:file', async (req, reply) => {
    const { file } = z.object({ file: z.string().max(80) }).parse(req.params);
    const data = readPhoto(file);
    return reply
      .header('cache-control', 'public, max-age=31536000, immutable')
      .header('x-content-type-options', 'nosniff')
      .header('content-security-policy', "default-src 'none'; sandbox")
      .header('cross-origin-resource-policy', 'cross-origin')
      .type(contentType(file))
      .send(data);
  });

  app.put('/api/admin/players/:id/photo', async (req) => {
    requireAdmin(req);
    const { id: playerId } = z.object({ id }).parse(req.params);
    const body = z
      .object({ image: z.string().min(16, 'Image manquante').max(3_000_000, 'Photo trop lourde (2 Mo maximum)'), credit })
      .parse(req.body);
    return savePhotoBase64(db, playerId, body.image, body.credit);
  });

  app.patch('/api/admin/players/:id/photo', async (req) => {
    requireAdmin(req);
    const { id: playerId } = z.object({ id }).parse(req.params);
    return setPhotoCredit(db, playerId, z.object({ credit }).parse(req.body).credit ?? null);
  });

  app.delete('/api/admin/players/:id/photo', async (req) => {
    requireAdmin(req);
    return deletePhoto(db, z.object({ id }).parse(req.params).id);
  });

  app.post('/api/admin/photos/wikimedia', async (req) => {
    requireAdmin(req);
    const body = z
      .object({ afterId: z.coerce.number().int().min(0).optional(), limit: z.coerce.number().int().min(1).max(50).optional() })
      .parse(req.body ?? {});
    return findWikimediaPhotos(db, { ...body, ip: (req.headers['cf-connecting-ip'] as string | undefined) ?? req.ip ?? null });
  });
};
