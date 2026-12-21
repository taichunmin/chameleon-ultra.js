import { type Buffer } from '@taichunmin/buffer'
import { type SetOptional } from 'type-fest'
import { type SerialPort as SerialPortPolyfill } from 'web-serial-polyfill'
import { type ChameleonUltra } from './ChameleonUltra'
import type CustomEventTarget from './CustomEventTarget'
import { type Hf14aAntiColl } from './mixin/Hf14a'
import { type Mf1EmuSettings } from './mixin/Mf1'
import { type HidProxFormat, type Mf1KeyType, type Mf1PrngType, type MfuDumpFindingCode, type MfuDumpFindingLevel, type MfuDumpFormat, type MfuMirrorMode, type MfuWritePlanSkipCode, type TagType } from './enums'

/** @inline @expand */
export interface AdapterInstallResp {
  isSupported: () => boolean
}

/** @inline @expand */
export interface BluetoothDataFilter<T = Buffer> {
  readonly dataPrefix?: T | undefined
  readonly mask?: T | undefined
}

/** @inline @expand */
export interface BluetoothLEScanFilter<T = Buffer> {
  readonly name?: string | undefined
  readonly namePrefix?: string | undefined
  readonly services?: BluetoothServiceUUID[] | undefined
  readonly manufacturerData?: Array<BluetoothManufacturerDataFilter<T>> | undefined
  readonly serviceData?: Array<BluetoothServiceDataFilter<T>> | undefined
}

/** @inline @expand */
export interface BluetoothManufacturerDataFilter<T = Buffer> extends BluetoothDataFilter<T> {
  companyIdentifier: number
}

/** @inline @expand */
export interface BluetoothServiceDataFilter<T = Buffer> extends BluetoothDataFilter<T> {
  service: BluetoothServiceUUID
}

/** @inline @expand */
export type BluetoothServiceUUID = number | string

/** @inline @expand */
export type DebugFilter = (namespace: string, formatter: any, ...args: [] | any[]) => boolean

/** @inline @expand */
export interface DfuImage {
  type: DfuImageType
  header: Buffer
  body: Buffer
}

/** @inline @expand */
export type DfuImageType = 'application' | 'softdevice' | 'bootloader' | 'softdevice_bootloader'

/** @inline @expand */
export type DfuManifest = Record<DfuImageType, { bin_file: string, dat_file: string }>

/** @inline @expand */
export interface EmvApduPair {
  /** The command APDU. */
  cmd: Buffer
  /** The response APDU, including SW1 SW2. */
  resp: Buffer
}

/** @inline @expand */
export interface EmvDumpSummary {
  /** AID in hex. */
  aid: string
  /** Application Preferred Name `9F12` or Application Label `50`. */
  label: string | null
  /** Primary Account Number from `5A` or Track 2 `57`. */
  pan: string | null
  /** Expiry date as `YYYY-MM`. */
  expiry: string | null
  /** Cardholder Name `5F20`. */
  cardholderName: string | null
}

/** @inline @expand */
export interface EmvDumpToJsonOpts {
  extract?: boolean
}

/** @inline @expand */
export interface EmvLoadToSlotResp {
  /** Static Responses written to the slot. */
  loaded: EmvStaticResponse[]
  /** Loaded Static Responses of 254 or 255 bytes, kept in RAM only and lost after reboot. */
  ramOnly: EmvStaticResponse[]
  /** Static Responses not written: `full` when the slot has no room left, `tooLong` when the response exceeds 255 bytes and would be truncated by firmware. */
  skipped: Array<EmvStaticResponse & { reason: 'full' | 'tooLong' }>
}

/** @inline @expand */
export interface EmvStaticResponse {
  /** A human-readable label, e.g. `GPO`. */
  label: string
  /** The command prefix to match, at most 16 bytes. */
  cmd: Buffer
  /** The response, including SW1 SW2. */
  resp: Buffer
}

/** @inline @expand */
export type EmvTagFormat = 'generic' | 'bitmask' | 'dol' | 'cvmList' | 'afl' | 'string' | 'numeric' | 'yymmdd' | 'cvr' | 'cid'

/** Terminal Data keyed by tag hex, e.g. `{ '9F66': Buffer.from('26000000', 'hex') }`. @inline @expand */
export type EmvTerminalData = Record<string, Buffer>

/** @inline @expand */
export interface EnumLike {
  [k: string]: string | number
  [nu: number]: string
}

