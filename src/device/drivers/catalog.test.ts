import { describe, expect, it } from 'vitest';
import { CONTROLLER_CATALOG, getCatalogEntry } from './catalog';
import { DRIVER_REGISTRY } from './registry';

describe('controller catalog', () => {
  it('has one complete entry per registered driver', () => {
    expect(CONTROLLER_CATALOG.map((entry) => entry.driverId)).toEqual(
      DRIVER_REGISTRY.map((driver) => driver.id),
    );
    expect(new Set(CONTROLLER_CATALOG.map((entry) => entry.driverId)).size).toBe(
      CONTROLLER_CATALOG.length,
    );
    for (const entry of CONTROLLER_CATALOG) {
      expect(entry.name.length).toBeGreaterThan(0);
      expect(entry.vidPids.length).toBeGreaterThan(0);
      expect(entry.connectionModes.length).toBeGreaterThan(0);
      expect(entry.protocolSummary.length).toBeGreaterThan(0);
      expect(entry.safety.length).toBeGreaterThan(0);
      expect(['Hardware verified', 'Protocol reference — capture pending', 'Fallback only']).toContain(
        entry.evidence,
      );
    }
  });

  it('documents DualSense and all Ultimate 2 Wireless identities', () => {
    const dualsense = getCatalogEntry('sony-dualsense');
    expect(dualsense?.vidPids).toContain('054C:0CE6');
    expect(dualsense?.telemetry.length).toBeGreaterThan(0);
    expect(dualsense?.preview.length).toBeGreaterThan(0);
    expect(dualsense?.write).toHaveLength(0);

    const ultimate = getCatalogEntry('8bitdo-u2-wireless');
    expect(ultimate?.vidPids).toEqual(['2DC8:6012', '2DC8:310B', '2DC8:6013']);
    expect(ultimate?.protocolSummary).toContain('6012');
    expect(ultimate?.limitations.join(' ')).toContain('G1');
    expect(ultimate?.write.length).toBeGreaterThan(0);
  });

  it('returns null for unknown drivers', () => {
    expect(getCatalogEntry('missing')).toBeNull();
  });
});
