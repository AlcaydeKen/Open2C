import { DeviceManifestSchema, type DeviceManifest } from '../../domain/manifests';
import u2cJson from './builtin/8bitdo-u2c.json';
import dualsenseJson from './builtin/sony-dualsense.json';
import u2WirelessJson from './builtin/8bitdo-u2-wireless.json';
import universalJson from './builtin/universal-gamepad.json';

/** Built-in manifests ship with the app and are validated at load time. */
export const BUILTIN_MANIFESTS: readonly DeviceManifest[] = [
  DeviceManifestSchema.parse(u2cJson),
  DeviceManifestSchema.parse(dualsenseJson),
  DeviceManifestSchema.parse(u2WirelessJson),
  DeviceManifestSchema.parse(universalJson),
];

export const BUILTIN_MANIFEST_IDS: readonly string[] = BUILTIN_MANIFESTS.map(
  (manifest) => manifest.id,
);

export function isBuiltinManifestId(id: string): boolean {
  return BUILTIN_MANIFEST_IDS.includes(id);
}