/** @inline @expand */
export interface Hf14aAntiCollData {
  uid: Buffer
  atqa: Buffer
  sak: Buffer
  ats: Buffer
}

/** @inline @expand */
export interface Hf14aTagInfo {
  antiColl: Hf14aAntiColl
  nxpTypeBySak?: string
  prngType?: Mf1PrngType
}

/** @inline @expand */
export interface HidProxTag {
  /** The format of HID Prox tag. */
  format: HidProxFormat
  /** The facility code of HID Prox tag. */
  fc: number
  /** The card number of HID Prox tag. */
  cn: number
  /** The issue level of HID Prox tag. */
  il: number
  /** The OEM code of HID Prox tag. */
  oem: number
}

/** @inline @expand */
export interface Mf1DumpFromPm3JsonResp {
  atqa: Buffer
  ats: Buffer
  body: Buffer
  sak: Buffer
  sig: Buffer
  tagType: TagType
  uid: Buffer
}

/** @inline @expand */
export interface Mf1DumpToPm3JsonResp {
  blocks: Record<number, string>
  Card: { ATQA: string, ATS?: string, SAK: string, UID: string, SIGNATURE: string }
  Created: string
  FileType: string
}

/**
 * The named fields of the four configuration pages of a MIFARE Ultralight EV1 / NTAG, as {@link ChameleonUltra.mfuDumpToCfg} decodes them and {@link ChameleonUltra.mfuDumpFromCfg} writes them back.
 *
 * Every field is present for every tag type that has configuration pages, because every one of them has the bit — a product that ignores a bit still stores it. What each product actually does with it is in the datasheet, and {@link MfuMirrorMode} is where that differs most.
 *
 * What these pages hold that no field here names — the RFUI bits and the Virtual Card Type Identifier — is not decoded, and writing back leaves it exactly as it was.
 *
 * MIFARE Ultralight C has no such block and is not one of those tag types; {@link MfuTdesCfg} is its shape.
 * @inline @expand
 */
export interface MfuCfg {
  /** The first page `PWD_AUTH` is required to reach, `AUTH0`. Any value past the tag's last page disables password protection, which is what `0xFF` at delivery means. */
  auth0: number
  /** How many failed `PWD_AUTH` attempts the tag permits before it refuses to answer any more, `AUTHLIM`, `0` to `7`. `0` means unlimited. */
  authlim: number
  /** `CFGLCK`, whether the configuration pages are permanently write protected. Setting it is **irreversible**, and it takes effect from the next power cycle. */
  cfglck: boolean
  /** The `4 bytes` key in the PWD page. A real tag never reads it back — it answers all `0x00` — so what this holds depends on where the dump came from. */
  key: Buffer
  /** Which byte of the mirror page the mirror starts at, `MIRROR_BYTE`, `0` to `3`. */
  mirrorByte: number
  /** What the tag mirrors into its user memory, `MIRROR_CONF`. */
  mirrorMode: MfuMirrorMode
  /** The page the mirror starts in, `MIRROR_PAGE`. Only meaningful when `mirrorMode` is not {@link MfuMirrorMode.OFF | `OFF`}. */
  mirrorPage: number
  /** `NFC_CNT_EN`, whether the NFC counter counts `READ` commands and can be read back with `READ_CNT`. */
  nfcCntEn: boolean
  /** `NFC_CNT_PWD_PROT`, whether `READ_CNT` requires a successful `PWD_AUTH` first. */
  nfcCntPwdProt: boolean
  /** The `2 bytes` pack in the PACK page, which the tag answers a successful `PWD_AUTH` with. As with `key`, a real tag never reads it back. */
  pack: Buffer
  /** `PROT`: `false` protects only writing from page `auth0` on, `true` protects reading as well. */
  prot: boolean
  /** `STRG_MOD_EN`, whether the strong load modulation the NFC Forum calls for is enabled. */
  strgModEn: boolean
}

/**
 * The named fields MIFARE Ultralight C keeps in pages of their own, as {@link ChameleonUltra.mfuDumpToTdesCfg} decodes them and {@link ChameleonUltra.mfuDumpFromTdesCfg} writes them back.
 *
 * Three fields against the twelve of {@link MfuCfg}, and not one of them in a position that layout would look at: `AUTH0` is a whole page at `0x2A`, `AUTH1` the page after it carrying a single bit, and the key is `16 bytes` across pages `0x2C` to `0x2F`. This product has no mirror, no storage modulation, no counter enablement, no failed-authentication limit and no pack, so nothing here names one.
 *
 * What those pages hold that no field here names — the RFUI bytes beside `AUTH0` and `AUTH1` — is not decoded, and writing back leaves it exactly as it was.
 * @inline @expand
 */
