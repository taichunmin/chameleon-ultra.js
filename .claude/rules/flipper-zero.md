---
paths:
  - "src/**/*.ts"
  - "pug/**/*"
---

# Reference: flipperdevices/flipperzero-firmware

Read it on GitHub; its NFC stack has been rewritten before, so search for the concept. Authoritative only about its own formats, never about our device.

- Many users own one: weigh import and export both ways, and record in the issue/PR what interoperates.
- `.nfc` files are versioned `Key: value` text with comments: skip comments, don't rely on key order, and check byte order, number base and how the tag type is recorded per version.
- Its product list and our `TagType` differ both ways: map explicitly and refuse what's unmapped, never guess by size.
- Its blank-tag generator is the reference for "a valid empty tag of type X".
