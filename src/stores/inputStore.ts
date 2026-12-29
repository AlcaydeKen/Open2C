import { create } from 'zustand';
import { createEmptySnapshot, type InputSnapshot } from '../domain/input';

export interface InputState {
  snapshot: InputSnapshot;
  setSnapshot: (snapshot: InputSnapshot) => void;
}

export function createInitialInputState(): Pick<InputState, 'snapshot'> {
  return { snapshot: createEmptySnapshot() };
}

export const useInputStore = create<InputState>((set) => ({
  ...createInitialInputState(),
  setSnapshot: (snapshot) => set({ snapshot }),
}));
