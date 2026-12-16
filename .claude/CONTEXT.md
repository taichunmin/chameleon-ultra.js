# chameleon-ultra.js

SDK for driving a ChameleonUltra / ChameleonLite device over its binary command protocol.

## Language

### Device settings

**Device Settings**:
Persistent device-wide configuration (animation, button actions, BLE pairing, sleep timeout, long press threshold) that only survives a reboot after being saved.
_Avoid_: Config, preferences

**Sleep Timeout**:
How many seconds the device stays awake after being woken by a button press before deep sleeping; not applied when woken by an RF field.
_Avoid_: Wake timeout, idle timeout

**Long Press Threshold**:
How many milliseconds a button must be held to count as a long press instead of a short press.
_Avoid_: Long press duration

### Battery

**Battery Condition**:
A coarse five-level rating (Critical, Low, Fair, Good, Excellent) of the battery's remaining charge, derived by the firmware from the battery level.
_Avoid_: Battery health (it does not measure cell wear)

### LF tags

**Raw Frame**:
The complete bit frame an LF tag transmits, including preamble and checksum; cloned or emulated bit-for-bit.
_Avoid_: Card data, raw8, id

**Tag ID**:
The bytes identifying an LF tag that the firmware wraps into a Raw Frame itself; not the full frame.
_Avoid_: UID, raw

**Card Number**:
The number decoded from a Tag ID or Raw Frame, named `cn` in the SDK. Mainly meant for humans to read. Not always reversible: Jablotron has several Tag IDs per Card Number, so it is decode-only.
_Avoid_: id, raw

**ioProx Fields**:
The version, facility code and card number of an ioProx tag; together they determine a canonical Raw Frame, which may differ bit-for-bit from the Raw Frame read off a real card.
_Avoid_: Params, card number (when meaning all three)

### EMV

**EMV Dump**:
The saved result of reading an EMV contactless card, in the Proxmark3 `emv scan` JSON layout: card identity (UID, ATQA, SAK, ATS) plus the PPSE, application FCI, GPO and record TLVs. The source of truth for both display and emulation.
_Avoid_: Card dump, scan result, EMV JSON

**Application**:
One payment application on an EMV card, identified by its AID and listed in the card's PPSE; a card may carry several. An EMV Dump holds exactly one Application, so reading every Application yields one EMV Dump each.
_Avoid_: App, kernel

**Terminal Data**:
The values a reader supplies when the card's PDOL asks for them (TTQ, country code, currency, amount, date, unpredictable number) to get a GPO response.
_Avoid_: PDOL data, terminal params

**Static Response**:
A command-prefix-to-response pair loaded into an ISO14443-4 emulation slot; the device answers any matching APDU on its own, without the host. Built from an EMV Dump for emulation.
_Avoid_: APDU pair, canned response

### Connection

**Adapter**:
The one plugin that gives a ChameleonUltra its transport (Web Bluetooth, Web Serial, a Node serial port, or a mock); exactly one per instance.
_Avoid_: Driver, transport plugin

**Unexpected Disconnect**:
A disconnect the Adapter detects from the transport (cable pulled, device rebooted, BLE link lost) rather than one the SDK or user asked for; only this kind is reported as an error.
_Avoid_: Port lost, disconnect error

### MIFARE Ultralight / NTAG

**Dump**:
The raw page bytes of an Ultralight/NTAG tag and nothing else — exactly *physical page count* × 4 bytes, whichever side it came from. Version, signature, counters, and anything a chip keeps outside its page range are never part of a dump; each is its own named field.
_Avoid_: memory, image, tag data

**Body**:
The parameter and field name a dump is always carried under.
_Avoid_: data, buf, dump (as a parameter name), pages

**Page**:
The 4-byte addressable unit of an Ultralight/NTAG tag.
_Avoid_: block — that is MIFARE Classic's unit

**Blank dump**:
A dump of a tag that has never been personalised. Nothing about it is empty: it has a valid UID and check bytes, and every page the product ships non-zero — for an NTAG that includes a Capability Container and an NDEF TLV, for an Ultralight C a 3DES key. "Blank" the way an unwritten sheet of paper is, which is also how the wider RFID ecosystem says it.
_Avoid_: empty dump — `mf1GenEmptyDump` used it before this was resolved and survives as a deprecated alias; virgin dump

**Delivery state**:
What a page holds on a chip that has come from the factory and been written to by nobody. The authority is the product's datasheet, never our firmware's factory reset, which differs from it in places.
_Avoid_: factory state, initial state, default content

