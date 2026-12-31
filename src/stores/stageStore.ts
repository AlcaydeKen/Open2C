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
  /** Catalog driver preview. Never fakes a connection. */
  previewDriverId: string | null;
  setFinish: (finish: ChassisFinish) => void;
  setPreviewDriverId: (driverId: string | null) => void;
}

/** Shared chassis finish and catalog preview for the hardware stage. Kept in memory only. */
export const useStageStore = create<StageState>((set) => ({
  finish: 'mint',
  previewDriverId: null,
  setFinish: (finish) => set({ finish }),
  setPreviewDriverId: (previewDriverId) => set({ previewDriverId }),
}));
