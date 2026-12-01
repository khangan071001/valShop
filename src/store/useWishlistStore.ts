import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStateStorage } from '@/services/storage';

interface WishlistState {
  /** UUID cấp 1 của skin (levels[0].uuid) — cùng định dạng với Storefront của Riot. */
  skinLevelUuids: string[];
  /** Bật thông báo 7h sáng khi shop có skin trong Wishlist (Phase 4). */
  notificationsEnabled: boolean;
  toggle: (skinLevelUuid: string) => void;
  remove: (skinLevelUuid: string) => void;
  removeMany: (skinLevelUuids: string[]) => void;
  clear: () => void;
  setNotificationsEnabled: (enabled: boolean) => void;
}

export const useWishlistStore = create<WishlistState>()(
  persist(
    (set) => ({
      skinLevelUuids: [],
      notificationsEnabled: true,
      toggle: (uuid) =>
        set((state) => ({
          skinLevelUuids: state.skinLevelUuids.includes(uuid)
            ? state.skinLevelUuids.filter((id) => id !== uuid)
            : [...state.skinLevelUuids, uuid],
        })),
      remove: (uuid) =>
        set((state) => ({ skinLevelUuids: state.skinLevelUuids.filter((id) => id !== uuid) })),
      removeMany: (uuids) =>
        set((state) => {
          const drop = new Set(uuids);
          return { skinLevelUuids: state.skinLevelUuids.filter((id) => !drop.has(id)) };
        }),
      clear: () => set({ skinLevelUuids: [] }),
      setNotificationsEnabled: (enabled) => set({ notificationsEnabled: enabled }),
    }),
    {
      name: 'wishlist',
      version: 1,
      storage: createJSONStorage(() => mmkvStateStorage),
      partialize: (state) => ({
        skinLevelUuids: state.skinLevelUuids,
        notificationsEnabled: state.notificationsEnabled,
      }),
    },
  ),
);

/** Selector tiện dụng: skin có nằm trong Wishlist không. */
export const useIsWishlisted = (skinLevelUuid: string) =>
  useWishlistStore((state) => state.skinLevelUuids.includes(skinLevelUuid));

/** Đọc Wishlist ngoài React (dùng cho tác vụ nền ở Phase 4). */
export const getWishlistSnapshot = () => useWishlistStore.getState().skinLevelUuids;
