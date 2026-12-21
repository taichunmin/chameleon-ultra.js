# `Emu` infix marks the emulator side

Members that act on emulator state were named inconsistently: within the Ultralight group a getter carried the `Emu` infix while its own setter did not, and the detection and magic-mode members carried none at all. Since a large batch of new `mfu*` members was about to be added, we settled the rule first: **every member acting on emulator state carries `Emu`, and every member acting on a physical tag does not.** Existing names that break the rule are renamed, with the old name kept as a `@deprecated` alias.

This deliberately unifies *towards* the infix rather than away from it, even though the MIFARE Classic group currently reads the other way round — a name should say which of the two sides it touches, because for this device almost every concept exists on both. The rule is repo-wide, not Ultralight-local; bringing the MIFARE Classic group in line is its own change, because it touches demo pages and tests as well as the class.

## Consequences

- Renaming a published member is a breaking change, so a rename always ships together with an alias under the old name marked `@deprecated`; the alias is removed no earlier than the next major. This is the repo's first use of `@deprecated`.
- Until the MIFARE Classic group is converted, the two groups read differently. That is a known, temporary inconsistency and not an oversight — see the follow-up issue rather than "fixing" one group to match the other.
