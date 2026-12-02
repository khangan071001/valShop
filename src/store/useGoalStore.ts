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

interface GoalState {
  goal: SkinGoal | null;
  setGoal: (goal: SkinGoal) => void;
  clearGoal: () => void;
}

export const useGoalStore = create<GoalState>()(
  persist(
    (set) => ({
      goal: null,
      setGoal: (goal) => set({ goal }),
      clearGoal: () => set({ goal: null }),
    }),
    {
      name: 'goal',
      version: 1,
      storage: createJSONStorage(() => mmkvStateStorage),
      partialize: (s) => ({ goal: s.goal }),
    },
  ),
);

export const getGoalSnapshot = () => useGoalStore.getState().goal;
