import { useEffect, useState } from 'react';

export const ROUTES = [
  { id: 'connection', hash: '#/connection', label: 'Connection' },
  { id: 'controllers', hash: '#/controllers', label: 'Controllers' },
  { id: 'tester', hash: '#/tester', label: 'Input tester' },
  { id: 'diagnostics', hash: '#/diagnostics', label: 'Diagnostics' },
  { id: 'curves', hash: '#/curves', label: 'Trigger curves' },
  { id: 'profiles', hash: '#/profiles', label: 'Profiles' },
  { id: 'macros', hash: '#/macros', label: 'Macros' },
  { id: 'onboard', hash: '#/onboard', label: 'Onboard writer' },
  { id: 'remap', hash: '#/remap', label: 'Button remap' },
  { id: 'calibration', hash: '#/calibration', label: 'Calibration' },
  { id: 'report-log', hash: '#/report-log', label: 'Report log' },
  { id: 'support', hash: '#/support', label: 'Support' },
] as const;

export type WorkspaceRouteId = (typeof ROUTES)[number]['id'];
export type RouteId = WorkspaceRouteId | 'landing';

export function getRouteFromHash(hash: string): RouteId {
  const path = hash.split('?')[0];
  if (path === '' || path === '#' || path === '#/' || path === '/') {
    return 'landing';
  }
  return ROUTES.find((route) => route.hash === path)?.id ?? 'landing';
}

export function useHashRoute(): RouteId {
  const [route, setRoute] = useState<RouteId>(() => getRouteFromHash(window.location.hash));

  useEffect(() => {
    const onHashChange = () => setRoute(getRouteFromHash(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return route;
}
