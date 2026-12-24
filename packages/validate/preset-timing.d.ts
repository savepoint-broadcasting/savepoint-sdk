/**
 * TypeScript declarations for a layer's staged presets and their timing (preset-timing.js, SDK 0.12.0), so a host can
 * import them on their own without the validator and its schemas.
 */

import type { SettingsFinding } from './settings.js';
import type { SettingsDeclaration } from './types.js';

/** When a layer's staged presets change on a track layout: a host field of the layer's record, beside `config`. */
export interface PresetTiming {
  /**
   * One equal turn each of the time the layer is shown; a change every `everySeconds`, going round until it is over; or one
   * turn each, as long as its share in `lengths`.
   */
  change: 'spread' | 'interval' | 'custom';
  everySeconds: number;
  order: 'staged' | 'shuffled';
  transition: 'blend' | 'cut';
  blendSeconds: number;
  /**
   * How long each preset plays against the others, by preset id; together they fill the time the layer is shown. Absent
   * until a length has been set. A preset staged more than once has a list, one for each time it stands in the staged order,
   * with null where it has none.
   */
  lengths?: Record<string, number | Array<number | null>>;
}

/** The timing a newly staged layer starts with. */
export declare function defaultPresetTiming(): PresetTiming;

/** A layer's `presetTiming`, whole and within its limits; null for a layer without one. */
export declare function cleanPresetTiming(saved: unknown): { presetTiming: PresetTiming | null; findings: SettingsFinding[] };

/** A layer's staged presets: well-formed ids, in order; a preset may stand in the list more than once. `ok` is false only past STAGED_MAX_PRESETS. */
export declare function cleanStagedPresets(
  saved: unknown,
): { ok: boolean; presets: string[]; findings: SettingsFinding[]; tooMany: boolean };

/** The length of each staged preset, in the staged order; undefined where it has none. */
export declare function stagedLengths(lengths: PresetTiming['lengths'], presets: readonly string[]): Array<number | undefined>;

/** `lengths` for presets staged in this order with these lengths; null when none has one. */
export declare function lengthsByPreset(
  presets: readonly string[],
  own: ReadonlyArray<number | null | undefined>,
): NonNullable<PresetTiming['lengths']> | null;

/**
 * When each turn of `count` staged presets starts, in seconds of the track: the first as the layer appears (`shown.from`),
 * then each change, over the time the layer is shown. `lengths`, for `custom`, are the presets' own in the order they play.
 */
export declare function presetTurns(
  timing: Pick<PresetTiming, 'change' | 'everySeconds'>,
  count: number,
  shown: { from: number; to: number },
  lengths?: ReadonlyArray<number | undefined>,
): number[];

/** The id of the parameter an element keeps its staged presets in, or null when it declares no list of presets. */
export declare function stagedParameter(settings: SettingsDeclaration | null | undefined): string | null;
