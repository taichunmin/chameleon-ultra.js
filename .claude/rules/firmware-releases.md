---
paths:
  - "src/**/*.ts"
  - "pug/**/*"
---

# Firmware mirror: taichunmin/ChameleonUltra-releases

First-party mirror of the firmware releases on GitHub Pages, so browsers can download firmware. Get the current firmware version and files from its manifest, not upstream.

- The DFU demo page and examples fetch the manifest at runtime: treat its fields as an API (add, don't rename or remove). It's ours, so extending it is fine.
- Releases are newest first; the newest is usually an untagged prerelease dev build. Develop and test against it; label it as dev in UIs.