export interface MfuTdesCfg {
  /** The first page authentication is required to reach, `AUTH0`. `0x03` to `0x2F` protect from that page on; `0x30` — one past the last page, and what a tag that has never been personalised holds — disables memory protection. */
  auth0: number
  /** The `16 bytes` 3DES key, in the byte order its key pages store — {@link ChameleonUltra.mfuTdesKeySwapEndianness} converts it to the order the tag is authenticated with. A real tag never reads those pages back — it answers all `0x00` — so what this holds depends on where the dump came from. */
  key: Buffer
  /** `AUTH1`: `false` protects only writing from page `auth0` on, `true` protects reading as well. The page stores the inverse — its bit `0` is `1` where only writing is protected — which is why this field is the one to read rather than the byte. */
  prot: boolean
}

/**
 * One thing {@link ChameleonUltra.mfuDumpToFindings} found in a dump. A report is a list of these, and an empty list means it found nothing.
 *
 * Nothing here refuses anything: a finding is what the caller shows a user in front of a confirmation, and deciding that one of them is disqualifying belongs to the caller.
 * @inline @expand
 */
export interface MfuDumpFinding {
  /** What was found. Match on this — it is stable, where `message` is not. */
  code: MfuDumpFindingCode
  /** Whether the dump contradicts itself or is merely doing something permanent. */
  level: MfuDumpFindingLevel
  /** The finding in English, naming the values it was reached from. Written for a human to read, so treat its wording as free to change. */
  message: string
  /** The page the finding points at, so a UI can show it against the right row. Absent where a finding is about the dump as a whole rather than one page. */
  page?: number
}

/**
 * What {@link ChameleonUltra.mfuDumpToWritePlan} decided to write to a physical tag: the pages and their bytes, plus whatever a group selection asked for that could not be planned.
 *
 * Executing it is writing every page in `pages` and nothing else. It is the whole of the decision — a caller that adds a page of its own has stopped executing the plan and started making one.
 * @inline @expand
 */
export interface MfuWritePlan {
  /** Every page to write, in page order. Empty means the plan writes nothing, which `skipped` explains. */
  pages: MfuWritePlanPage[]
  /** Every page a group selection asked for that was left out, each saying why. Empty means the plan covers everything selected. */
  skipped: MfuWritePlanSkip[]
}

/**
 * One page of a {@link MfuWritePlan}: where to write, and the bytes to write there.
 * @inline @expand
 */
export interface MfuWritePlanPage {
  /** The `4 bytes` to write. A copy of its sources, so mutating it changes neither the dump nor the read-back the plan was made from. */
  data: Buffer
  /** The page to write them to. */
  page: number
}

/**
 * One page a {@link MfuWritePlan} leaves out, and why. A plan reports rather than throws, so a caller can say what will not happen in the same confirmation as what will.
 * @inline @expand
 */
export interface MfuWritePlanSkip {
  /** Why the page was left out. Match on this — it is stable, where `message` is not. */
  code: MfuWritePlanSkipCode
  /** The reason in English, naming the values it was reached from. Written for a human to read, so treat its wording as free to change. */
  message: string
  /** The page left out, so a UI can show it against the right row. Absent where nothing at all could be planned. */
  page?: number
}

/**
 * The options {@link ChameleonUltra.mfuGenBlankDump | `mfuGenBlankDump()`} accepts, narrowed by the tag type given: what a blank dump can be told depends on what the product actually has.
 *
 * - {@link TagType.MF0_ICU1 | `MF0_ICU1`} has neither a key nor a PACK page, so neither may be passed.
 * - {@link TagType.MF0_ICU2 | `MF0_ICU2`} authenticates with a `16 bytes` 3DES key and has no PACK page, so `pack` may not be passed.
 * - Every other emulable tag type has configuration pages, so both a `4 bytes` key and a `2 bytes` pack may be passed.
 *
 * A tag type only known at runtime matches the last member, which allows nothing type-specific — narrow it first, or leave the key and pack to their defaults. Buffer **lengths** are checked when the call runs, not here: the type system sees only whether a field is allowed at all.
 * @inline @expand
 */
