import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStateStorage } from '@/services/storage';

/** Skin purchase goals (Pro): track how much VP is still needed and alert when the wallet has enough. */
export interface SkinGoal {
  levelUuid: string;
  /** VP price: taken from your shop history or entered by you (Riot no longer has a price list API). */
  price: number;
  setAt: number;
}

export const MAX_GOALS = 10;

interface GoalState {
  goals: SkinGoal[];
  /** Add (or update the price if it already exists). Returns false once MAX_GOALS is reached. */
  addGoal: (goal: SkinGoal) => boolean;
  removeGoal: (levelUuid: string) => void;
}

export const useGoalStore = create<GoalState>()(
  persist(
    (set, get) => ({
      goals: [],
      addGoal: (goal) => {
        const others = get().goals.filter((g) => g.levelUuid !== goal.levelUuid);
        if (others.length === get().goals.length && others.length >= MAX_GOALS) return false;
        set({ goals: [...others, goal] });
        return true;
      },
      removeGoal: (levelUuid) => set((s) => ({ goals: s.goals.filter((g) => g.levelUuid !== levelUuid) })),
    }),
    {
      name: 'goal',
      version: 2,
      storage: createJSONStorage(() => mmkvStateStorage),
      partialize: (s) => ({ goals: s.goals }),
      // v1 had only ONE goal ({ goal }) → convert to a list, keeping the old goal.
      migrate: (persisted, version) => {
        if (version < 2) {
          const old = persisted as { goal?: SkinGoal | null } | undefined;
          return { goals: old?.goal ? [old.goal] : [] };
        }
        return persisted as { goals: SkinGoal[] };
      },
    },
  ),
);

export const getGoalsSnapshot = () => useGoalStore.getState().goals;
