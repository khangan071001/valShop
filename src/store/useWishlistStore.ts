import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStateStorage } from '@/services/storage';

interface WishlistState {
  /** UUID cấp 1 của skin (levels[0].uuid) — cùng định dạng với Storefront của Riot. */
  skinLevelUuids: string[];
  /** Bật thông báo 7h sáng khi shop có skin trong Wishlist (Phase 4). */
  notificationsEnabled: boolean;
  /** Báo khi Chợ Đêm mở (mỗi đợt một lần). */
  nightMarketAlert: boolean;
  /** Báo khi có Bundle (gói nổi bật) mới. */
  bundleAlert: boolean;
  /** Pro: nhắc bundle/Chợ Đêm sắp hết, nhiệm vụ tuần chưa xong, Act sắp kết thúc. */
  smartReminders: boolean;
  toggle: (skinLevelUuid: string) => void;
  remove: (skinLevelUuid: string) => void;
  removeMany: (skinLevelUuids: string[]) => void;
  clear: () => void;
  setNotificationsEnabled: (enabled: boolean) => void;
  setNightMarketAlert: (enabled: boolean) => void;
  setBundleAlert: (enabled: boolean) => void;
  setSmartReminders: (enabled: boolean) => void;
}

export const useWishlistStore = create<WishlistState>()(
  persist(
    (set) => ({
      skinLevelUuids: [],
      notificationsEnabled: true,
      nightMarketAlert: true,
      bundleAlert: true,
      smartReminders: true,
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
      setNightMarketAlert: (enabled) => set({ nightMarketAlert: enabled }),
      setBundleAlert: (enabled) => set({ bundleAlert: enabled }),
      setSmartReminders: (enabled) => set({ smartReminders: enabled }),
    }),
    {
      name: 'wishlist',
      version: 1,
      storage: createJSONStorage(() => mmkvStateStorage),
      partialize: (state) => ({
        skinLevelUuids: state.skinLevelUuids,
        notificationsEnabled: state.notificationsEnabled,
        nightMarketAlert: state.nightMarketAlert,
        bundleAlert: state.bundleAlert,
        smartReminders: state.smartReminders,
      }),
    },
  ),
);

/** Selector tiện dụng: skin có nằm trong Wishlist không. */
export const useIsWishlisted = (skinLevelUuid: string) =>
  useWishlistStore((state) => state.skinLevelUuids.includes(skinLevelUuid));

/** Có bật ít nhất một loại thông báo shop không (Wishlist / Chợ Đêm / Bundle). */
export const anyShopAlertEnabled = (
  s: Pick<WishlistState, 'notificationsEnabled' | 'nightMarketAlert' | 'bundleAlert' | 'smartReminders'>,
) => s.notificationsEnabled || s.nightMarketAlert || s.bundleAlert || s.smartReminders;

/** Đọc Wishlist ngoài React (dùng cho tác vụ nền ở Phase 4). */
export const getWishlistSnapshot = () => useWishlistStore.getState().skinLevelUuids;
