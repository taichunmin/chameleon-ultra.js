---
paths:
  - "src/**/*.ts"
---

# Firmware: RfidResearchGroup/ChameleonUltra

The firmware is the source of truth for the wire protocol; a protocol change there needs a matching change here. Look it up on GitHub instead of guessing:

- `firmware/application/src/data_cmd.h` — command IDs, 1:1 with `Cmd` (`DATA_CMD_` prefix stripped). Confirm a command is implemented, not just reserved.
- `firmware/application/src/app_cmd.c` — payload handling per command.
- `firmware/application/src/app_status.h` — status codes behind `UltraResCode`.
- Bump `VERSION_SUPPORTED` only after checking against a real firmware release.
- `docs/protocol.md` links in old comments are dead; see `chameleon-docs.md`.
