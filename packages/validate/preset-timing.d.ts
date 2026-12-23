/**
 * TypeScript declarations for a layer's staged presets and their timing (preset-timing.js, SDK 0.12.0), so a host can
 * import them on their own without the validator and its schemas.
 */

import type { SettingsFinding } from './settings.js';
import type { SettingsDeclaration } from './types.js';

/** When a layer's staged presets change on a track layout: a host field of the layer's record, beside `config`. */
export interface PresetTiming {
  /** One equal turn each over the track, or a change every `everySeconds`, going round until the track ends. */
  change: 'spread' | 'interval';
  everySeconds: number;
  order: 'staged' | 'shuffled';
  transition: 'blend' | 'cut';
  blendSeconds: number;
}

/** The timing a newly staged layer starts with. */
export declare function defaultPresetTiming(): PresetTiming;

/** A layer's `presetTiming`, whole and within its limits; null for a layer without one. */
export declare function cleanPresetTiming(saved: unknown): { presetTiming: PresetTiming | null; findings: SettingsFinding[] };

/** A layer's staged presets: well-formed ids, each once, in order. `ok` is false only past STAGED_MAX_PRESETS. */
export declare function cleanStagedPresets(
  saved: unknown,
): { ok: boolean; presets: string[]; findings: SettingsFinding[]; tooMany: boolean };

/** The id of the parameter an element keeps its staged presets in, or null when it declares no list of presets. */
export declare function stagedParameter(settings: SettingsDeclaration | null | undefined): string | null;
