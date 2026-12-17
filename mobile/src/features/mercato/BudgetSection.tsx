// Section « Budget » : budget restant, engagé, valeur de l'effectif et joueurs par poste vs conseillé.
import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { Card, ErrorText, H2, InfoBox, Loading, P, Row } from '../../components/ui';
import { POSITION_LABELS } from '../../lib/rules';
import { colors, radius, spacing } from '../../lib/theme';
import type { BudgetDetails } from '../../lib/types-mercato';
import { useApi } from '../../lib/useApi';
import { Stat } from './common';

export function BudgetSection({ leagueId, refreshKey }: { leagueId: number; refreshKey: number }) {
  const budget = useApi<BudgetDetails>(`/leagues/${leagueId}/mercato/budget`);
  const reload = budget.reload;
  useEffect(() => {
    if (refreshKey > 0) void reload();
  }, [refreshKey, reload]);

  const b = budget.data;
  if (!b) return budget.loading ? <Loading /> : <ErrorText>{budget.error}</ErrorText>;
  const missing = b.positions.filter((p) => p.missing > 0);
  const spent = b.initialBudget > 0 ? Math.min(1, Math.max(0, 1 - b.budget / b.initialBudget)) : 0;

  return (
    <View>
      <Card>
        <H2>💰 Mon budget</H2>
        <Row style={{ justifyContent: 'space-between' }}>
          <Stat label="Restant" value={b.budget} />
          <Stat label="Engagé (enchères)" value={b.committed} color={colors.warning} />
          <Stat label="Disponible" value={b.available} color={colors.success} />
        </Row>
        <View style={{ height: 8, backgroundColor: colors.cardAlt, borderRadius: 4, marginTop: spacing.md, overflow: 'hidden' }}>
          <View style={{ width: `${Math.round(spent * 100)}%`, height: 8, backgroundColor: colors.accent }} />
        </View>
        <Text style={{ color: colors.faint, fontSize: 11, marginTop: 4 }}>
          {Math.round(spent * 100)} % du budget de départ ({b.initialBudget}) dépensé
        </Text>
        {b.tradeCashOffered > 0 ? (
          <P muted style={{ marginTop: spacing.sm, marginBottom: 0 }}>
            🤝 {b.tradeCashOffered} promis dans des échanges en attente (versés seulement s’ils sont acceptés).
          </P>
        ) : null}
      </Card>

      <Card>
        <H2>📋 Mon effectif</H2>
        <Row style={{ justifyContent: 'space-between' }}>
          <Stat label="Joueurs" value={`${b.rosterSize}/${b.maxRoster}`} color={b.rosterSize >= b.minToPlay ? colors.text : colors.warning} />
          <Stat label="Valeur (prix payés)" value={b.rosterValue} color={colors.gold} />
          <Stat label="Valeur (cotes)" value={b.rosterMarketValue} />
        </Row>
        {b.rosterSize < b.minToPlay ? (
          <View style={{ marginTop: spacing.sm }}>
            <InfoBox tone="warning">Il te faut au moins {b.minToPlay} joueurs pour aligner un XV complet.</InfoBox>
          </View>
        ) : null}
      </Card>

      <Card>
        <H2>🏉 Joueurs par poste</H2>
        <P muted>Le minimum conseillé permet d’avoir un XV + un banc et de tenir face aux blessures.</P>
        {b.positions.map((p) => {
          const ratio = p.recommended ? Math.min(1, p.count / p.recommended) : 1;
          const ok = p.count >= p.recommended;
          return (
            <View key={p.position} style={{ marginBottom: spacing.sm }} accessibilityLabel={`${POSITION_LABELS[p.position]} : ${p.count} sur ${p.recommended} conseillés`}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>{POSITION_LABELS[p.position]}</Text>
                <Text style={{ color: ok ? colors.success : colors.warning, fontWeight: '800' }}>
                  {p.count}/{p.recommended}
                  {p.pendingBids ? <Text style={{ color: colors.muted, fontWeight: '400' }}> (+{p.pendingBids} enchère{p.pendingBids > 1 ? 's' : ''})</Text> : null}
                </Text>
              </Row>
              <View style={{ height: 6, backgroundColor: colors.cardAlt, borderRadius: radius.sm, overflow: 'hidden', marginTop: 3 }}>
                <View style={{ width: `${Math.round(ratio * 100)}%`, height: 6, backgroundColor: ok ? colors.success : colors.warning }} />
              </View>
            </View>
          );
        })}
        {missing.length === 0 ? (
          <InfoBox tone="success">Effectif bien équilibré, rien à redire ! 💪</InfoBox>
        ) : (
          <InfoBox tone="warning">À renforcer : {missing.map((p) => `${POSITION_LABELS[p.position]} (${p.missing})`).join(', ')}</InfoBox>
        )}
      </Card>
    </View>
  );
}
