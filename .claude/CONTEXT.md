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
