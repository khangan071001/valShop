import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { DEFAULT_SHARD, type Shard } from '@/constants/riotHeaders';
import { translate } from '@/i18n';
import { mmkvStateStorage } from '@/services/storage';

/** NON-sensitive info of an account. Tokens live separately in the Keychain (secureSession.ts). */
export interface RiotAccount {
  puuid: string;
  gameName: string | null;
  tagLine: string | null;
  shard: Shard;
  addedAt: number;
}

interface AuthState {
  accounts: Record<string, RiotAccount>;
  activePuuid: string | null;

  // ---- Copy of the active account (keeps the old API for all screens) ----
  isAuthenticated: boolean;
  puuid: string | null;
  gameName: string | null;
  tagLine: string | null;
  shard: Shard;
  /** true if the user picked the region before signing in instead of letting it be auto-detected. */
  shardOverridden: boolean;

  /** Add or update an account after sign-in, and switch to it. */
  setSession: (profile: {
    puuid: string;
    gameName: string | null;
    tagLine: string | null;
    shard: Shard;
    /** Re-signing in to an account whose session expired: keep its old order (the order decides the free version's 2 accounts). */
    addedAt?: number;
  }) => void;
  switchAccount: (puuid: string) => void;
  removeAccount: (puuid: string) => void;
  setShard: (shard: Shard, overridden?: boolean) => void;
  reset: () => void;
}

type Persisted = Pick<AuthState, 'accounts' | 'activePuuid' | 'shard' | 'shardOverridden'>;

function mirror(accounts: Record<string, RiotAccount>, activePuuid: string | null, fallbackShard: Shard) {
  const active = activePuuid ? accounts[activePuuid] : undefined;
  return {
    accounts,
    activePuuid: active ? active.puuid : null,
    isAuthenticated: !!active,
    puuid: active?.puuid ?? null,
    gameName: active?.gameName ?? null,
    tagLine: active?.tagLine ?? null,
    shard: active?.shard ?? fallbackShard,
  };
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      ...mirror({}, null, DEFAULT_SHARD),
      shardOverridden: false,

      setSession: ({ puuid, gameName, tagLine, shard, addedAt }) =>
        set((state) => {
          const existing = state.accounts[puuid];
          const accounts = {
            ...state.accounts,
            [puuid]: {
              puuid,
              gameName,
              tagLine,
              shard,
              addedAt: existing?.addedAt ?? addedAt ?? Date.now(),
            },
          };
          return mirror(accounts, puuid, state.shard);
        }),

      switchAccount: (puuid) =>
        set((state) => (state.accounts[puuid] ? mirror(state.accounts, puuid, state.shard) : state)),

      removeAccount: (puuid) =>
        set((state) => {
          const accounts = { ...state.accounts };
          delete accounts[puuid];
          const nextActive =
            state.activePuuid === puuid
              ? (Object.values(accounts).sort((a, b) => a.addedAt - b.addedAt)[0]?.puuid ?? null)
              : state.activePuuid;
          return mirror(accounts, nextActive, state.shard);
        }),

      setShard: (shard, overridden = true) =>
        set((state) => {
          const active = state.activePuuid ? state.accounts[state.activePuuid] : undefined;
          const accounts = active ? { ...state.accounts, [active.puuid]: { ...active, shard } } : state.accounts;
          // Only changes the region of the ACTIVE ACCOUNT; doesn't affect other accounts or future sign-ins.
          void overridden;
          return { ...mirror(accounts, state.activePuuid, shard), shard };
        }),

      reset: () => set((state) => ({ ...mirror({}, null, state.shard) })),
    }),
    {
      name: 'auth',
      version: 2,
      storage: createJSONStorage(() => mmkvStateStorage),
      partialize: (s): Persisted => ({
        accounts: s.accounts,
        activePuuid: s.activePuuid,
        shard: s.shard,
        shardOverridden: s.shardOverridden,
      }),
      // v1 had a single account → convert to a list.
      migrate: (persisted, version) => {
        if (version < 2) {
          const old = persisted as {
            puuid?: string | null;
            gameName?: string | null;
            tagLine?: string | null;
            shard?: Shard;
            shardOverridden?: boolean;
          };
          const shard = old.shard ?? DEFAULT_SHARD;
          const accounts: Record<string, RiotAccount> = old.puuid
            ? {
                [old.puuid]: {
                  puuid: old.puuid,
                  gameName: old.gameName ?? null,
                  tagLine: old.tagLine ?? null,
                  shard,
                  addedAt: Date.now(),
                },
              }
            : {};
          return {
            accounts,
            activePuuid: old.puuid ?? null,
            shard,
            shardOverridden: old.shardOverridden ?? false,
          } satisfies Persisted;
        }
        return persisted as Persisted;
      },
      // Recompute the "copy" fields from the account list when reading from MMKV.
      merge: (persisted, current) => {
        const p = persisted as Persisted | undefined;
        if (!p) return current;
        return {
          ...current,
          shardOverridden: p.shardOverridden,
          ...mirror(p.accounts ?? {}, p.activePuuid, p.shard ?? DEFAULT_SHARD),
        };
      },
    },
  ),
);

export const getAuthSnapshot = () => useAuthStore.getState();

/** Accounts in the order they were added. */
export const getAccounts = () =>
  Object.values(useAuthStore.getState().accounts).sort((a, b) => a.addedAt - b.addedAt);

export const formatRiotId = (a: Pick<RiotAccount, 'gameName' | 'tagLine'>) =>
  `${a.gameName ?? translate('Người chơi')}#${a.tagLine ?? '----'}`;
