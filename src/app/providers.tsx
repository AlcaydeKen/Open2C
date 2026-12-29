import { useEffect, type ReactNode } from 'react';
import { startGamepadMonitor } from '../device/gamepad/poller';
import { attachHidListeners, useConnectionStore } from '../stores/connectionStore';
import { useInputStore } from '../stores/inputStore';

/** App-level providers: starts the WebHID connection and Gamepad monitors. */
export function Providers({ children }: { children: ReactNode }) {
  useEffect(() => {
    void useConnectionStore.getState().init();
    const detachHid = attachHidListeners();
    const stopGamepad = startGamepadMonitor((snapshot) => {
      useInputStore.getState().setSnapshot(snapshot);
    });

    return () => {
      detachHid();
      stopGamepad();
      useConnectionStore.getState().release();
    };
  }, []);

  return children;
}
