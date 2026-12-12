/**
 * TypeScript declarations for the settings functions (settings.js, EL-003), so a host can import them on their own
 * without the validator and its schemas.
 */

import type { Condition, SettingsDeclaration } from './types.js';

/** Why the settings functions changed a value. A reason keeps its meaning once published. */
export type FindingReason = 'clamped' | 'replaced' | 'coerced' | 'filled';

/** One change the settings functions made: the parameter, why, and the value before and after. */
export interface SettingsFinding {
  readonly param: string;
  readonly reason: FindingReason;
  readonly from: unknown;
  readonly to: unknown;
}

export declare const FINDING_REASONS: ReadonlyArray<FindingReason>;

/** Whether a condition holds for these resolved values. */
export declare function evaluateCondition(condition: Condition, values: Record<string, unknown>): boolean;

/** Which controls show and which are enabled; visibility chains through visibleWhen. */
export declare function fieldStates(
  settings: SettingsDeclaration,
  values: Record<string, unknown>,
): Record<string, { visible: boolean; enabled: boolean }>;

/** A saved record brought up to the declaration's settings version; a newer record comes back unchanged. */
export declare function migrateSettings(
  settings: SettingsDeclaration,
  record: { settingsVersion?: number; config?: Record<string, unknown> },
): { config: Record<string, unknown>; settingsVersion: number; newer: boolean; steps: number };

/** Declared defaults overlaid by saved values, each made to fit; unknown ids kept apart; actions left out. */
export declare function resolveSettings(
  settings: SettingsDeclaration,
  config: Record<string, unknown> | unknown,
): { values: Record<string, unknown>; unknown: Record<string, unknown>; findings: SettingsFinding[] };

/** A record cleaned for saving: values made to fit, unknown ids kept, the 16 KB cap checked. */
export declare function validateValues(
  settings: SettingsDeclaration,
  config: Record<string, unknown> | unknown,
): { ok: boolean; config: Record<string, unknown>; findings: SettingsFinding[]; oversized: boolean; bytes: number };

/** The decimals the given numbers need, at most 12, so a 0.1 step reads 1.7. */
export declare function decimalsOf(...numbers: number[]): number;

/**
 * The opacities a layer keeps for single presets (`presetOpacity`, beside `config`), cleaned for saving: qualified preset id
 * to a whole number from 0 to 100. `ok` is false only when it names more than 500 presets.
 */
export declare function cleanPresetOpacity(
  saved: Record<string, unknown> | unknown,
): { ok: boolean; presetOpacity: Record<string, number>; findings: SettingsFinding[]; tooMany: boolean };
