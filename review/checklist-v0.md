# Review checklist v0

The checks every element package goes through before SavePoint lists or ships it. They apply to vendor packages and to
SavePoint's own, bundled ones alike. Review depth follows the package's runtime tier:

- **Tier 0:** assets (images, sounds, music).
- **Tier 1:** data run by an engine SavePoint ships (presets, shaders in a supported format).
- **Tier 2:** native code from a partner with a partner agreement. Not open yet.

**Applying it.** A reviewer runs the automated checks, then works through every line for the package's tier. Each line
gets a result and a note in the package's review record (`record.schema.json`):

| Result | Means |
|---|---|
| `pass` | The check was made and the package meets it |
| `fail` | The check was made and the package does not meet it; the note says what to change |
| `not-applicable` | The line does not apply to this tier or this package; the note says why |
| `pending` | The check cannot be made yet; the note says what it waits for |

A package is approved only when every line that applies reads `pass`. `fail` means the reviewer asks for changes or
rejects the package. `pending` means it waits.

**Automated means the SDK runs it.** `validatePackage()` reports failures by kind, and `checkNames()` reports blocked
and flagged names. The kinds named below are the ones a line rests on; every failure blocks approval, whichever line
it falls under.

## The lines

| Line | Check | How | Tiers | Rests on |
|---|---|---|---|---|
| C1 | **The manifest is valid:** the SDK range, a lower-case reverse-DNS package id under the publisher's namespace, the element id prefix, kind, surfaces, runtime tier, requirements, settings version, `state`, engines as `name@major` | Automated | 0, 1, 2 | `validateManifest()`: the `field-*`, `sdk-*`, `namespace-reserved`, `publisher-mismatch`, `element-id-*`, `engine-*`, `kind-*`, `runtime-*`, `state-not-allowed` and `requires-mismatch` kinds |
| C2 | **The file inventory:** every file is named by the manifest, nothing undeclared, each file of an allowed type for its role, content matching its extension, and each file's SHA-256 recorded | Automated | 0, 1, 2 | `file-not-listed`, `file-missing`, `file-type-refused`, `file-extension-not-allowed`, `file-content-mismatch`, `file-not-regular`, `path-*`; the hashes go in the record's `files` |
| C3 | **Size limits,** per file, per preset, per image and per package | Automated | 0, 1, 2 | `file-too-large`, `preset-too-large`, `image-too-large`, `icon-size`, `package-too-large`, `package-too-many-files` |
| C4 | **Names:** no reserved name outside the reserved publisher; every flagged name read in context by a person | Automated, then a person | 0, 1, 2 | `checkNames()`: `blocked` must be empty; each `flagged` entry gets a sentence in the note |
| C5 | **Rights fields are complete:** attribution, notices and what they apply to, the terms, the entitlement source, and for presets each one's licence record | Automated (gaps are refused) | 0, 1, 2 | `attribution-text-missing`, `notice-applies-unmatched`, `entitlement-fields`, `fulfilment-source`, `preset-licence-fields`, `preset-not-redistributable` |
| C6 | **The format runs only in the declared first-party engine mode.** For `butterchurn-eel`, every preset carries EEL source and no JavaScript, so it loads in the engine's WebAssembly-only mode | Automated | 1 | `preset-format-invalid`, `preset-javascript`, `kind-format-mismatch`, `renders-mismatch` |
| C7 | **Rights evidence read by a person:** the licences, grants and permissions the rights fields point to exist and say what the fields claim | A person | 0, 1, 2 | The record's `evidence` lists each document read |
| C8 | **A test run on both reference installs:** the browser studio and the desktop app, each with the package added, used and saved | A person | 0, 1, 2 | The note names the installs and what was tried |
| C9 | **Performance against the frame budget:** the frame cost measured and the cost class recorded | Measured | 0, 1, 2 | The note gives the figures and where they were taken |
| C10 | **Compute claims tested below the minimum:** on a machine that lacks a stated requirement, the package says so plainly instead of failing | A person | 0, 1, 2 | The note names the machine or browser used |
| C11 | **Publisher signature, malware scan, secret scan and a clean-machine run** | Automated and a person | 2 | Not open in v0 |
| C12 | **Sidecar behaviour:** environment, network, files written, stopping, and nothing left running | A person | 2 | Not open in v0 |

## Notes for reviewers

- **Presets that need features the engine lacks are left out, not hidden.** The record says how many presets were
  submitted, how many passed, and why each excluded one failed. The reviewer checks that exclusions are recorded, not
  that they are few.
- **A watermark the host draws cannot be removed by package data.** Where a package declares one, C7's note says who
  agreed to it and what removes it (the store's `watermark_off` entitlement).
- **A re-run** of the automated checks follows any update to the validator or to the names list. The record names
  the SDK version and the names list version it ran with.
- **First-party packages take the same lines.** A package that ships inside SavePoint is reviewed by the repository's
  own review, and keeps its record beside it.