export type MfuGenBlankDumpOpts = MfuGenBlankDumpOptsBase & (
  /** The seven tag types with configuration pages: a `4 bytes` key in the PWD page, and a `2 bytes` pack in the PACK page. */
  | { key?: Buffer, pack?: Buffer, tagType?: MfuTagTypeWithCfgPages }
  /** Ultralight C: a `16 bytes` 3DES key in pages `0x2C` to `0x2F`, and no PACK page. */
  | { key?: Buffer, tagType: TagType.MF0_ICU2 }
  /** The original Ultralight: no key and no PACK page. */
  | { tagType: TagType.MF0_ICU1 }
  /** A tag type only known at runtime, which is why nothing type-specific may be passed with it. */
  | { tagType: TagType }
)

/**
 * The {@link ChameleonUltra.mfuGenBlankDump | `mfuGenBlankDump()`} options that mean the same thing for every tag type.
 * @inline @expand
 */
export interface MfuGenBlankDumpOptsBase {
  /**
   * If provided, the dump is written into this buffer, which must already be exactly the tag type's dump length.
   *
   * Only the pages generated are overwritten — the UID pages, page 3, the configuration pages, and Ultralight C's key pages — so **user memory survives**, which is how you regenerate a tag's fixed parts while keeping its contents. So does **everything in page 2 the UID does not derive**: a buffer that arrives with static or dynamic lock bits set still has them afterwards, because a lock bit cannot be cleared on a real tag, and its internal byte survives too. Without this option there is no such buffer to keep, so those bytes come out as they do on a tag fresh from the factory. See {@link ChameleonUltra.mfuGenUidPages}, which is what steps around them.
   */
  body?: Buffer
  /** The `4 bytes` Capability Container to write into page 3, overriding whatever the delivery state put there. Take the value that fits the tag type from {@link MfuCcByTagType}; note that on its own it does not make a tag NDEF-formatted, since a reader wants a TLV behind it. */
  cc?: Buffer
  /** The `7 bytes` UID of the tag. Default to {@link MfuDefaultUid}. A check byte in the input is never trusted, see {@link ChameleonUltra.mfuGenUidPages}. */
  uid?: Buffer
}

/**
 * The seven MIFARE Ultralight / NTAG tag types that have configuration pages, and therefore a key and a PACK page. The two original MIFARE Ultralight types are the ones left out.
 * @inline @expand
 */
export type MfuTagTypeWithCfgPages =
  | TagType.MF0_UL11
  | TagType.MF0_UL21
  | TagType.NTAG_210
  | TagType.NTAG_212
  | TagType.NTAG_213
  | TagType.NTAG_215
  | TagType.NTAG_216

/**
 * What importing a MIFARE Ultralight / NTAG dump file told us. Every `mfuDumpFrom*()` returns this shape, extended with whatever metadata its own format carries.
 * @inline @expand
 */
export interface MfuDumpFromResp {
  /**
   * The dump. Once a tag type is resolved this is its full page count × 4, so pages the file did not carry are padded with `0x00` — a placeholder for "the file said nothing here", **not** a page that reads as zero. `pagesRead` is what tells the two apart, and it is why there is no separate "resized" field: the count a body was padded from is `pagesRead`, and the count it was padded to is the resolved tag type's page count.
   */
  body: Buffer
  /** Every emulable tag type the file could be. One when the file identified a product outright or its page count belongs to only one; two when a page count is shared, in which case nothing is picked and `tagType` stays `undefined`; empty when no product matches. */
  possibleTagTypes: TagType[]
  /** How many pages of `body` came from the file. Fewer than its page count means a partial dump — the rest was never read. */
  pagesRead: number
  /** The tag type, when exactly one product matched. `undefined` means the file did not say and the page count could not decide — ask the user rather than guessing. */
  tagType?: TagType
}

/**
 * One of the three one-way counters a dump file stores outside its pages, together with the tearing flag beside it. Every format that carries counters carries the same three, so they all read and write this shape.
 *
 * The counter address is the position in the array, not a field: counter `0` is stored first and counter `2` last, and an NTAG — which exposes only address `2` — leaves the first two zero. A tag type that has no counter at an address is not distinguished from one whose counter could not be read; {@link MfuTagFeatureByTagType} is what answers that.
 *
 * The counter is a number here whatever its file did with it: [proxmark3](https://github.com/RfidResearchGroup/proxmark3) writes `3 bytes` little-endian and a [Flipper Zero](https://github.com/flipperdevices/flipperzero-firmware) writes a decimal integer, and each codec converts at its own boundary.
 * @inline @expand
 */
