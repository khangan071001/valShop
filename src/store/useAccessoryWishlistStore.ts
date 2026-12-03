import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStateStorage } from '@/services/storage';

/**
 * Phụ kiện yêu thích (Pro): móc khóa, thẻ người chơi, hình xịt, danh hiệu.
 * Lưu ItemID đúng định dạng cửa hàng Phụ kiện của Riot (móc khóa = UUID cấp 1).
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
