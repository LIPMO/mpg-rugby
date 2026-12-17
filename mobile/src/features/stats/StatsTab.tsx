// Onglet « Stats » d'une ligue : équipe type, courbe du classement, records, joueurs, managers, palmarès.
import { useState } from 'react';
import { View } from 'react-native';
import { InfoBox, Segmented } from '../../components/ui';
import { spacing } from '../../lib/theme';
import type { LeagueDetail } from '../../lib/types';
import { LeadersCard } from './LeadersCard';
import { ManagersCard } from './ManagersCard';
import { PalmaresCard } from './PalmaresCard';
import { RankingChart } from './RankingChart';
import { RecordsCard } from './RecordsCard';
import { TeamOfWeek } from './TeamOfWeek';

type Section = 'team' | 'chart' | 'players' | 'managers' | 'records' | 'palmares';

export function StatsTab({ detail, reload }: { detail: LeagueDetail; reload: () => void }) {
  const leagueId = detail.league.id;
  const mercato = detail.league.status === 'mercato';
  const [section, setSection] = useState<Section>(mercato ? 'palmares' : 'team');

  return (
    <View>
      <Segmented<Section>
        value={section}
        onChange={setSection}
        options={[
          { value: 'team', label: '⭐ Équipe type' },
          { value: 'chart', label: '📈 Courbe' },
          { value: 'players', label: '👟 Joueurs' },
          { value: 'managers', label: '🧢 Managers' },
          { value: 'records', label: '📜 Records' },
          { value: 'palmares', label: '🏛️ Palmarès' },
        ]}
      />
      <View style={{ height: spacing.md }} />
      {mercato && section !== 'palmares' ? (
        <InfoBox tone="warning">Les stats de la saison arrivent avec la 1re journée. En attendant, jette un œil au palmarès !</InfoBox>
      ) : null}
      {!mercato && section === 'team' && <TeamOfWeek leagueId={leagueId} />}
      {!mercato && section === 'chart' && <RankingChart leagueId={leagueId} />}
      {!mercato && section === 'players' && <LeadersCard leagueId={leagueId} />}
      {!mercato && section === 'managers' && <ManagersCard leagueId={leagueId} />}
      {!mercato && section === 'records' && <RecordsCard leagueId={leagueId} />}
      {section === 'palmares' && <PalmaresCard leagueId={leagueId} onSeasonStarted={reload} />}
    </View>
  );
}
