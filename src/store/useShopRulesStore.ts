import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { getTierMeta } from '@/constants/currencies';
import { mmkvStateStorage } from '@/services/storage';
import type { IndexedSkin } from '@/types/valorant';

/**
 * Custom shop alert rules (Pro): alert when the shop has a skin matching the conditions, without adding each skin to the Wishlist.
 * Examples: "every Melee skin", "Vandal Exclusive or higher, not owned".
 */
export interface ShopRule {
  id: string;
  /** Weapon UUID (including Melee); null = any weapon. */
  weaponUuid: string | null;
  /** Minimum tier by CONTENT_TIER.rank (0 Select … 4 Ultra); null = any tier. */
  minTierRank: number | null;
  /** Only alert for skins you don't own yet. */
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

/** Whether a skin matches the rule. `owned` = set of owned level-1 UUIDs (null if no data yet → skip this condition). */
export function ruleMatches(rule: ShopRule, skin: IndexedSkin, levelUuid: string, owned: Set<string> | null): boolean {
  // Paid skins only (with a tier): exclude default / Battle Pass skins.
  const tier = getTierMeta(skin.contentTierUuid);
  if (!tier) return false;
  if (rule.weaponUuid && skin.weaponUuid !== rule.weaponUuid) return false;
  if (rule.minTierRank !== null && tier.rank < rule.minTierRank) return false;
  if (rule.onlyUnowned && owned?.has(levelUuid)) return false;
  return true;
}
