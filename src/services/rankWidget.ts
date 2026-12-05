import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { riotEndpoints, riotQueryKeys } from '@/api/riotEndpoints';
import { translate, useLanguageStore } from '@/i18n';
import { getCurrentActUuid, getRankTier, useAssetIndex, type AssetIndex } from '@/services/assetMapper';
import { useProStore } from '@/services/pro';
import { writeQueryCache } from '@/services/queryCache';
import { hasAndroidWidget, updateRankWidget } from '@/services/widgetSync';
import { formatRiotId, useAuthStore, type RiotAccount } from '@/store/useAuthStore';
import type { MMRResponse } from '@/types/riot';
import type { RankWidgetProps } from '@/widgets/AndroidRankWidget';

/** Rank + RR for the current Act (if no matches played this Act, use the latest update). */
export function summarizeMMR(mmr: MMRResponse, index: AssetIndex | undefined) {
  const actUuid = getCurrentActUuid(undefined, index);
  const seasonal = actUuid ? mmr.QueueSkills.competitive?.SeasonalInfoBySeasonID?.[actUuid] : undefined;
  const latest = mmr.LatestCompetitiveUpdate;
  return {
    tier: seasonal?.CompetitiveTier ?? latest?.TierAfterUpdate ?? 0,
    rr: seasonal?.RankedRating ?? latest?.RankedRatingAfterUpdate ?? 0,
    wins: seasonal?.NumberOfWinsWithPlacements,
    games: seasonal?.NumberOfGames,
    leaderboard: seasonal?.LeaderboardRank,
    lastDelta: latest?.RankedRatingEarned,
  };
}

/** Build the Rank widget data (labels pre-translated into the app language). */
export function buildRankWidgetProps(
  mmr: MMRResponse,
  index: AssetIndex,
  account: RiotAccount,
  isPro: boolean,
): RankWidgetProps {
  const s = summarizeMMR(mmr, index);
  const tier = getRankTier(s.tier, index);
  return {
    account: formatRiotId(account),
    tierName: tier?.tierName ?? translate('Chưa xếp hạng'),
    color: tier ? `#${tier.color.slice(0, 6)}` : '#ECE8E1',
    icon: tier?.largeIcon ?? null,
    rr: s.rr,
    uncapped: s.tier >= 24, // Immortal 1 and above
    lastDelta: s.lastDelta ?? null,
    locked: !isPro,
    labels: {
      empty: translate('Mở app để tải rank'),
      locked: translate('Widget Rank có trong gói Pro'),
      last: translate('trận vừa rồi'),
    },
  };
}

/**
 * Keep the Rank widget (Android) fresh: every time the app is opened / resumed, IF a Rank widget is on the home screen,
 * fetch the rank (sharing the cache with the Profile tab) and redraw — no need to open the Profile tab. No widget → no API call.
 */
export function useRankWidgetSync() {
  const queryClient = useQueryClient();
  const { data: index } = useAssetIndex();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const puuid = useAuthStore((s) => s.puuid);
  const shard = useAuthStore((s) => s.shard);
  const account = useAuthStore((s) => (s.activePuuid ? s.accounts[s.activePuuid] : undefined));
  const isPro = useProStore((s) => s.isPro);
  const lang = useLanguageStore((s) => s.lang);

  useEffect(() => {
    if (Platform.OS !== 'android' || !index || !isAuthenticated || !puuid || !account) return;
    let cancelled = false;
    const sync = async () => {
      // The Rank widget is named 'RankWidget' (see app.json) — compare strings to avoid loading the widget module when not needed.
      if (!(await hasAndroidWidget('RankWidget')) || cancelled) return;
      if (!isPro) {
        // Not Pro: only draw the locked state, don't call the Riot API.
        updateRankWidget({
          account: formatRiotId(account),
          tierName: '',
          color: '#ECE8E1',
          icon: null,
          rr: 0,
          lastDelta: null,
          locked: true,
          labels: { empty: translate('Mở app để tải rank'), locked: translate('Widget Rank có trong gói Pro'), last: '' },
        });
        return;
      }
      const mmr = await queryClient.fetchQuery({
        queryKey: riotQueryKeys.mmr(puuid, shard),
        queryFn: async () => {
          const data = await riotEndpoints.getMMR(puuid);
          writeQueryCache('mmr', puuid, shard, data);
          return data;
        },
        staleTime: 5 * 60 * 1000,
      });
      if (!cancelled) updateRankWidget(buildRankWidgetProps(mmr, index, account, isPro));
    };
    sync().catch(() => undefined);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync().catch(() => undefined);
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [queryClient, index, isAuthenticated, puuid, shard, account, isPro, lang]);
}
