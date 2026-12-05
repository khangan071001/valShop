import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStateStorage } from '@/services/storage';

/**
 * Favorite accessories (Pro): buddies, player cards, sprays, titles.
 * Stores ItemIDs in the exact format of Riot's Accessory store (buddies = level-1 UUID).
 */
interface AccessoryWishlistState {
  itemIds: string[];
  toggle: (itemId: string) => void;
}

export const useAccessoryWishlistStore = create<AccessoryWishlistState>()(
  persist(
    (set) => ({
      itemIds: [],
      toggle: (id) =>
        set((s) => ({ itemIds: s.itemIds.includes(id) ? s.itemIds.filter((x) => x !== id) : [...s.itemIds, id] })),
    }),
    {
      name: 'accessoryWishlist',
      version: 1,
      storage: createJSONStorage(() => mmkvStateStorage),
      partialize: (s) => ({ itemIds: s.itemIds }),
    },
  ),
);

export const getAccessoryWishlistSnapshot = () => useAccessoryWishlistStore.getState().itemIds;