**Check byte**:
The byte a reader verifies a UID cascade level against, `BCC0` in page 0 and `BCC1` in page 2. Always computed from the UID it belongs to: an input's own check byte is never carried over, and no caller is ever asked for one.
_Avoid_: taking a check byte from outside rather than computing it — a wrong one leaves the tag unselectable, which is the very failure the byte exists to catch. `bcc` is fine as a name for how the **reader** treats the byte a tag answers, since that names a mode rather than a value

**Capability Container**:
Page 3 of an NFC Forum Type 2 Tag, declaring the size and access conditions of its NDEF data area. `cc` is its accepted short form in member and parameter names. Only the NTAG family ships one; the MIFARE Ultralight family ships page 3 as a blank OTP area. On its own it does not make a tag NDEF-formatted — a reader wants an NDEF message TLV behind it.
_Avoid_: OTP page — that is what page 3 is on a product with no container

**Configuration pages**:
The four-page block holding `MIRROR`/`MOD` and `AUTH0`, `ACCESS`, the PWD page and the PACK page. Ultralight EV1 and NTAG have one; the two original Ultralight types do not, and Ultralight C instead keeps `AUTH0`, `AUTH1` and its 3DES key in pages of their own — a second, smaller field set with a codec pair of its own, never a tag type the configuration-page codec accepts.
_Avoid_: config area, settings pages

**Lock bytes**:
The bytes saying which pages a reader can no longer write. Three shapes, and a product has one or two of them: the **static lock bytes** in page 2, covering pages `0x03` to `0x0F` on every product; the **dynamic lock bytes** in the page below the first configuration page, covering everything above at a per-product granularity; and Ultralight C's **additional lock bytes** in page `0x28`, which are neither. Say which of the three is meant.
_Avoid_: lock bits — that names the individual bits inside them, not the bytes

**Block-locking bit**:
A bit of the lock bytes that freezes other lock bits rather than locking a page. Setting one makes a page's lock bit permanent in whichever state it is already in; it never makes the page read-only by itself, which is the trap. The firmware's own write check conflates the two in places, so read the datasheet, not it.
_Avoid_: BL bit — spell it out in prose; `BL` only as the datasheet's own field name

**Read-only map**:
What the lock bytes decode to: one boolean per page, indexed by page number, `true` where the page can no longer be written. Pages `0x00` to `0x02` are always read-only; the configuration pages never are, because what protects them is `AUTH0` and `CFGLCK` rather than a lock bit.
_Avoid_: returning a list of locked page numbers instead — a map is what a UI marking rows wants, and it is what "per-page" means

**Finding**:
One thing wrong, permanent or not what it looks like in a dump, as the dump checker reports it: a stable code, a level of error or warning, a message for a human, and the page it points at where it points at one. A report is a list of findings and an empty list means nothing was found. A finding never refuses anything — deciding one is disqualifying belongs to the caller, in front of a confirmation the user sees.
_Avoid_: error, issue, problem, violation — a finding is not necessarily any of those, and "error" is already one of its two levels

**Write group**:
One of the four sets a product's pages fall into when writing a physical tag: the **UID pages**, the **one-way pages** (page 3 and every page a write cannot be taken back from), the **configuration pages**, and **ordinary user memory** — everything the other three do not claim, and the only one a write touches without being asked. The first three are opt-in per group, never per page.
_Avoid_: protected pages, special pages — neither says which of the three, and "protected" is what `AUTH0` does

**Write plan**:
What a physical-tag write will do, decided before any of it happens: the pages to write and the exact bytes for each, plus what a selected group asked for that could not be planned and why. A caller executes one and adds nothing of its own. See `.claude/adr/0007-mfu-write-plan-page-2-straddle.md`.

**Straddle**:
That page 2 is in two write groups at once — the second check byte and the internal byte belong to the UID, the static lock bytes do not — while a write is a whole page.

**Verify**:
Reading a physical tag and comparing every page of it against the dump, writing nothing. The two words divide the labour and are never swapped: **verify** names the operation and is what a control is labelled, **compare** is what it does to a page. It is deliberately not the tail of a write — it answers "is this tag the same as my dump?" about a tag nobody just wrote, so it covers the whole dump rather than the pages a **write plan** would touch.
_Avoid_: check, validate, diff — "check" belongs to the dump checker and produces **findings** about a dump alone, and the other two say nothing about a tag

**Out of reach**:
The umbrella for a page a comparison can hold nothing against, which is never the same as a page that differs. Two kinds fall under it and they are named apart, because only one of them is unread: a page the tag would not answer for is **unread**, and a **PWD page** or **PACK page** was read but answered as zeros however it was written.
_Avoid_: missing, skipped, mismatch — the first two say nothing about why, and a page nothing could be concluded about is the opposite of a mismatch

