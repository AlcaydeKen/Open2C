import { describe, expect, it } from 'vitest';
import { getRouteFromHash } from './routes';

describe('getRouteFromHash', () => {
  it('maps known hashes to routes', () => {
    expect(getRouteFromHash('#/support')).toBe('support');
    expect(getRouteFromHash('#/diagnostics?tab=polling')).toBe('diagnostics');
    expect(getRouteFromHash('#/remap')).toBe('remap');
    expect(getRouteFromHash('#/calibration')).toBe('calibration');
    expect(getRouteFromHash('#/report-log')).toBe('report-log');
  });

  it('falls back to connection for empty or unknown hashes', () => {
    expect(getRouteFromHash('')).toBe('connection');
    expect(getRouteFromHash('#/unknown')).toBe('connection');
  });
});
