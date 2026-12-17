// Types de l'annonce globale et du mode maintenance (GET /api/announcement, réglés dans la page /admin du serveur).

export interface Announcement {
  message: string;
  level: 'info' | 'alerte';
  endsAt: string | null;
  updatedAt: string;
}

export interface AnnouncementState {
  announcement: Announcement | null;
  maintenance: { message: string; since: string | null } | null;
}
