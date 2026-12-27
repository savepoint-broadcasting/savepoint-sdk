/**
 * TypeScript declarations for the second deck of a layer's staged presets (preset-pairs.js, SDK 0.13.0), so a host can
 * import them on their own without the validator and its schemas.
 */

import type { SettingsFinding } from './settings.js';

/**
 * The partners of a layer's staged presets: a host field of the layer's record, beside `config`. `second` and `mix` go by
 * preset id; a preset staged more than once has a list, one for each time it stands in the staged order, with null where it
 * has none.
 */
export interface PresetPairs {
  /** Each preset's partner. */
  second: Record<string, string | Array<string | null>>;
  /** How much of its partner a preset shows, from 0 to 1, where that is not half. */
  mix?: Record<string, number | Array<number | null>>;
  /** What moves the mix while the layer plays live; absent when the person does. */
  moves?: 'bass' | 'sway';
}

/** A layer's `presetPairs`, whole and within its limits; null when no preset has a partner. */
export declare function cleanPresetPairs(saved: unknown): { presetPairs: PresetPairs | null; findings: SettingsFinding[] };

/** The partner of each staged preset, in the staged order; undefined where it has none. */
export declare function stagedSeconds(second: PresetPairs['second'] | undefined, presets: readonly string[]): Array<string | undefined>;

/** How much of its partner each staged preset shows, in the staged order; undefined where it has none. */
export declare function stagedMixes(pairs: PresetPairs | null | undefined, presets: readonly string[]): Array<number | undefined>;

/** `second` for presets staged in this order with these partners; null when none has one. */
export declare function secondsByPreset(
  presets: readonly string[],
  own: ReadonlyArray<string | null | undefined>,
): PresetPairs['second'] | null;

/** `mix` for presets staged in this order with these mixes; null when every pair shows half of each. */
export declare function mixesByPreset(
  presets: readonly string[],
  own: ReadonlyArray<number | null | undefined>,
): NonNullable<PresetPairs['mix']> | null;
