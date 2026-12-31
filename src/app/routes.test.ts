import { describe, expect, it } from 'vitest';
import { getRouteFromHash } from './routes';

describe('getRouteFromHash', () => {
  it('maps the root hash to the landing page and known hashes to workspace routes', () => {
    expect(getRouteFromHash('')).toBe('landing');
    expect(getRouteFromHash('#/')).toBe('landing');
    expect(getRouteFromHash('#/connection')).toBe('connection');
    expect(getRouteFromHash('#/support')).toBe('support');
    expect(getRouteFromHash('#/diagnostics?tab=polling')).toBe('diagnostics');
    expect(getRouteFromHash('#/remap')).toBe('remap');
    expect(getRouteFromHash('#/calibration')).toBe('calibration');
    expect(getRouteFromHash('#/macros')).toBe('macros');
    expect(getRouteFromHash('#/controllers')).toBe('controllers');
    expect(getRouteFromHash('#/onboard')).toBe('onboard');
    expect(getRouteFromHash('#/report-log')).toBe('report-log');
  });

  it('falls back to landing for unknown hashes', () => {
    expect(getRouteFromHash('#/unknown')).toBe('landing');
    expect(getRouteFromHash('#features')).toBe('landing');
  });
});
