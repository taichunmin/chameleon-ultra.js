# The write plan is a pure function, and page 2 is composed from a read-back

`mfuDumpToWritePlan` takes a tag type, three group selections and a dump, and returns the pages to write with the bytes for each. It touches no device. **The page that executes it adds nothing of its own**, and **page 2 is composed from the tag rather than copied from the dump** whenever exactly one of the UID and one-way groups is selected.

Deciding what a physical-tag write touches is the one piece of the MFU demo page whose failure is both irreversible and invisible: a stale check byte breaks anti-collision and the tag stops answering a reader, with nothing on the page to catch it. This repo has no page test harness and deliberately duplicates page logic per page rather than sharing it, so logic that lives in a page cannot be tested at all. Moving the decision into the SDK puts it behind the test seam `mfuDumpToCfg` and its siblings already use, at the cost of no new seam.

The page-2 reading behind it: page 2 holds `BCC1` and the internal byte, which the UID derives, alongside the static lock bytes, which it does not ([MF0ICU2](https://www.nxp.com/docs/en/data-sheet/MF0ICU2.pdf) §7.5.1 and §7.5.2). A `WRITE` is a whole page. On an ordinary tag the hardware protects both halves in opposite directions — pages 0 to 2 are read-only, and lock bits are OR-ed in — but on a UID-changeable tag a page-2 write is a full overwrite ([proxmark3's magic card notes](https://github.com/RfidResearchGroup/proxmark3/blob/master/doc/magic_cards_notes.md)). A physical tag's magic status is not knowable before writing it, so the rule is applied uniformly rather than conditioned on a probe that could itself be wrong.

## Consequences

- **A page-2 write can need a device read the planner cannot do.** `tagPage2` is a parameter because the planner is pure; the caller reads page 2 off the tag first. With no usable read-back, page 2 is left out of the plan with `PAGE_2_NO_READ_BACK` — **never written from a guess**, because a guessed check byte is exactly the failure the whole exercise exists to prevent.
- **It reports and never throws**, like `mfuDumpToFindings` beside it. A bad tag type or body comes back as a skip with an empty plan. A planner bound to a live UI must not throw, and a caller that gets an empty plan writes nothing, which is the safe direction.
- **A selected group a product has no pages for is `GROUP_ABSENT`**, not silence. `MF0_ICU1` has no configuration pages; ticking that box has to be visibly a no-op rather than invisibly one.
- **Group membership is a per-product table lookup.** `MfuFirstCfgPageByTagType` and `MfuDynLockPagesPerBitByTagType` place the configuration pages and the dynamic lock bytes, so a product that keeps them elsewhere is grouped correctly without the planner knowing which product it is. Ultralight C is the exception those tables deliberately exclude (ADR-0005), and so is the one hardcoded branch.
- **Ordinary user memory is defined by subtraction** — every page no group claims. There is no fourth table to keep in step, and no page can end up in two groups or none.
- **Ultralight C's one-way counter in page `0x29` is in the one-way group**, though the parent spec's enumeration of that group did not name it. It is memory-mapped where every other product's counters sit outside the page range, and a `WRITE` to it **adds to** the counter rather than setting it. Leaving it in ordinary user memory would have made the default write — the one that is supposed to touch nothing irreversible — irreversible on that one product.

## Considered options

**Computing the plan in the demo page** was the obvious alternative and is where the rest of the page's logic lives. Rejected because the page is verified by the pug build, the linter and a human looking at the output, and that is not enough for a function whose wrong answer bricks a tag silently.

**Refusing to plan a dump with findings** was rejected for the reason ADR-0003 already gives: writing back a dump taken off a real tag — odd Capability Container, lock bits already set — is legitimate, and the planner is in no position to decide the caller is wrong. It does not call `mfuDumpToFindings` at all. Refusing belongs to the UI, in front of a confirmation.

**Splitting page 2 at the wire** is not available — the tag has no sub-page write — which is what makes the read-back necessary rather than merely convenient.

**Probing whether the tag is in magic mode** and skipping the read-back when it is not was rejected: the probe is itself a write on some tags, its result is not reliable across the magic variants that notes file catalogues, and the read-back it would save is one command.
