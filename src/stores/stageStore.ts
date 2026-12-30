import { create } from 'zustand';

export const CHASSIS_FINISHES = ['mint', 'charcoal', 'peach', 'green'] as const;

export type ChassisFinish = (typeof CHASSIS_FINISHES)[number];

export const CHASSIS_FINISH_LABELS: Record<ChassisFinish, string> = {
  mint: 'Mint',
  charcoal: 'Charcoal',
  peach: 'Peach',
  green: 'Green',
};

interface StageState {
  finish: ChassisFinish;
  setFinish: (finish: ChassisFinish) => void;
}

/** Shared chassis finish for the hardware stage. Kept in memory only. */
export const useStageStore = create<StageState>((set) => ({
  finish: 'mint',
  setFinish: (finish) => set({ finish }),
}));
