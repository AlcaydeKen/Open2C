/** Pure export builder and import parser for profile JSON files. */
import { cloneCurve } from './curves';
import {
  MAX_IMPORT_PROFILES,
  PROFILE_EXPORT_FORMAT,
  PROFILE_EXPORT_VERSION,
  ProfileExportFileSchema,
  type Profile,
  type ProfileExportFile,
} from './schemas';

export const MAX_IMPORT_BYTES = 256 * 1024;

export type ProfileImportResult =
  | { ok: true; profiles: Profile[] }
  | { ok: false; error: string };

export function buildProfileExportFile(
  profiles: readonly Profile[],
  now = new Date(),
): ProfileExportFile {
  return ProfileExportFileSchema.parse({
    format: PROFILE_EXPORT_FORMAT,
    version: PROFILE_EXPORT_VERSION,
    exportedAt: now.toISOString(),
    profiles: profiles.map((profile) => ({
      id: profile.id,
      name: profile.name,
      curve: cloneCurve(profile.curve),
      ...(profile.remap && profile.remap.length > 0
        ? { remap: profile.remap.map((entry) => ({ ...entry })) }
        : {}),
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    })),
  });
}

export function buildProfileExportJson(profiles: readonly Profile[], now = new Date()): string {
  return JSON.stringify(buildProfileExportFile(profiles, now), null, 2);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseProfileImport(text: string): ProfileImportResult {
  const byteLength = new TextEncoder().encode(text).byteLength;
  if (byteLength > MAX_IMPORT_BYTES) {
    return { ok: false, error: 'File is too large. The maximum size is 256 KB.' };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Invalid JSON file. Check that the file is valid JSON.' };
  }

  if (!isRecord(raw)) {
    return { ok: false, error: 'Invalid profile file. Expected a JSON object.' };
  }
  if (raw.format !== PROFILE_EXPORT_FORMAT) {
    return {
      ok: false,
      error: `Unsupported file format. Expected format "${PROFILE_EXPORT_FORMAT}".`,
    };
  }
  if (raw.version !== PROFILE_EXPORT_VERSION) {
    return {
      ok: false,
      error: `Unsupported file version. Expected version ${PROFILE_EXPORT_VERSION}.`,
    };
  }
  if (!Array.isArray(raw.profiles)) {
    return { ok: false, error: 'Invalid profile file. The profiles field must be a list.' };
  }
  if (raw.profiles.length > MAX_IMPORT_PROFILES) {
    return {
      ok: false,
      error: `Too many profiles. Import ${MAX_IMPORT_PROFILES} profiles or fewer.`,
    };
  }

  const parsed = ProfileExportFileSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path ?? [];
    const isProfileIssue = path[0] === 'profiles' && typeof path[1] === 'number';
    const field = (isProfileIssue ? path.slice(2) : path).join('.');
    const message = issue?.message ?? 'Invalid field.';
    if (isProfileIssue) {
      return {
        ok: false,
        error: `Profile ${(path[1] as number) + 1} is not valid${field ? ` (${field})` : ''}: ${message}`,
      };
    }
    return {
      ok: false,
      error: `Invalid profile file${field ? ` (${field})` : ''}: ${message}`,
    };
  }

  return { ok: true, profiles: parsed.data.profiles };
}