export interface MfuCounter {
  /** The `24-bit` counter value. */
  counter: number
  /** The byte the tag answered `CHECK_TEARING_EVENT` with, stored raw rather than decoded: `0xBD` is what a tag with no tearing event replies, and `0x00` is what a file is left with when nobody ever asked. */
  tearing: number
}

/**
 * What the official CLI's hex text exporter takes: the dump, plus the two things the CLI's own `hf mfu esave` writes into the file beside it.
 *
 * Both are optional, and a field nobody names is left out of the file entirely rather than written as zeros — the format has no place to say "this was never read" other than the absence of the line, which is what makes {@link MfuDumpFromEmlResp} able to hand back `undefined` for it. This is why the format's other fields are absent here too: the counters have no comment of the CLI's to write them into, so {@link MfuDumpToPm3Opts} carries those and this does not.
 * @inline @expand
 */
export interface MfuDumpToEmlOpts {
  /** The body of the tag. */
  body: Buffer
  /** The `32 bytes` originality signature. Written as the `# Signature:` comment when given. */
  signature?: Buffer
  /** The `8 bytes` `GET_VERSION` response. Written as the `# Version:` comment when given. */
  version?: Buffer
}

/**
 * What the official CLI's hex text carried besides its pages, as {@link ChameleonUltra.mfuDumpFromEml} reads it.
 *
 * Both fields are optional, the same stance {@link MfuDumpFromPm3JsonResp} takes: a comment can simply be absent, so `undefined` means the file said nothing, which a zero would not.
 * @inline @expand
 */
export interface MfuDumpFromEmlResp extends MfuDumpFromResp {
  /** The `32 bytes` originality signature, as `READ_SIG` answers it. */
  signature?: Buffer
  /** The `8 bytes` `GET_VERSION` response. */
  version?: Buffer
}

/**
 * What a [proxmark3](https://github.com/RfidResearchGroup/proxmark3) binary dump carried besides its pages, as {@link ChameleonUltra.mfuDumpFromPm3Bin} reads it.
 *
 * Every field here comes from the fixed prefix, and every one of them lives outside the page range on hardware, behind its own command. A file whose tag could not answer a command carries zeros there, which is indistinguishable from a tag that answered with zeros — proxmark3 records no difference between the two. The JSON form of the same dump keeps one field per key instead, so {@link MfuDumpFromPm3JsonResp} can say which of them the file left out.
 * @inline @expand
 */
export interface MfuDumpFromPm3BinResp extends MfuDumpFromResp {
  /** The three counters and their tearing flags, indexed by counter address. */
  counters: MfuCounter[]
  /** The `32 bytes` originality signature, as `READ_SIG` answers it. */
  signature: Buffer
  /** The `8 bytes` `GET_VERSION` response. */
  version: Buffer
}

/**
 * What both [proxmark3](https://github.com/RfidResearchGroup/proxmark3) exporters take: the dump, plus each thing the tag keeps outside its page range. The two file forms `hf mfu dump` writes carry the same dump, so they are written from the same options.
 *
 * Everything but the body is optional and defaults to zeros, which is exactly what proxmark3 writes when the tag could not answer — an original Ultralight has neither a version nor a signature nor a counter, and its file has zeros in all three.
 * @inline @expand
 */
export interface MfuDumpToPm3Opts {
  /** The body of the tag. */
  body: Buffer
  /** The one-way counters and their tearing flags, indexed by counter address. At most three, and missing entries are written as zero. */
  counters?: Array<Partial<MfuCounter>>
  /** The `32 bytes` originality signature. */
  signature?: Buffer
  /** The `8 bytes` `GET_VERSION` response. */
  version?: Buffer
}

/**
 * The [proxmark3](https://github.com/RfidResearchGroup/proxmark3) JSON dump {@link ChameleonUltra.mfuDumpToPm3Json} writes, which is the same dump {@link ChameleonUltra.mfuDumpToPm3Bin} writes in the other file `hf mfu dump` produces.
 *
 * Every key is proxmark3's own, spelling and capitalisation included, because its loader looks them up by name. The card object carries a value for all of them, since a file that omits one is a file that has quietly dropped it.
 * @inline @expand
 */
