// Fiche d'un joueur, partagée entre une ligue (propriétaire, enchère) et le Top 14 (situation dans mes ligues).
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PlayerAvatar } from '../../components/PlayerAvatar';
import { Badge, Card, H2, P, Row } from '../../components/ui';
import { formatDate, POSITION_LABELS, ratingColor } from '../../lib/rules';
import { colors, fonts, fs, radius, spacing } from '../../lib/theme';
import type { PlayerDetail } from '../../lib/types';
import { ClubCrest } from './common';

/** Âge révolu à partir d'une date ISO. */
function age(birth: string): number {
  const b = new Date(birth);
  const n = new Date();
  return n.getFullYear() - b.getFullYear() - (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate()) ? 1 : 0);
}

const dec = (v: number | null | undefined, digits = 1) => (v == null ? '—' : v.toFixed(digits).replace('.', ','));

export function PlayerSheet({ detail: d, children }: { detail: Pick<PlayerDetail, 'player' | 'summary' | 'history' | 'estimated' | 'next'>; children?: ReactNode }) {
  const p = d.player;
  const facts = [p.nation, p.birth_date ? `${age(p.birth_date)} ans` : null, p.caps ? `${p.caps} sélection${p.caps > 1 ? 's' : ''}` : null].filter(Boolean);
  // Les dix derniers matchs, du plus ancien au plus récent, pour la courbe de forme.
  const recent = d.history.slice(0, 10).reverse();
  return (
    <>
      <Card>
        <Row style={{ alignItems: 'center', gap: spacing.lg }}>
          <View style={{ alignItems: 'center', maxWidth: 120 }}>
            <PlayerAvatar size={96} photo={p.photo} name={`${p.first_name} ${p.last_name}`} club={p.club} borderColor={colors.accent} borderWidth={3}>
              <View
                style={{
                  position: 'absolute', right: -6, bottom: -2, paddingHorizontal: 6, height: 22, borderRadius: 11, backgroundColor: colors.bg2, borderWidth: 2,
                  borderColor: colors.accent, alignItems: 'center', justifyContent: 'center',
                }}
              >
                <Text style={{ color: colors.accent, fontWeight: '900', fontSize: 11 }}>{p.position}</Text>
              </View>
            </PlayerAvatar>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontSize: fs(21), fontWeight: '900', letterSpacing: -0.4, fontFamily: fonts.family }}>
              {p.first_name} {p.last_name}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Fiche de ${p.club}`} onPress={() => router.push(`/top14/club/${encodeURIComponent(p.club)}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
              <ClubCrest club={p.club} size={20} />
              <Text style={{ color: colors.muted, fontSize: fs(14) }}>
                {POSITION_LABELS[p.position]} · {p.club} ›
              </Text>
            </Pressable>
            {facts.length ? <Text style={{ color: colors.faint, fontSize: fs(12.5), marginTop: 3 }}>{facts.join(' · ')}</Text> : null}
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ color: colors.gold, fontSize: 24, fontWeight: '900' }}>{p.price}</Text>
            <Text style={{ color: colors.faint, fontSize: 11 }}>cote</Text>
          </View>
        </Row>
        {p.unavailable ? (
          <View style={{ marginTop: spacing.md }}>
            <Badge label="🚑 Indisponible" color={colors.danger} />
          </View>
        ) : null}
        {d.next ? (
          <Pressable accessibilityRole="button" onPress={() => router.push(`/top14/match/${d.next!.matchId}`)} style={{ marginTop: spacing.md, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ color: colors.muted, fontSize: fs(13), flex: 1 }}>
              📅 J{d.next.gameweek} {d.next.home ? 'contre' : 'à'} <Text style={{ color: colors.text, fontWeight: '700' }}>{d.next.opponent}</Text>
              {d.next.kickoff ? ` · ${formatDate(d.next.kickoff)}` : ''}
            </Text>
            <ClubCrest club={d.next.opponent} size={22} />
          </Pressable>
        ) : null}
        {children ? <View style={{ marginTop: spacing.md }}>{children}</View> : null}
        {p.photo && p.photo_credit ? <Text style={{ color: colors.faint, fontSize: 10, marginTop: spacing.sm }}>Photo : {p.photo_credit}</Text> : null}
      </Card>

      <Card>
        <H2>Saison</H2>
        <Row style={{ justifyContent: 'space-between' }}>
          <Stat label="Matchs" value={String(d.summary.matches)} />
          <Stat label="Note moy." value={dec(d.summary.averageRating)} color={ratingColor(d.summary.averageRating)} />
          <Stat label="Forme" value={dec(d.summary.form)} color={ratingColor(d.summary.form)} />
          <Stat label="Essais" value={String(d.summary.tries)} />
          <Stat label="Points" value={String(d.summary.points)} />
        </Row>
        {recent.length > 1 ? (
          <View accessible accessibilityLabel="Notes des derniers matchs" style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 5, height: 92, marginTop: spacing.lg }}>
            {recent.map((h) => (
              <View key={h.gameweek} style={{ flex: 1, alignItems: 'center' }}>
                <Text style={{ color: colors.muted, fontSize: 10, fontWeight: '700' }}>{h.minutes ? dec(h.rating) : ''}</Text>
                <View style={{ width: '80%', maxWidth: 30, height: h.minutes ? Math.max(4, ((h.rating - 2) / 8) * 58) : 3, borderRadius: 5, marginTop: 3, backgroundColor: h.minutes ? ratingColor(h.rating) : colors.border }} />
                <Text style={{ color: colors.faint, fontSize: 10, marginTop: 4 }}>J{h.gameweek}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {d.estimated ? (
          <Text style={{ color: colors.faint, fontSize: fs(12), marginTop: spacing.md }}>📊 Notes, minutes et actions estimées par le jeu d’après les vrais scores du Top 14.</Text>
        ) : null}
      </Card>

      <Card>
        <H2>Match par match</H2>
        {d.history.length === 0 ? <P muted>Pas encore de match enregistré pour ce joueur.</P> : null}
        {d.history.map((h) => (
          <View key={h.gameweek} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderColor: colors.border }}>
            <Text style={{ color: colors.muted, width: 40, fontWeight: '800', fontSize: fs(13) }}>J{h.gameweek}</Text>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: colors.text, fontSize: fs(14) }}>
                {h.match ? `${h.match.home ? 'vs' : 'à'} ${h.match.opponent}${h.match.score ? ` · ${h.match.score[0]}-${h.match.score[1]}` : ''}` : h.label}
              </Text>
              <Text numberOfLines={1} style={{ color: colors.faint, fontSize: fs(12) }}>
                {h.minutes > 0
                  ? [`${h.minutes}′`, h.tries && `${h.tries} essai${h.tries > 1 ? 's' : ''}`, h.conversions && `${h.conversions} transfo${h.conversions > 1 ? 's' : ''}`, h.penalties && `${h.penalties} pénalité${h.penalties > 1 ? 's' : ''}`, h.drop_goals && `${h.drop_goals} drop${h.drop_goals > 1 ? 's' : ''}`]
                      .filter(Boolean)
                      .join(' · ')
                  : 'N’a pas joué'}
              </Text>
            </View>
            {h.minutes > 0 ? (
              <View style={{ backgroundColor: ratingColor(h.rating), borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 3, minWidth: 42, alignItems: 'center' }}>
                <Text style={{ color: colors.bg, fontWeight: '900' }}>{dec(h.rating)}</Text>
              </View>
            ) : (
              <Badge label="absent" color={colors.faint} />
            )}
          </View>
        ))}
      </Card>
    </>
  );
}

function Stat({ label, value, color = colors.text }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Text style={{ color, fontSize: fs(20), fontWeight: '800' }}>{value}</Text>
      <Text style={{ color: colors.muted, fontSize: fs(11), textAlign: 'center' }}>{label}</Text>
    </View>
  );
}
