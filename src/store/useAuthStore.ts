import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { DEFAULT_SHARD, type Shard } from '@/constants/riotHeaders';
import { translate } from '@/i18n';
import { mmkvStateStorage } from '@/services/storage';

/** Thông tin KHÔNG nhạy cảm của một tài khoản. Token nằm riêng trong Keychain (secureSession.ts). */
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

  // ---- Bản sao của tài khoản đang dùng (giữ API cũ cho toàn bộ màn hình) ----
  isAuthenticated: boolean;
  puuid: string | null;
  gameName: string | null;
  tagLine: string | null;
  shard: Shard;
  /** true nếu người dùng tự chọn khu vực trước khi đăng nhập thay vì để tự phát hiện. */
  shardOverridden: boolean;

  /** Thêm hoặc cập nhật tài khoản sau khi đăng nhập, và chuyển sang tài khoản đó. */
  setSession: (profile: {
    puuid: string;
    gameName: string | null;
    tagLine: string | null;
    shard: Shard;
    /** Đăng nhập lại tài khoản vừa hết phiên: giữ thứ tự cũ (thứ tự quyết định 2 tài khoản của bản miễn phí). */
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
          // Chỉ đổi khu vực của TÀI KHOẢN ĐANG DÙNG; không ảnh hưởng tài khoản khác hay lần đăng nhập sau.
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
      // v1 chỉ có một tài khoản → chuyển thành danh sách.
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
      // Tính lại các trường "bản sao" từ danh sách tài khoản khi đọc từ MMKV.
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

/** Danh sách tài khoản theo thứ tự thêm vào. */
export const getAccounts = () =>
  Object.values(useAuthStore.getState().accounts).sort((a, b) => a.addedAt - b.addedAt);

export const formatRiotId = (a: Pick<RiotAccount, 'gameName' | 'tagLine'>) =>
  `${a.gameName ?? translate('Người chơi')}#${a.tagLine ?? '----'}`;