export interface MfuDumpToPm3JsonResp {
  /** One page of hex per page of the dump, keyed by page number. */
  blocks: Record<number, string>
  /** Everything the dump carried outside its pages, as hex strings. `TBO_0` and `TBO_1` are two reserved fields proxmark3 only ever writes as zero, and `UID` is the `7 bytes` read out of pages `0` and `1`. */
  Card: {
    Counter0: string
    Counter1: string
    Counter2: string
    Signature: string
    TBO_0: string
    TBO_1: string
    Tearing0: string
    Tearing1: string
    Tearing2: string
    UID: string
    Version: string
  }
  Created: string
  FileType: string
}

/**
 * What a [proxmark3](https://github.com/RfidResearchGroup/proxmark3) JSON dump carried besides its pages, as {@link ChameleonUltra.mfuDumpFromPm3Json} reads it.
 *
 * The fields are the ones {@link MfuDumpFromPm3BinResp} already established, because the two file forms carry the same dump. What differs is that a JSON key can simply be missing, so every field here is optional: `undefined` means the file said nothing, which a zero would not.
 * @inline @expand
 */
export interface MfuDumpFromPm3JsonResp extends MfuDumpFromResp {
  /** The three counters and their tearing flags, indexed by counter address. The array is always three long; an entry with no `counter` or no `tearing` is one the file did not carry. */
  counters: Array<Partial<MfuCounter>>
  /** The `32 bytes` originality signature, as `READ_SIG` answers it. */
  signature?: Buffer
  /** The UID the card object declared, which is informational: it repeats what pages `0` and `1` of `body` already hold, and those are what a reader sees. */
  uid?: Buffer
  /** The `8 bytes` `GET_VERSION` response. */
  version?: Buffer
}

/**
 * What the [Flipper Zero](https://github.com/flipperdevices/flipperzero-firmware) `.nfc` exporter takes: the dump, the product it came from, and each thing the tag keeps outside its page range.
 *
 * The tag type is the one thing no other exporter needs. This is the only format that records which product a dump is of, and it names it with a string of the Flipper Zero's own, so a dump cannot be written without saying what it is. Two emulable tag types have no such string and are refused; {@link MfuFlipperNameByTagType} is the mapping and says which.
 *
 * Everything else is optional. The anti-collision fields default to what every MIFARE Ultralight / NTAG answers, and the rest defaults to zeros — which is what a Flipper Zero itself writes for a tag that could not answer the command behind it.
 * @inline @expand
 */
export interface MfuDumpToFlipperOpts {
  /** The `2 bytes` ATQA, in the order this SDK reports it everywhere else, least significant byte first. The file stores the other order and the codec is what swaps it. Default to `4400`, which every MIFARE Ultralight / NTAG answers. */
  atqa?: Buffer
  /** The body of the tag, which must be the whole dump of `tagType`. */
  body: Buffer
  /** The one-way counters and their tearing flags, indexed by counter address. At most three, and missing entries are written as zero. */
  counters?: Array<Partial<MfuCounter>>
  /** How many `PWD_AUTH` attempts have failed since the last one succeeded, which is what a Flipper Zero counts against `AUTHLIM` while it emulates the tag. Default to `0`. */
  failedAuthAttempts?: number
  /** How many pages of `body` are real, for a partial dump. Default to all of them. */
  pagesRead?: number
  /** The `1 byte` SAK. Default to `00`, which every MIFARE Ultralight / NTAG answers. */
  sak?: Buffer
  /** The `32 bytes` originality signature. */
  signature?: Buffer
  /** The tag type the dump is of, which the file names as a product. */
  tagType: TagType
  /** The `8 bytes` `GET_VERSION` response. */
  version?: Buffer
}

/**
 * What a [Flipper Zero](https://github.com/flipperdevices/flipperzero-firmware) `.nfc` file carried besides its pages, as {@link ChameleonUltra.mfuDumpFromFlipper} reads it.
 *
 * `tagType` is narrower here than in every other format: the file names the product, so it is always resolved and `possibleTagTypes` always holds exactly that one. Nothing is ever guessed from the page count.
 *
 * No field is optional, because a Flipper Zero refuses to load a file that omits any of them and so does this — except `failedAuthAttempts`, which its own loader defaults to `0`.
 * @inline @expand
 */
