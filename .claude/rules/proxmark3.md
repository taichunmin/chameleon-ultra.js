---
paths:
  - "src/**/*.ts"
  - "pug/**/*"
---

# Reference: RfidResearchGroup/proxmark3

The Iceman fork on GitHub; read it rather than recall it. Authoritative only about its own formats and tag behaviour, never about our device (the firmware wins).

- Its `doc/` prose notes (magic-card catalogue, dump formats) are required reading before writing a UID.
- Its dumps are the ecosystem's lingua franca: weigh import and export both ways, and record in the issue/PR what interoperates.
- Its dump writer emits a binary form with a metadata header and a JSON form; check counts vs indices in the header and what the JSON carries beyond pages.
- Its dictionaries suit "well-known keys" UIs; check the licence before copying one.
