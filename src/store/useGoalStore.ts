import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStateStorage } from '@/services/storage';

/** Mục tiêu mua skin (Pro): theo dõi số VP còn thiếu và báo khi ví đủ tiền. */
export interface SkinGoal {
  levelUuid: string;
  /** Giá VP: lấy từ lịch sử shop của bạn hoặc do bạn nhập (Riot không còn API bảng giá). */
  price: number;
  setAt: number;
}

export const MAX_GOALS = 10;

interface GoalState {
  goals: SkinGoal[];
  /** Thêm (hoặc cập nhật giá nếu đã có). Trả về false khi đã đủ MAX_GOALS. */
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
      // v1 chỉ có MỘT mục tiêu ({ goal }) → chuyển thành danh sách, giữ nguyên mục tiêu cũ.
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
