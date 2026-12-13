---
paths:
  - "src/**/*.ts"
  - "pug/**/*"
---

# Reference: official Python CLI

`software/script/` in RfidResearchGroup/ChameleonUltra on GitHub. Read it rather than recall it; it changes often.

- `chameleon_cmd.py` — one method per command (`get_app_version` ↔ `cmdGetAppVersion`); check here when a payload is unclear.
- `chameleon_cli_unit.py` — user-facing workflows (call order, validation, output); the reference for demo pages.
- `chameleon_enum.py` — mirrors `Cmd` and other enums.
