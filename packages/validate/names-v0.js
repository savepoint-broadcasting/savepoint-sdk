/**
 * @module names-v0
 * The blocked and reserved names list, version 0, for the review-time names check (names.js; checklist v0 line C4).
 *
 * Published beside the checklist as review/names/v0.json, and a test keeps the two identical. A list is never edited
 * once released: a change is a new version, a new module and a new file, so a review record can name the list it ran.
 *
 * - `reserved`: names only the reserved publisher may use. In anyone else's package they are blocked.
 * - `flagged`: names a person reads in context. A flag is not a refusal: "kick" is a drum as often as a platform.
 */

const freezeGroup = (group) => Object.freeze({ ...group, names: Object.freeze([...group.names]) });

export const NAMES_V0 = Object.freeze({
  version: 0,
  reserved: freezeGroup({
    publisher: 'fm.savepoint',
    why: 'SavePoint names are reserved for packages SavePoint itself ships.',
    names: ['SavePoint', 'Save Point', 'savepoint.fm', 'SavePoint Radio'],
  }),
  flagged: Object.freeze([
    freezeGroup({
      group: 'standing',
      why: 'A claim of standing, such as an endorsement, that a person must confirm before it is shown.',
      names: ['official', 'verified', 'approved', 'certified', 'endorsed'],
    }),
    freezeGroup({
      group: 'platform',
      why: 'A platform’s name: a person checks the package does not pass itself off as the platform’s own.',
      names: ['YouTube', 'Twitch', 'Discord', 'Kick', 'Mixcloud', 'Spotify', 'Substack', 'Facebook', 'Instagram', 'TikTok'],
    }),
  ]),
});