export interface MfuDumpFromFlipperResp extends MfuDumpFromResp {
  /** The `2 bytes` ATQA, swapped back into the order this SDK reports it everywhere else, least significant byte first. */
  atqa: Buffer
  /** The three counters and their tearing flags, indexed by counter address. */
  counters: MfuCounter[]
  /** How many `PWD_AUTH` attempts had failed since the last success. `0` when the file said nothing, which is what a Flipper Zero reads it as. */
  failedAuthAttempts: number
  /** The `1 byte` SAK. */
  sak: Buffer
  /** The `32 bytes` originality signature, as `READ_SIG` answers it. */
  signature: Buffer
  /** The tag type the file named as a product. */
  tagType: TagType
  /** The UID the file declared, which is informational: it repeats what pages `0` and `1` of `body` already hold, and those are what a reader sees. */
  uid: Buffer
  /** The `8 bytes` `GET_VERSION` response. */
  version: Buffer
}

/**
 * What {@link ChameleonUltra.mfuDumpFromFile} read, discriminated by the `format` its bytes turned out to be.
 *
 * Narrow on `format` to reach what only that format carries — a Flipper Zero file's anti-collision data, a proxmark3 dump's version, signature and counters, the version and signature the official CLI's hex text carries as comments. What every format carries, {@link MfuDumpFromResp} already holds, so a caller that only wants the dump and its tag type never has to narrow at all. {@link MfuDumpFormat.RAW | `RAW`} is the one format with nothing to narrow for: page data with nothing in front of it carries nothing a dump does not.
 * @inline @expand
 */
export type MfuDumpFromFileResp = {
  /**
   * Every format the file reads as a whole dump in, in the order detection tries them, `format` included. More than one means the bytes did not settle it and the filename did not either, so `format` is simply the first — offer the others rather than trusting it blindly, because the two readings of one file can differ by a `56 bytes` prefix.
   *
   * This is the counterpart of `possibleTagTypes`, one level up: what the file could be, where that one says what the tag could be.
   */
  possibleFormats: MfuDumpFormat[]
} & (
  | (MfuDumpFromEmlResp & { format: MfuDumpFormat.EML })
  | (MfuDumpFromResp & {
    /** The page data of a dump with nothing in front of it, which carries nothing a dump does not. */
    format: MfuDumpFormat.RAW
  })
  | (MfuDumpFromFlipperResp & { format: MfuDumpFormat.FLIPPER })
  | (MfuDumpFromPm3BinResp & { format: MfuDumpFormat.PM3_BIN })
  | (MfuDumpFromPm3JsonResp & { format: MfuDumpFormat.PM3_JSON })
)

/** @inline @expand */
export interface Mf1EmuData {
  antiColl: Hf14aAntiColl
  settings: Mf1EmuSettings
  body: Buffer
}

/** @inline @expand */
export interface Mf1AcquireStaticEncryptedNestedRes {
  uid: number
  atks: Array<{
    sector: number
    keyType: Mf1KeyType
    /** The first 16 bits of the clear static nested nonce (`nt_first_half`); the full nonce is reconstructed in {@link https://taichunmin.idv.tw/chameleon-ultra.js/classes/Crypto1.Crypto1.html#staticencryptednested1nt | Crypto1.staticEncryptedNested1Nt}. */
    ntFirstHalf: number
    /** The encrypted static nested nonce (`nt_enc`). */
    ntEnc: number
    /** The `nt_par_err` byte; only the lowest bit is used by the key recovery. */
    par: number
  }>
}

/** @inline @expand */
export interface Mf1KnownBlockKey {
  /** The block number of the MIFARE Classic block. */
  block: number
  /** The key of the MIFARE Classic block. */
  key: Buffer
  /** The key type of the MIFARE Classic block. */
  keyType: Mf1KeyType
}

/** @inline @expand */
export interface IoProxTag {
  /** The version of ioProx tag. */
  ver: number
  /** The facility code of ioProx tag. */
  fc: number
  /** The card number of ioProx tag. */
  cn: number
  /** The 8 bytes Raw Frame of ioProx tag. */
  raw: Buffer
}

/** @inline @expand */
export interface JablotronTag {
  /** The 5 bytes Tag ID of Jablotron tag, without preamble and checksum. */
  id: Buffer
  /** The card number decoded from `id`, can not be encoded back to `id`. */
  cn: number
}

/** @inline @expand */
export interface PacTag {
  /** The 8 bytes Tag ID of PAC/Stanley tag. */
  id: Buffer
  /** The 8 ASCII characters card number decoded from `id`. */
  cn: string
}

