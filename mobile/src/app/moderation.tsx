// 🛡️ Modération (patron et barmen) : signalements du Bar.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Empty, ErrorText, FadeIn, InfoBox, Loading, Row, Screen, UserAvatar, styles as ui } from '../components/ui';
import { isSoon, SoonCard } from '../features/community/common';
import { api } from '../lib/api';
import { ago, isStaff } from '../lib/community';
import { confirm } from '../lib/dialog';
import { useSession } from '../lib/session';
import { colors, radius, spacing } from '../lib/theme';
import type { Report } from '../lib/types-community';

export default function ModerationScreen() {
  const { user } = useSession();
  const [reports, setReports] = useState<Report[] | null>(null);
  const [soon, setSoon] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<{ reports: Report[] } | Report[]>('/mod/reports');
      setReports(Array.isArray(r) ? r : (r.reports ?? []));
      setError(null);
    } catch (e) {
      if (isSoon(e)) setSoon(true);
      else setError((e as Error).message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function resolve(r: Report, deleteMessage: boolean) {
    try {
      if (deleteMessage && r.message) {
        if (!(await confirm('Supprimer le message ?', r.message.text, 'Supprimer', true))) return;
        await api(`/chat/messages/${r.message.id}`, { method: 'DELETE' });
      }
      await api(`/mod/reports/${r.id}/resolve`, { method: 'POST', body: {} });
      setReports((list) => list?.filter((x) => x.id !== r.id) ?? list);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!isStaff(user, 'chat.moderate')) {
    return (
      <Screen>
        <Card>
          <Empty emoji="🛡️" title="Réservé aux barmen" text="Cette page sert à la modération du Bar." />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
    >
      <InfoBox>
        Les signalements des joueurs arrivent ici. Garde le message, supprime-le, ou ouvre le profil de l’auteur pour le mettre au coin. Le reste (filtres, rôles,
        journal) se règle dans la page admin du serveur.
      </InfoBox>
      <ErrorText>{error}</ErrorText>
      {soon ? (
        <SoonCard what="La modération" />
      ) : reports === null ? (
        <Loading />
      ) : reports.length === 0 ? (
        <Card>
          <Empty emoji="😇" title="Rien à signaler" text="Le Bar est calme. Santé !" />
        </Card>
      ) : (
        reports.map((r, i) => (
          <FadeIn key={r.id} delay={Math.min(i, 8) * 40}>
            <Card>
              <Row style={{ marginBottom: spacing.sm }}>
                <UserAvatar name={r.message?.user?.username ?? '?'} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700' }}>{r.message?.user?.username ?? 'Compte supprimé'}</Text>
                  <Text style={{ color: colors.faint, fontSize: 12 }}>
                    Signalé par {r.reporter?.username ?? '—'} · {ago(r.createdAt)}
                  </Text>
                </View>
              </Row>
              <View style={{ backgroundColor: 'rgba(0,0,0,0.25)', borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm }}>
                <Text style={[ui.p, { marginBottom: 0 }]}>{r.message?.text || '(message déjà supprimé)'}</Text>
              </View>
              {r.reason ? <Text style={{ color: colors.muted, fontSize: 13, marginBottom: spacing.sm }}>Motif : {r.reason}</Text> : null}
              <Row style={{ flexWrap: 'wrap' }}>
                <Button title="✓ Garder" small variant="secondary" onPress={() => void resolve(r, false)} />
                {r.message?.text ? <Button title="🗑️ Supprimer" small variant="danger" onPress={() => void resolve(r, true)} /> : null}
                {r.message?.user ? <Button title="👤 Profil" small variant="ghost" onPress={() => router.push(`/profil/${r.message!.user!.id}`)} /> : null}
              </Row>
            </Card>
          </FadeIn>
        ))
      )}
    </Screen>
  );
}
