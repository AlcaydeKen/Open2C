import type { ReactNode } from 'react';

/** App-level providers live here. Kept minimal until a feature needs one. */
export function Providers({ children }: { children: ReactNode }) {
  return children;
}
