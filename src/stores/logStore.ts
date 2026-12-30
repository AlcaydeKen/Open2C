import { create } from 'zustand';
import type { InputSnapshot } from '../domain/input';
import {
  appendGamepadLogEntry,
  appendHidLogEntry,
  createReportLogBuffer,
  sameGamepadInput,
  summarizeGamepad,
  type GamepadSnapshotSummary,
  type LogDirection,
  type ReportLogEntry,
} from '../domain/reportLog';
import { useInputStore } from './inputStore';

export interface LogStoreState {
  enabled: boolean;
  entries: ReportLogEntry[];
  dropped: number;
  nextSeq: number;
  previousGamepad: GamepadSnapshotSummary | null;
  setEnabled: (enabled: boolean) => void;
  clear: () => void;
  recordHidReport: (direction: LogDirection, reportId: number, bytes: Uint8Array) => void;
  recordGamepadSnapshot: (snapshot: InputSnapshot) => void;
}

export function createInitialLogState(): Pick<
  LogStoreState,
  'enabled' | 'entries' | 'dropped' | 'nextSeq' | 'previousGamepad'
> {
  const buffer = createReportLogBuffer();
  return {
    enabled: false,
    entries: buffer.entries,
    dropped: buffer.dropped,
    nextSeq: buffer.nextSeq,
    previousGamepad: null,
  };
}

let unsubscribeGamepad: (() => void) | null = null;

function subscribeGamepadLogging(): void {
  if (unsubscribeGamepad) {
    return;
  }
  unsubscribeGamepad = useInputStore.subscribe((state) => {
    const log = useLogStore.getState();
    if (log.enabled) {
      log.recordGamepadSnapshot(state.snapshot);
    }
  });
}

function unsubscribeGamepadLogging(): void {
  unsubscribeGamepad?.();
  unsubscribeGamepad = null;
}

export const useLogStore = create<LogStoreState>((set, get) => ({
  ...createInitialLogState(),

  setEnabled: (enabled) => {
    if (enabled === get().enabled) {
      return;
    }
    if (!enabled) {
      unsubscribeGamepadLogging();
      set({ ...createInitialLogState(), enabled: false });
      return;
    }
    set({ ...createInitialLogState(), enabled: true });
    subscribeGamepadLogging();
  },

  clear: () => {
    set((state) => ({
      entries: [],
      dropped: 0,
      nextSeq: 1,
      // Keep the last input summary so the next frame does not re-log the same unchanged state.
      previousGamepad: state.previousGamepad,
    }));
  },

  recordHidReport: (direction, reportId, bytes) => {
    if (!get().enabled) {
      return;
    }
    const state = get();
    const buffer = appendHidLogEntry(
      { entries: state.entries, dropped: state.dropped, nextSeq: state.nextSeq },
      { at: new Date().toISOString(), direction, reportId, bytes },
    );
    set({
      entries: buffer.entries,
      dropped: buffer.dropped,
      nextSeq: buffer.nextSeq,
    });
  },

  recordGamepadSnapshot: (snapshot) => {
    if (!get().enabled) {
      return;
    }
    const state = get();
    if (!snapshot.connected) {
      if (state.previousGamepad) {
        set({ previousGamepad: null });
      }
      return;
    }
    const summary = summarizeGamepad(snapshot);
    if (sameGamepadInput(state.previousGamepad, summary)) {
      return;
    }
    const buffer = appendGamepadLogEntry(
      { entries: state.entries, dropped: state.dropped, nextSeq: state.nextSeq },
      { at: new Date().toISOString(), snapshot },
    );
    set({
      entries: buffer.entries,
      dropped: buffer.dropped,
      nextSeq: buffer.nextSeq,
      previousGamepad: summary,
    });
  },
}));