**Pack**:
The two bytes a tag answers a successful `PWD_AUTH` with. `pack` in code, alongside `key`. Named after the field the datasheets and every other tool call it, because a reader who knows the tag does not recognise anything else.
_Avoid_: key acknowledge, keyAck — tried first and reversed: it read as a description of the value rather than a name for it

**Emulator page count**:
How many pages the device's emulator actually holds for a given `TagType`. The authority is the device itself, asked at runtime — never a static table, because a firmware release can change it. It does **not** determine a dump's length: where it falls short of the physical page count, writing truncates to it and reading zero-pads up from it.
_Avoid_: total pages — that is a firmware-internal number that includes counter/version/signature storage and is never exchanged

**Physical page count**:
How many pages a real chip has according to its datasheet. Determines a dump's length, on both sides — an emulator-side dump is the same length as a physical-side one for the same product. Answered by a static table under either key space, `TagType` or `NxpMfuType`.

**Dump file format**:
One of the five things a dump file on disk can be, named by `MfuDumpFormat`: the official CLI's hex text, a Flipper Zero `.nfc` file, proxmark3's binary dump, proxmark3's JSON dump, and **raw** — the page data with nothing in front of it. Four have a codec pair each; raw has none, because a dump already is that, so it exists only as something detection can conclude. Which one a file is comes from its content, never its extension. A file that is a whole dump in more than one of them is imported as one and reports the rest, the way an ambiguous page count reports every possible tag type.
_Avoid_: file type, dump type — "type" is the tag's

**Tag Info**:
The fields a tag keeps outside its page range, each behind its own command rather than a page read: ATQA, SAK, `GET_VERSION` bytes, `READ_SIG` signature, and the one-way counters with their tearing flags. They travel with a dump inside a dump file, but never inside a dump — which is why a UI shows them beside one rather than in it. Collective term only; each field keeps its own name.
_Avoid_: metadata, header, card info — the first two describe where a file puts them, which is not what they are

**Partial dump**:
A dump whose trailing pages are not real data — either because reading a physical tag stopped at the first page it refused, or because the emulator holds fewer pages than the product has and the remainder was zero-padded. Always a prefix — never a dump with a hole in the middle — so how much of it is real is a single page count, not a per-page map.

**Emulator side / physical side**:
The two things every MFU concept exists on: state our device emulates in a slot, versus a real chip on the antenna. `Emu` in a member name marks the emulator side; its absence means the physical side.

**Emu data**:
The complete emulator-side state of one slot: its dump plus anti-collision data, `GET_VERSION` bytes, `READ_SIG` signature, one-way counters, tearing flags and emulator settings.

**Tag feature**:
Which of version, signature and counters a given tag type has at all. Distinct from whether we happen to know their values: a type that has no signature is not the same as a signature we failed to read.

**Counter address**:
The number a reader uses to address a one-way counter, which is not the counter's storage position — NTAG213/215/216 expose their single counter at address 2, and NTAG210/212 expose none.
_Avoid_: counter index, counter number

**Tearing flag**:
What a tag answers `CHECK_TEARING_EVENT` with for one counter address — `0xBD` when no tearing event happened. `tearing` in code, beside the `counter` it belongs to. A dump file carries the byte as it came rather than a decoded boolean, because a file leaves `0x00` behind for a counter nobody asked about and a boolean cannot tell that from a tearing event; the emulator side reports a boolean instead, because there a device answers rather than a file — though the boolean it answers with is not this flag on current firmware.
_Avoid_: tear, anti-tearing — as names for this byte

**Key**:
A value presented to a tag to authenticate — 4 bytes for an Ultralight/NTAG `PWD_AUTH`, 6 for a MIFARE Classic sector, 16 for Ultralight-C 3DES. Always the word used in code.
_Avoid_: password, PWD, pwd — as names for the value being sent

**PWD page / PACK page**:
The pages of a tag where its own key and pack are stored. The pages are what "PWD page" and "PACK page" name; the values in them are the **Key** and the **Pack**.

**Magic mode**:
An emulator setting that lets a reader rewrite the emulated UID and freely write CC and counters. A property of a slot on our device.
_Avoid_: magic tag, magic — reserve those for the physical tag below

**Magic tag**:
A third-party physical Ultralight/NTAG whose UID pages are writable. A property of someone else's tag, unrelated to Magic mode.

**Tag type**:
`TagType` names a type the device can emulate; `NxpMfuType` names a physical product that was identified on the antenna. They are different vocabularies and only partially overlap.
_Avoid_: using "tag type" without saying which of the two is meant
