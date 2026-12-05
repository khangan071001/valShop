import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { riotEndpoints, riotQueryKeys } from '@/api/riotEndpoints';
import { translate, useLanguageStore } from '@/i18n';
import { getRankTier, useAssetIndex, type AssetIndex } from '@/services/assetMapper';
import { readStoredSeasonRR } from '@/services/deepAnalysis';
import { estimateMmr, mmrTrend, type MmrEstimate, type MmrPoint } from '@/services/mmrEstimate';
import { mergeMmrMatches } from '@/services/mmrHistory';
import { useProStore } from '@/services/pro';
import { writeQueryCache } from '@/services/queryCache';
import { hasAndroidWidget, updateMmrWidget } from '@/services/widgetSync';
import { formatRiotId, useAuthStore, type RiotAccount } from '@/store/useAuthStore';
import type { CompetitiveUpdate } from '@/types/riot';
import type { MmrWidgetProps } from '@/widgets/AndroidMmrWidget';

function mmrWidgetLabels(): MmrWidgetProps['labels'] {
  return {
    empty: translate('Mở app để tải MMR (Elo)'),
    locked: translate('Widget MMR (Elo) có trong gói Pro'),
    notEnough: translate('Cần thêm trận xếp hạng (ít nhất 3 thắng, 3 thua) để ước tính MMR (Elo).'),
    kicker: translate('MMR (ELO) ƯỚC TÍNH'),
  };
}

/** "same as rank" / "~n tier(s) higher" / "~n tier(s) lower" in the app language. */
export function mmrOffsetLabel(offsetTiers: number): string {
  if (offsetTiers === 0) return translate('ngang rank');
  return offsetTiers > 0
    ? translate('cao hơn ~{n} bậc', { n: offsetTiers })
    : translate('thấp hơn ~{n} bậc', { n: -offsetTiers });
}

/** Change of the estimated MMR across the trend, rounded to half a tier. */
export function mmrTrendChange(points: MmrPoint[]): number {
  if (points.length < 2) return 0;
  return Math.round((points[points.length - 1]!.mmr - points[0]!.mmr) * 2) / 2;
}

/** Build the MMR (Elo) widget data (labels pre-translated into the app language). */
export function buildMmrWidgetProps(
  estimate: MmrEstimate | null,
  trend: MmrPoint[],
  index: AssetIndex | undefined,
  account: string,
  isPro: boolean,
): MmrWidgetProps {
  const labels = mmrWidgetLabels();
  if (!isPro) return { account, locked: true, estimate: null, labels };
  if (!estimate) return { account, locked: false, estimate: null, labels };
  const est = getRankTier(estimate.estimatedTier, index);
  const cur = getRankTier(estimate.tier, index);
  const change = mmrTrendChange(trend);
  return {
    account,
    locked: false,
    estimate: {
      tierName: est?.tierName ?? '—',
      color: est ? `#${est.color.slice(0, 6)}` : '#ECE8E1',
      icon: est?.largeIcon ?? null,
      detail: `${translate('Rank hiện tại: {rank}', { rank: cur?.tierName ?? '—' })} · ${mmrOffsetLabel(estimate.offsetTiers)}`,
      avgWin: Math.round(estimate.avgWin),
      avgLoss: Math.round(estimate.avgLoss),
      trend:
        trend.length < 2
          ? null
          : change === 0
            ? translate('Không đổi trong {n} trận', { n: trend.length })
            : change > 0
              ? translate('+{d} bậc trong {n} trận', { d: change, n: trend.length })
              : translate('−{d} bậc trong {n} trận', { d: -change, n: trend.length }),
      trendSign: Math.sign(change),
    },
    labels,
  };
}

/** Estimate + trend from the recent RR history merged with everything stored on the device. */
export function computeMmr(puuid: string, recent: CompetitiveUpdate[]) {
  const all = mergeMmrMatches(puuid, [...recent, ...readStoredSeasonRR(puuid)]);
  return { estimate: estimateMmr(all), trend: mmrTrend(all) };
}

/** Pushes fresh data to the MMR widget from a screen that already has it (no extra API call). */
export function pushMmrWidget(
  estimate: MmrEstimate | null,
  trend: MmrPoint[],
  index: AssetIndex | undefined,
  account: RiotAccount | undefined,
  isPro: boolean,
): void {
  if (Platform.OS !== 'android' || !account || !index) return;
  hasAndroidWidget('MmrWidget')
    .then((has) => {
      if (has) updateMmrWidget(buildMmrWidgetProps(estimate, trend, index, formatRiotId(account), isPro));
    })
    .catch(() => undefined);
}

/**
 * Keep the MMR widget (Android) fresh: every time the app is opened / resumed, IF an MMR widget is on the home screen,
 * fetch the RR history (sharing the cache with the Profile tab) and redraw. No widget → no API call.
 */
export function useMmrWidgetSync() {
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
      if (!(await hasAndroidWidget('MmrWidget')) || cancelled) return;
      if (!isPro) {
        // Not Pro: only draw the locked state, don't call the Riot API.
        updateMmrWidget(buildMmrWidgetProps(null, [], index, formatRiotId(account), false));
        return;
      }
      const history = await queryClient.fetchQuery({
        queryKey: riotQueryKeys.rrHistory(puuid, shard),
        queryFn: async () => {
          const data = await riotEndpoints.getCompetitiveUpdates(20, puuid);
          writeQueryCache('rrHistory', puuid, shard, data);
          return data;
        },
        staleTime: 5 * 60 * 1000,
      });
      if (cancelled) return;
      const { estimate, trend } = computeMmr(puuid, history.Matches ?? []);
      updateMmrWidget(buildMmrWidgetProps(estimate, trend, index, formatRiotId(account), true));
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
