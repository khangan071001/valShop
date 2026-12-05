import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStateStorage } from '@/services/storage';

interface WishlistState {
  /** Skin's level-1 UUID (levels[0].uuid) — same format as Riot's Storefront. */
  skinLevelUuids: string[];
  /** Enable the 7 AM notification when the shop has a Wishlist skin (Phase 4). */
  notificationsEnabled: boolean;
  /** Notify when the Night Market opens (once per event). */
  nightMarketAlert: boolean;
  /** Notify when there's a new Bundle (featured bundle). */
  bundleAlert: boolean;
  /** Pro: reminders for an ending bundle/Night Market, unfinished weekly missions, Act ending soon. */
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

/** Convenience selector: whether a skin is in the Wishlist. */
export const useIsWishlisted = (skinLevelUuid: string) =>
  useWishlistStore((state) => state.skinLevelUuids.includes(skinLevelUuid));

/** Whether at least one kind of shop notification is enabled (Wishlist / Night Market / Bundle). */
export const anyShopAlertEnabled = (
  s: Pick<WishlistState, 'notificationsEnabled' | 'nightMarketAlert' | 'bundleAlert' | 'smartReminders'>,
) => s.notificationsEnabled || s.nightMarketAlert || s.bundleAlert || s.smartReminders;

/** Read the Wishlist outside React (used by the background task in Phase 4). */
export const getWishlistSnapshot = () => useWishlistStore.getState().skinLevelUuids;
