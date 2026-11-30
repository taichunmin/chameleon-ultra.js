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
