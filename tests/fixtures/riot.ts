/** Dữ liệu giả lập phản hồi Riot API (không chứa dữ liệu thật). */
import type { MatchDetailsResponse, StorefrontResponse } from '@/types/riot';

export const VP = '85ad13f7-3d1b-5128-9eb2-7cd8ee0b5741';
export const KC = '85ca954a-41f2-ce94-9b45-8ca3dd39a00d';
export const PUUID = 'aaaaaaaa-0000-4000-8000-000000000001';
export const PUUID_2 = 'bbbbbbbb-0000-4000-8000-000000000002';

const secondsToNextUtcMidnight = () => {
  const now = Date.now();
  const next = new Date(now);
  next.setUTCHours(24, 0, 0, 0);
  return Math.round((next.getTime() - now) / 1000);
};

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export function makeStorefront(opts: {
  daily?: { id: string; price: number }[];
  remainingSec?: number;
  night?: { offerId: string; itemId: string; price: number; discount: number }[];
  bundleId?: string;
} = {}): StorefrontResponse {
  const daily = opts.daily ?? [
    { id: uuid(1), price: 875 },
    { id: uuid(2), price: 1275 },
    { id: uuid(3), price: 1775 },
    { id: uuid(4), price: 2175 },
  ];
  const store = {
    FeaturedBundle: {
      Bundle: { DataAssetID: opts.bundleId ?? uuid(900), Items: [], DurationRemainingInSeconds: 86_400 * 3 },
      Bundles: [{ DataAssetID: opts.bundleId ?? uuid(900), Items: [], DurationRemainingInSeconds: 86_400 * 3 }],
      BundleRemainingDurationInSeconds: 86_400 * 3,
    },
    SkinsPanelLayout: {
      SingleItemOffers: daily.map((d) => d.id),
      SingleItemStoreOffers: daily.map((d) => ({ OfferID: d.id, Cost: { [VP]: d.price }, Rewards: [] })),
      // Mặc định giống Riot thật: còn tới 00:00 UTC kế tiếp.
      SingleItemOffersRemainingDurationInSeconds: opts.remainingSec ?? secondsToNextUtcMidnight(),
    },
    BonusStore: opts.night
      ? {
          BonusStoreOffers: opts.night.map((n) => ({
            BonusOfferID: n.offerId,
            Offer: { OfferID: n.itemId, Cost: { [VP]: n.price * 2 }, Rewards: [{ ItemTypeID: 'e7c63390-eda7-46e0-bb7a-a6abdacd2433', ItemID: n.itemId, Quantity: 1 }] },
            DiscountPercent: n.discount,
            DiscountCosts: { [VP]: n.price },
            IsSeen: false,
          })),
          BonusStoreRemainingDurationInSeconds: 86_400 * 5,
        }
      : undefined,
  };
  return store as unknown as StorefrontResponse;
}

export interface KillSpec {
  t: number;
  killer: string;
  victim: string;
  type?: string;
}

export function makeMatch(opts: {
  me?: string;
  myTeamWon?: boolean;
  enemyWon?: boolean;
  score?: [number, number];
  rounds?: { winningTeam: 'Blue' | 'Red'; kills: KillSpec[]; afk?: string[] }[];
} = {}): MatchDetailsResponse {
  const me = opts.me ?? PUUID;
  const blue = [me, 'b2', 'b3', 'b4', 'b5'];
  const red = ['r1', 'r2', 'r3', 'r4', 'r5'];
  const players = [...blue.map((s) => ({ s, team: 'Blue' })), ...red.map((s) => ({ s, team: 'Red' }))].map(({ s, team }) => ({
    subject: s,
    teamId: team,
    characterId: 'agent-1',
    competitiveTier: 10,
    stats: { score: s === me ? 5000 : 3000, roundsPlayed: 24, kills: 20, deaths: 15, assists: 5 },
  }));
  const [a, b] = opts.score ?? [13, 11];
  const rounds = (opts.rounds ?? []).map((r, i) => ({
    roundNum: i,
    roundResult: 'Eliminated',
    roundResultCode: 'Elimination',
    winningTeam: r.winningTeam,
    winningTeamRole: 'Attacker',
    playerStats: [...blue, ...red].map((s) => ({
      subject: s,
      score: 0,
      damage: [],
      kills: r.kills
        .filter((k) => k.killer === s)
        .map((k) => ({ roundTime: k.t, killer: k.killer, victim: k.victim, finishingDamage: { damageType: k.type ?? 'Weapon', damageItem: 'gun' } })),
      wasAfk: r.afk?.includes(s) ?? false,
    })),
  }));
  return {
    matchInfo: {
      matchId: '11111111-2222-4333-8444-555555555555',
      mapId: '/Game/Maps/Ascent/Ascent',
      gameStartMillis: Date.UTC(2026, 11, 1, 12),
      gameLengthMillis: 40 * 60_000,
      queueID: 'competitive',
    },
    players,
    teams: [
      { teamId: 'Blue', won: opts.myTeamWon ?? a > b, roundsWon: a, roundsPlayed: a + b },
      { teamId: 'Red', won: opts.enemyWon ?? b > a, roundsWon: b, roundsPlayed: a + b },
    ],
    roundResults: rounds,
  } as unknown as MatchDetailsResponse;
}
