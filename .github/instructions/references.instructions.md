---
applyTo: "src/**/*.ts,pug/**"
excludeAgent: "cloud-agent"
---

# Third-party formats and the firmware mirror

These repos are authoritative only about their own formats, never about our device: the firmware RfidResearchGroup/ChameleonUltra wins.

## Firmware mirror (taichunmin/ChameleonUltra-releases)

- The DFU demo page and examples read firmware versions and files from the mirror's manifest at runtime; flag code that takes them from upstream releases instead.
- The manifest is an API: flag code that depends on a renamed or removed field.
- Releases are newest first, and the newest is usually an untagged prerelease dev build: flag a UI that shows it without a dev label.

## Proxmark3 (RfidResearchGroup/proxmark3)

- Its dump writer emits a binary form with a metadata header and a JSON form: flag a parser that confuses counts with indices in the header, or drops what the JSON carries beyond pages.
- Flag a key dictionary copied from it without a licence check noted in the PR.

## Flipper Zero (flipperdevices/flipperzero-firmware)

- `.nfc` files are versioned `Key: value` text with comments: flag a parser that doesn't skip comments, relies on key order, or ignores byte order, number base or how the file version records the tag type.
- Its product list and our `TagType` differ both ways: flag a mapping that guesses by size instead of refusing unmapped types.
