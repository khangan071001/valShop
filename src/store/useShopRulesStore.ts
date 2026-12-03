import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { getTierMeta } from '@/constants/currencies';
import { mmkvStateStorage } from '@/services/storage';
import type { IndexedSkin } from '@/types/valorant';

/**
 * Luật báo shop tùy chỉnh (Pro): báo khi shop có skin khớp điều kiện, không cần thêm từng skin vào Yêu thích.
 * Ví dụ: "mọi skin Cận chiến", "Vandal từ Exclusive trở lên, chưa sở hữu".
 */
export interface ShopRule {
  id: string;
  /** UUID súng (gồm cả Cận chiến); null = mọi súng. */
  weaponUuid: string | null;
  /** Bậc tối thiểu theo CONTENT_TIER.rank (0 Select … 4 Ultra); null = mọi bậc. */
  minTierRank: number | null;
  /** Chỉ báo skin bạn chưa sở hữu. */
  onlyUnowned: boolean;
}

export const MAX_RULES = 10;

interface RulesState {
  rules: ShopRule[];
  addRule: (rule: Omit<ShopRule, 'id'>) => boolean;
  removeRule: (id: string) => void;
}

export const useShopRulesStore = create<RulesState>()(
  persist(
    (set, get) => ({
      rules: [],
      addRule: (rule) => {
        const { rules } = get();
        if (rules.length >= MAX_RULES) return false;
        const dup = rules.some(
          (r) => r.weaponUuid === rule.weaponUuid && r.minTierRank === rule.minTierRank && r.onlyUnowned === rule.onlyUnowned,
        );
        if (dup) return true;
        set({ rules: [...rules, { ...rule, id: `${Date.now().toString(36)}${rules.length}` }] });
        return true;
      },
      removeRule: (id) => set((s) => ({ rules: s.rules.filter((r) => r.id !== id) })),
    }),
    {
      name: 'shopRules',
      version: 1,
      storage: createJSONStorage(() => mmkvStateStorage),
      partialize: (s) => ({ rules: s.rules }),
    },
  ),
);

export const getShopRulesSnapshot = () => useShopRulesStore.getState().rules;

/** Skin có khớp luật không. `owned` = tập UUID cấp 1 đã sở hữu (null nếu chưa có dữ liệu → bỏ qua điều kiện này). */
export function ruleMatches(rule: ShopRule, skin: IndexedSkin, levelUuid: string, owned: Set<string> | null): boolean {
  // Chỉ skin trả phí (có bậc): bỏ skin mặc định / Battle Pass.
  const tier = getTierMeta(skin.contentTierUuid);
  if (!tier) return false;
  if (rule.weaponUuid && skin.weaponUuid !== rule.weaponUuid) return false;
  if (rule.minTierRank !== null && tier.rank < rule.minTierRank) return false;
  if (rule.onlyUnowned && owned?.has(levelUuid)) return false;
  return true;
}