/** @inline @expand */
export interface IdteckTag {
  /** The 8 bytes Raw Frame of IDTECK tag (4 bytes preamble + 4 bytes payload). */
  raw: Buffer
  /** The 24 bits card number, `undefined` if preamble or checksum is invalid. */
  cn?: number
}

/** @inline @expand */
export interface PyramidTag {
  /** The 16 bytes (128 bits) Raw Frame of Pyramid tag. */
  raw: Buffer
  /** The format length in bits. */
  len: number
  /** The facility code, `undefined` if the format length is not recognized. */
  fc?: number
  /** The card number. */
  cn: number
}

/** @inline @expand */
export interface Em4x05Tag {
  /** The configuration word in block 0. */
  config: number
  /** The UID of EM4x05 tag. */
  uid: number
  /** The high 32 bits of EM4x69 UID, `0` for EM4x05. */
  uidHi: number
  /** Whether the tag is EM4x69 with 64 bits UID. */
  isEm4x69: boolean
}

/** @inline @expand */
export interface T55xxWriteBlockArgs {
  /** The block number, `0` ~ `7` for page 0 and `0` ~ `3` for page 1. */
  block: number
  /** The 4 bytes data to be written. */
  data: Buffer
  /** The 4 bytes key of t55xx tag, omit for open write. */
  key?: Buffer
  /** Write to page 1 instead of page 0. */
  page1?: boolean
}

/** @inline @expand */
export interface MfuTagFeature {
  /**
   * The counter addresses a reader may pass to `READ_CNT`, in ascending order. An empty array means the tag type exposes no counter at all.
   *
   * A counter address is not a storage position: NTAG213/215/216 have exactly one counter and it answers at address `2`.
   */
  counterAddrs: readonly number[]
  /** Whether the tag type answers `READ_SIG` at all. `false` means a 32-byte signature would be fabricated rather than unknown. */
  hasSignature: boolean
  /** Whether the tag type answers `GET_VERSION` at all. `false` means 8 version bytes would be fabricated rather than unknown. */
  hasVersion: boolean
}

/** @inline @expand */
export type OptionalHidProxTag = SetOptional<HidProxTag, 'format' | 'fc' | 'il' | 'oem'>

/** @inline @expand */
export type PartialRecord<K extends keyof any, T> = Partial<Record<K, T>>

/** @inline @expand */
export interface PluginInstallContext {
  Buffer: typeof Buffer
  ultra: ChameleonUltra
}

/** @inline @expand */
export interface RecoverContextUint32Array {
  s: number
  d: Uint32Array
}

/** @inline @expand */
export type SerialPort = SerialPortPolyfill & CustomEventTarget

/** @inline @expand */
export interface SerialPortOption {
  path?: string
  baudRate?: number
  devicePicker?: (portInfos: SerialPortInfo[]) => Promise<SerialPortInfo | undefined>
}

/** @inline @expand */
export interface SerialPortInfo {
  path: string
  manufacturer: string | undefined
  serialNumber: string | undefined
  pnpId: string | undefined
  locationId: string | undefined
  productId: string | undefined
  vendorId: string | undefined
  /** USB product name, only from `SerialPortNapiAdapter`. */
  product?: string
  /** `usb`, `pci`, `bluetooth` or `unknown`, only from `SerialPortNapiAdapter`. */
  portType?: string
}

/** @inline @expand */
export interface DisconnectOption {
  /** The transport dropped on its own (cable pulled, device rebooted, link lost), so the reason is emitted as an `'error'` event. */
  unexpected?: boolean
}

/** @inline @expand */
export interface SlotSettings {
  config: { activated: number }
  group: Array<{
    hfIsEnable: boolean
    hfTagType: TagType
    lfIsEnable: boolean
    lfTagType: TagType
  }>
}

/** @inline @expand */
export type UInt32Like = Buffer | number | string

/** @inline @expand */
export interface UltraPlugin {
  name: string
  install: <T extends PluginInstallContext>(context: T, pluginOption: any) => Promise<unknown>
}

/** @inline @expand */
export interface UltraSerialPort<I extends Buffer = Buffer, O extends Buffer = Buffer> {
  /** `mtu`: the DFU frame size over serial, or the packet payload size over BLE. */
  dfuWriteObject?: (buf: Buffer, mtu?: number) => Promise<void>
  isDfu?: () => boolean
  isOpen?: () => boolean
  readable: ReadableStream<I> | null
  writable: WritableStream<O> | null
}
