/**
 * TypeScript declarations for the second deck of a layer's staged presets (preset-pairs.js, SDK 0.13.0), so a host can
 * import them on their own without the validator and its schemas.
 */

import type { SettingsFinding } from './settings.js';

/** How a pair of presets divides the picture. */
export type PairPattern =
  | 'uniform' | 'wipe' | 'plasma' | 'circle' | 'plasma-2' | 'plasma-3' | 'square' | 'triangle' | 'star' | 'rings'
  | 'spiral' | 'spiral-2' | 'spiral-3' | 'horizontal' | 'vertical' | 'curtain' | 'stripes' | 'arrow' | 'corner' | 'patches';

/** The partners of a layer's staged presets: a host field of the layer's record, beside `config`. */
export interface PresetPairs {
  /**
   * Each preset's partner, by preset id. A preset staged more than once has a list, one for each time it stands in the
   * staged order, with null where it has none.
   */
  second: Record<string, string | Array<string | null>>;
  pattern: PairPattern;
  /** How much of the partner shows, from 0 to 1. */
  mix: number;
  /** What moves the mix while the layer plays live; absent when the person does. */
  moves?: 'bass' | 'sway';
}

/** A layer's `presetPairs`, whole and within its limits; null when no preset has a partner. */
export declare function cleanPresetPairs(saved: unknown): { presetPairs: PresetPairs | null; findings: SettingsFinding[] };

/** The partner of each staged preset, in the staged order; undefined where it has none. */
export declare function stagedSeconds(second: PresetPairs['second'] | undefined, presets: readonly string[]): Array<string | undefined>;

/** `second` for presets staged in this order with these partners; null when none has one. */
export declare function secondsByPreset(
  presets: readonly string[],
  own: ReadonlyArray<string | null | undefined>,
): PresetPairs['second'] | null;
