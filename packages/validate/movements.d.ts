/**
 * TypeScript declarations for settings that move by themselves (movements.js, SDK 0.14.0), so a host can import them on their
 * own without the validator and its schemas.
 */

import type { SettingsFinding } from './settings.js';
import type { SettingsDeclaration } from './types.js';

interface Ends { from: number; to: number }
/**
 * How one setting moves between two values: it wanders, changing its mind about every so many seconds; it follows a part of the
 * music, at once or taking `within` seconds each way (since SDK 0.15.0); or it goes round one of the host's curves.
 */
export type SettingMovement<Curve = object> =
  | (Ends & { wander: number; follows?: undefined; curve?: undefined })
  | (Ends & { follows: 'bass' | 'mids' | 'treble'; within?: number; wander?: undefined; curve?: undefined })
  | (Ends & { curve: Curve; wander?: undefined; follows?: undefined });

/** The settings of a layer that move, by id: a host field of the layer's record, beside `config`. */
export type SettingMovements<Curve = object> = Record<string, SettingMovement<Curve>>;

/** Whether a host may move this setting: a `float` with the `automatable` flag. */
export declare function canMove(parameter: { type: string; flags?: readonly string[] }): boolean;

/** A layer's `movements`, whole and within their limits; null when no setting moves. */
export declare function cleanMovements<Curve = object>(
  settings: Pick<SettingsDeclaration, 'parameters'>,
  saved: unknown,
  host?: { readCurve?: (curve: object) => Curve | null },
): { movements: SettingMovements<Curve> | null; findings: SettingsFinding[] };
