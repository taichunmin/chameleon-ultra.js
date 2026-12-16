import { Buffer } from '@taichunmin/buffer'
import crc16a from '@taichunmin/crc/crc16a'
import * as _ from 'lodash-es'
import { bufIsLenOrFail, bufUnpackToClass, keysFromDict, pm3JsonOrFail, toUpperHex } from '../helper'
import {
  BYTES_PER_MFU_KEY,
  BYTES_PER_MFU_PACK,
  BYTES_PER_MFU_TDES_KEY,
  BYTES_PER_MFU_UID,
  Cmd,
  MfuCcByTagType,
  MfuCmd,
  MfuDefaultKey,
  MfuDefaultPack,
  MfuDefaultTdesKey,
  MfuDefaultUid,
  MfuDeliveryPagesByTagType,
  MfuDumpFindingCode,
  MfuDumpFindingLevel,
  MfuDumpFormat,
  MfuDumpFormatsByFileExt,
  MfuDynLockPagesPerBitByTagType,
  type MfuEmuWriteMode,
  MfuFirstCfgPageByTagType,
  MfuFlipperNameByTagType,
  MfuMaxPage,
  type MfuMirrorMode,
  MfuTagTypeByFlipperName,
  MfuVerToNxpMfuType,
  MfuWritePlanSkipCode,
  NxpMfuType,
  TagType,
  UltraResCode,
  isMfuEmuTagType,
  isMfuEmuWriteMode,
  isMfuMirrorMode,
} from '../enums'
import {
  type MfuCfg,
  type MfuCounter,
  type MfuDumpFinding,
  type MfuDumpFromEmlResp,
  type MfuDumpFromFileResp,
  type MfuDumpFromFlipperResp,
  type MfuDumpFromPm3BinResp,
  type MfuDumpFromPm3JsonResp,
  type MfuDumpFromResp,
  type MfuDumpToEmlOpts,
  type MfuDumpToFlipperOpts,
  type MfuDumpToPm3JsonResp,
  type MfuDumpToPm3Opts,
  type MfuGenBlankDumpOptsBase,
  type MfuTagTypeWithCfgPages,
  type MfuTdesCfg,
  type MfuWritePlan,
  type MfuWritePlanSkip,
} from '../types'
import { type ChameleonUltra } from '../ChameleonUltra'

const BYTES_PER_MFU_PAGE = 4
/** The 4-bit ACK a MIFARE Ultralight / NTAG answers a successful `WRITE` with. */
const MFU_ACK = 0x0A
/** How many bytes the UID pages (page 0 to page 2) of a MIFARE Ultralight / NTAG dump occupy. */
const MFU_UID_PAGES_LEN = 12
/** Byte 1 of page 2 of a MIFARE Ultralight / NTAG, reserved for internal data and programmed in production. */
const MFU_INTERNAL_BYTE = 0x48
/** Where {@link MFU_INTERNAL_BYTE} sits in a dump: byte 1 of page 2. */
const MFU_INTERNAL_BYTE_OFFSET = 0x02 * BYTES_PER_MFU_PAGE + 1
/** Where MIFARE Ultralight C keeps `AUTH0`, outside the layout {@link MfuFirstCfgPageByTagType} describes. `AUTH1` follows in the next page, and the key pages `0x2C` to `0x2F` after that. */
const MF0ICU2_AUTH0_PAGE = 0x2A
/** `AUTH0` of a MIFARE Ultralight C that has never been personalised, one past its last page, which disables memory protection. */
const MF0ICU2_DEFAULT_AUTH0 = 0x30
/** The only bit of MIFARE Ultralight C's `AUTH1` page: set, protection covers writing alone; clear, it covers reading as well. */
const MF0ICU2_AUTH1_WRITE_ONLY = 0x01
/** Where MIFARE Ultralight C keeps the additional lock bytes covering everything the static lock bytes in page 2 cannot reach. */
const MF0ICU2_LOCK_PAGE = 0x28
/** Where MIFARE Ultralight C keeps its 16-bit one-way counter, between the additional lock bytes and `AUTH0`. Writing it adds to it rather than sets it, and it never counts back down. */
const MF0ICU2_COUNTER_PAGE = 0x29
/** Page 2, whose second check byte and internal byte belong to the UID while the static lock bytes beside them do not — the one page a write group cannot own outright. */
const MFU_STRADDLE_PAGE = 0x02
/** Where the static lock bytes sit inside {@link MFU_STRADDLE_PAGE}: bytes 2 and 3, behind the second check byte and the internal byte. */
const MFU_STATIC_LOCK_OFFSET = 2
/** Page 3: a blank OTP area on the four MIFARE Ultralight types, the Capability Container on the NTAG family, and a page a reader can only ever set bits in on both. The same number as {@link MFU_FIRST_LOCKABLE_PAGE} and a different fact — that one is where the static lock bytes start reaching. */
const MFU_OTP_CC_PAGE = 0x03
/** The first page of ordinary user memory, on every product of this family. */
const MFU_FIRST_USER_PAGE = 0x04
/** How many pages the configuration block of {@link MfuFirstCfgPageByTagType} covers. */
const MFU_CFG_PAGE_COUNT = 4
/** The first page the static lock bytes in page 2 can lock; every page below it is read-only on any tag. */
const MFU_FIRST_LOCKABLE_PAGE = 3
/** The `AUTH0` a MIFARE Ultralight EV1 / NTAG leaves the factory with, which is the value that says password protection is disabled on purpose rather than by an address that overshot. */
const MFU_AUTH0_DISABLED = 0xFF
/** Byte 0 of an NFC Forum Type 2 Tag Capability Container, the magic number that says page 3 holds one at all. */
const MFU_CC_MAGIC = 0xE1
/** The bit of the `ACCESS` byte the datasheets reserve as RFUI, and therefore require to be `0`. */
const MFU_ACCESS_RFUI_MASK = 0x20
/** The block-locking bits of the static lock bytes: byte 2 of page 2, its three least significant bits. */
const MFU_STATIC_BLOCK_LOCK_MASK = 0x07
/** Where the block-locking bits of the dynamic lock bytes live: the whole of their third byte, which is the byte the read-only map already declines to read as lock bits. How many of its bits a product actually uses differs per product, so anything set there is reported rather than decoded bit by bit. */
const MFU_DYN_BLOCK_LOCK_MASK = 0xFF
/** The block-locking bits of MIFARE Ultralight C's additional lock bytes, one in front of each half of the byte covering its user memory. */
const MF0ICU2_BLOCK_LOCK_MASK = 0x11
/**
 * The tag types with an NFC counter, which is the counter `NFC_CNT_EN` enables and `READ_CNT` reads back.
 *
 * Not the same question as which types have a counter at all: MIFARE Ultralight EV1 has three, but they are the one-way counters `INCR_CNT` steps by hand, so {@link MfuTagFeatureByTagType} answers a different question and cannot be used here.
 *
 * @see [`handle_any_read()` | RfidResearchGroup/ChameleonUltra](https://github.com/RfidResearchGroup/ChameleonUltra/blob/3d1ffe9b4744c22b594d4c11997851eaabeea3d7/firmware/application/src/rfid/nfctag/hf/nfc_mf0_ntag.c#L617), whose READ handler steps the counter for exactly these three tag types.
 */
const MFU_NFC_COUNTER_TAG_TYPES = [TagType.NTAG_213, TagType.NTAG_215, TagType.NTAG_216]
/** One past the last page the static lock bytes in page 2 can lock. Everything from here up needs dynamic or additional lock bytes. */
const MFU_STATIC_LOCK_END_PAGE = 16
/** How many one-way counters a MIFARE Ultralight EV1 has, and therefore how many counter addresses exist. NTAG exposes only the last of them. */
const MFU_COUNTERS_LEN = 3
/** The `2 bytes` ATQA every emulable MIFARE Ultralight / NTAG answers, in the order this SDK reports it everywhere: least significant byte first. */
const MFU_ATQA = Buffer.from('4400', 'hex')
/** The `1 byte` SAK every emulable MIFARE Ultralight / NTAG answers. */
const MFU_SAK = Buffer.from('00', 'hex')
/** The `8 bytes` a `GET_VERSION` answers with. */
const MFU_VERSION_LEN = 8
/** The `32 bytes` a `READ_SIG` answers with. */
const MFU_SIGNATURE_LEN = 32
/**
 * The fixed prefix proxmark3 writes in front of the pages of its binary dump, `MFU_DUMP_PREFIX_LENGTH` in its `include/mifare.h`:
 *
 * | Offset | Bytes | Field |
 * | --- | --- | --- |
 * | `0` | `8` | the `GET_VERSION` response |
 * | `8` | `3` | `tbo` and `tbo1`, two reserved fields proxmark3 only ever writes as zero |
 * | `11` | `1` | the **max page index**, one less than the page count that follows |
 * | `12` | `32` | the `READ_SIG` originality signature |
 * | `44` | `12` | three counters, each `3 bytes` little-endian followed by its tearing flag |
 */
const MFU_PM3_BIN_PREFIX_LEN = 56
/** Where the max page index sits in the prefix of a proxmark3 binary dump. */
const MFU_PM3_BIN_PAGES_OFFSET = 11
/** Where the originality signature sits in the prefix of a proxmark3 binary dump. */
const MFU_PM3_BIN_SIG_OFFSET = 12
/** Where the three counters and their tearing flags sit in the prefix of a proxmark3 binary dump. */
const MFU_PM3_BIN_COUNTERS_OFFSET = 44
/** Exactly one page of hex and nothing else, which is what every line of the hex text and every value of a proxmark3 JSON dump's `blocks` must be. */
const MFU_PAGE_HEX_REGEX = new RegExp(`^[0-9a-fA-F]{${BYTES_PER_MFU_PAGE * 2}}$`)
/** How many bytes each field the official CLI's `hf mfu esave` writes as a comment holds, keyed by the label it writes in lowercase. */
const MFU_EML_FIELD_LENS = new Map<string, number>([
  ['signature', MFU_SIGNATURE_LEN],
  ['version', MFU_VERSION_LEN],
])
/** A comment of the hex text format that opens with one of the labels the official CLI's `hf mfu esave` writes there, split into the label and everything behind it. The labels come from {@link MFU_EML_FIELD_LENS} so that the two can never name different fields. */
const MFU_EML_FIELD_REGEX = new RegExp(`^\\s*(${[...MFU_EML_FIELD_LENS.keys()].join('|')})\\s*:\\s*(.*?)\\s*$`, 'i')
/** How many bytes the counter value of one counter occupies in a proxmark3 dump, in both its file forms. The tearing flag is the byte after it. */
const MFU_PM3_COUNTER_LEN = 3
/** How many bytes the tearing flag beside one counter occupies in a dump file. */
const MFU_TEARING_LEN = 1
/** One past the largest value a `24-bit` one-way counter can hold, which is the range every dump format stores one in however it spells the number. */
const MFU_COUNTER_LIMIT = 0x1000000
/** How many bytes one counter and its tearing flag occupy in the prefix of a proxmark3 binary dump: `3 bytes` of counter and one of tearing flag. */
const MFU_PM3_BIN_COUNTER_LEN = 4
/** How many pages a proxmark3 dump can hold, `MFU_MAX_BLOCKS` in proxmark3's `client/src/cmdhfmfu.h`. Its loader silently truncates a longer file rather than refusing it, so exporting past this loses pages there without saying so. */
const MFU_PM3_MAX_PAGES = 0xFF
/** The `FileType` marker of a proxmark3 JSON dump of a MIFARE Ultralight / NTAG, which is how its loader picks a layout to read the file with. */
const MFU_PM3_JSON_FILE_TYPE = 'mfu'
/** The `2 bytes` of `TBO_0`, the first of two reserved fields proxmark3 only ever writes as zero. */
const MFU_PM3_TBO0_LEN = 2
/** The `1 byte` of `TBO_1`, the second of two reserved fields proxmark3 only ever writes as zero. */
const MFU_PM3_TBO1_LEN = 1
/** The `Filetype` a Flipper Zero writes in the first line of every `.nfc` file, and the line that identifies the format. */
const MFU_FLIPPER_FILETYPE = 'Flipper NFC device'
/** The `Version` a Flipper Zero writes into a `.nfc` file today, `NFC_CURRENT_FORMAT_VERSION` in its firmware. */
const MFU_FLIPPER_FILE_VERSION = 4
/** The oldest `Version` a Flipper Zero still loads, `NFC_MINIMUM_SUPPORTED_FORMAT_VERSION` in its firmware. */
const MFU_FLIPPER_MIN_FILE_VERSION = 2
/** The last `Version` that stored `ATQA` least significant byte first. Every version above it stores the bytes the other way round, which is why the swap is conditional on read and unconditional on write. */
const MFU_FLIPPER_LSB_ATQA_FILE_VERSION = 2
/** The `Data format version` a Flipper Zero writes into a `.nfc` file today, and the version at which `Pages read` was added. */
const MFU_FLIPPER_DATA_VERSION = 2
/** What a Flipper Zero calls this whole tag family, which is what its `Device type` holds — never the product. */
const MFU_FLIPPER_PROTOCOL_NAME = 'NTAG/Ultralight'
/** The key of a `.nfc` file holding the product the dump is of. Absent from files written before the format carried it, which is when `Device type` held the product instead. */
const MFU_FLIPPER_TYPE_KEY = `${MFU_FLIPPER_PROTOCOL_NAME} type`
/** One past the largest number a Flipper Zero reads a decimal field back as, since it stores every one of them in a `uint32`. */
const MFU_FLIPPER_UINT_LIMIT = 0x100000000

/**
 * Every emulable tag type whose physical page count is `pages`, ordered by tag type so the answer is stable.
 *
 * Two page counts are shared by two products each, which is why a dump file that records nothing but page data cannot always say what it is.
 */
function mfuTagTypesByPageCount (pages: number): TagType[] {
  const emuTagTypes = _.filter([...MfuMaxPage.keys()], isMfuEmuTagType) // the map is keyed by two enums; only one of them can be emulated
  return _.sortBy(_.filter(emuTagTypes, tagType => MfuMaxPage.get(tagType) === pages))
}

/**
 * The import result of a dump file whose page data is the only thing that can say what the tag is, which is every format but the Flipper one.
 *
 * The body is returned as it arrived: a page count that resolves to a tag type is already that tag type's dump length, and one that resolves to nothing is a partial dump whose `pagesRead` says how far it got.
 */
function mfuDumpFromBody (body: Buffer): MfuDumpFromResp {
  const possibleTagTypes = mfuTagTypesByPageCount(body.length / BYTES_PER_MFU_PAGE)
  return {
    body,
    pagesRead: body.length / BYTES_PER_MFU_PAGE,
    possibleTagTypes,
    tagType: possibleTagTypes.length === 1 ? possibleTagTypes[0] : undefined,
  }
}

/**
 * Everything a proxmark3 dump is written from, checked once for both of its file forms and filled in where the caller said nothing.
 *
 * A field nobody named becomes zeros, which is exactly what proxmark3 writes for a tag that could not answer the command behind it — an original Ultralight has neither a version nor a signature nor a counter, and its file has zeros in all three. The counters are always filled to one entry per counter address, so a caller that named fewer still writes a complete file.
 * @throws Throws an error if the body is not whole pages, is empty, or is longer than proxmark3 loads back; if a field is the wrong length; or if a counter or tearing flag is out of range.
 */
function mfuDumpToPm3OrFail (opts: MfuDumpToPm3Opts): { body: Buffer, counters: MfuCounter[], signature: Buffer, version: Buffer } {
  const { body, counters = [], signature = new Buffer(MFU_SIGNATURE_LEN), version = new Buffer(MFU_VERSION_LEN) } = opts
  if (!Buffer.isBuffer(body)) throw new TypeError('body must be a Buffer')
  if (body.length === 0 || body.length % BYTES_PER_MFU_PAGE !== 0) throw new Error(`body must be at least one whole page of ${BYTES_PER_MFU_PAGE} bytes`)
  if (body.length / BYTES_PER_MFU_PAGE > MFU_PM3_MAX_PAGES) throw new Error(`body must be at most ${MFU_PM3_MAX_PAGES} pages, which is all proxmark3 loads back`)
  bufIsLenOrFail(version, MFU_VERSION_LEN, 'version')
  bufIsLenOrFail(signature, MFU_SIGNATURE_LEN, 'signature')
  return { body, counters: mfuCountersOrFail(counters), signature, version }
}

/**
 * The counters an exporter was given, filled to one entry per counter address so every format writes a complete set. A counter nobody named becomes zero, which is what every one of these formats writes for a counter that was never read.
 * @throws Throws an error if there are more counters than counter addresses, or if a counter or tearing flag is out of range.
 */
function mfuCountersOrFail (counters: Array<Partial<MfuCounter>>): MfuCounter[] {
  if (counters.length > MFU_COUNTERS_LEN) throw new TypeError(`counters must be at most ${MFU_COUNTERS_LEN} long, indexed by counter address`)
  return _.times(MFU_COUNTERS_LEN, addr => {
    const { counter = 0, tearing = 0 } = counters[addr] ?? {}
    if (!_.isSafeInteger(counter) || !_.inRange(counter, MFU_COUNTER_LIMIT)) throw new TypeError(`counters[${addr}].counter must be a 24-bit unsigned integer`)
    if (!_.isSafeInteger(tearing) || !_.inRange(tearing, 0x100)) throw new TypeError(`counters[${addr}].tearing must be a byte`)
    return { counter, tearing }
  })
}

/**
 * The `7 bytes` UID a dump file declares alongside its pages, read out of the dump rather than taken from the caller so the two can never disagree. Page `0` holds the first three bytes and a check byte, and page `1` the other four.
 *
 * A dump too short to hold both pages still yields `7 bytes`, padded with `0x00` the way proxmark3 does — it reads them out of a zero-filled buffer.
 */
function mfuUidFromBody (body: Buffer): Buffer {
  const uidPages = new Buffer(BYTES_PER_MFU_PAGE * 2)
  body.copy(uidPages, 0, 0, Math.min(body.length, uidPages.length))
  return Buffer.concat([uidPages.subarray(0, 3), uidPages.subarray(4, 8)])
}

/**
 * One fixed-length hex field of the card object of a proxmark3 JSON dump, or `undefined` when the file omitted it — which is not the same as a file carrying zeros there.
 * @throws Throws an error if the field is present but is not exactly `len` bytes of hex, naming the key.
 */
function mfuPm3JsonHexOrFail (card: Record<string, any>, key: string, len: number): Buffer | undefined {
  const hex = card[key]
  if (_.isNil(hex)) return undefined
  if (!_.isString(hex)) throw new TypeError(`Card.${key} must be a hex string`)
  const buf = Buffer.from(hex, 'hex')
  if (hex.length !== len * 2 || buf.length !== len) throw new Error(`Card.${key} must be ${len} bytes of hex, got ${JSON.stringify(hex)}`)
  return buf
}

/**
 * The `Key: value` lines of a Flipper Zero file, keyed as they were written.
 *
 * Comment lines and anything with no delimiter are skipped, and a key that repeats keeps its first value — which is the one the Flipper Zero's own reader, walking the file forwards, would find. Reading from a map rather than a cursor is what makes key order irrelevant here, where it is not to the Flipper Zero itself.
 */
function flipperFileParse (nfc: string): Map<string, string> {
  const kv = new Map<string, string>()
  for (const line of nfc.replaceAll('\r', '').split('\n')) { // a carriage return is ignored wherever it appears
    if (line.startsWith('#')) continue // `#` opens a comment only at the start of a line
    const delim = line.indexOf(':')
    if (delim < 0) continue
    const key = line.slice(0, delim)
    if (!kv.has(key)) kv.set(key, line.slice(delim + 1).trim())
  }
  return kv
}

/**
 * One value of a Flipper Zero file.
 * @throws Throws an error if the file has no such key.
 */
function flipperValOrFail (kv: Map<string, string>, key: string): string {
  const val = kv.get(key)
  if (_.isNil(val)) throw new Error(`Missing ${JSON.stringify(key)}`)
  return val
}

/**
 * One hex field of a Flipper Zero file, whose bytes are written two characters each and separated by spaces.
 * @param len - How many bytes the field must hold, or `undefined` to accept any length.
 * @throws Throws an error if the file has no such key, or its value is not hex of the length wanted, naming the key.
 */
function flipperHexOrFail (kv: Map<string, string>, key: string, len?: number): Buffer {
  const val = flipperValOrFail(kv, key)
  const hex = val.replaceAll(' ', '')
  const wanted = _.isNil(len) ? 'hex bytes' : `${len} bytes of hex`
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) throw new Error(`${key} must be ${wanted}, got ${JSON.stringify(val)}`)
  if (!_.isNil(len) && hex.length !== len * 2) throw new Error(`${key} must be ${wanted}, got ${hex.length / 2} bytes`)
  return Buffer.from(hex, 'hex')
}

/**
 * One decimal field of a Flipper Zero file. The format writes these as a plain unsigned number, with none of the `0x` a hex field would have.
 * @throws Throws an error if the file has no such key, or its value is not a non-negative integer, naming the key.
 */
function flipperUintOrFail (kv: Map<string, string>, key: string): number {
  const val = flipperValOrFail(kv, key)
  const num = Number(val)
  if (!/^\d+$/.test(val) || !_.isSafeInteger(num)) throw new Error(`${key} must be a non-negative integer, got ${JSON.stringify(val)}`)
  return num
}

/** One hex field of a Flipper Zero file, as it writes them: two uppercase characters per byte, separated by spaces. */
function flipperToHex (buf: Buffer): string {
  return _.map(buf.chunk(1), toUpperHex).join(' ')
}

/**
 * The pages of a hex-text dump, one per line, which is what both the codec and the detector read the format with — so a file one accepts is a file the other recognises.
 *
 * The comments are only skipped here, never read: what a file is depends on its pages alone, and a detector that could be thrown by a comment would answer "not this format" for a file that plainly is one. {@link mfuEmlFieldsOrFail} is what reads them, and only the codec calls it.
 * @throws Throws an error if a line is neither blank nor exactly one page of hex, naming the line.
 */
function mfuEmlPagesOrFail (eml: string): Buffer[] {
  const lines = eml.split(/\r?\n/)
  const pages: Buffer[] = []
  for (let i = 0; i < lines.length; i++) {
    // `hf mfu esave` writes version and signature as `#` comments
    const line = lines[i].replace(/#.*$/, '').trim()
    if (line.length === 0) continue // blank lines are padding, not pages
    if (!MFU_PAGE_HEX_REGEX.test(line)) throw new Error(`Invalid page at line ${i + 1}: ${JSON.stringify(lines[i])}`)
    pages.push(Buffer.from(line, 'hex'))
  }
  return pages
}

/**
 * The two fields the official CLI's `hf mfu esave` writes above the pages of a hex-text dump, each as its own `#` comment, and each `undefined` when the file carried no such comment.
 *
 * Any other comment is ignored — but one the CLI's own label opens and whose value cannot be that field is an error rather than one more comment to skip, since dropping it in silence is the loss this codec exists to prevent. The value is read as leniently as its length allows: whitespace inside it is ignored, the way {@link ChameleonUltra.mfuDumpFromFlipper} reads the spaced hex of its own format, so only a value that could not be the field at all is refused. A field written twice keeps the first, which is what a loader walking the file forwards would find.
 * @throws Throws an error if a `Version` or `Signature` comment is not that field's length in hex, naming the line.
 */
function mfuEmlFieldsOrFail (eml: string): { signature?: Buffer, version?: Buffer } {
  const lines = eml.split(/\r?\n/)
  const fields = new Map<string, Buffer>()
  for (let i = 0; i < lines.length; i++) {
    const commentAt = lines[i].indexOf('#')
    if (commentAt < 0) continue
    const [, label = '', val = ''] = MFU_EML_FIELD_REGEX.exec(lines[i].slice(commentAt + 1)) ?? []
    const key = _.toLower(label)
    const len = MFU_EML_FIELD_LENS.get(key)
    if (_.isNil(len)) continue // a comment that is neither of them is a comment and nothing more
    const hex = val.replaceAll(' ', '')
    const buf = Buffer.from(hex, 'hex')
    if (hex.length !== len * 2 || buf.length !== len) throw new Error(`Invalid ${key} at line ${i + 1}: ${JSON.stringify(lines[i])}`)
    if (!fields.has(key)) fields.set(key, buf)
  }
  return { signature: fields.get('signature'), version: fields.get('version') }
}

/**
 * How many pages follow the fixed prefix of a proxmark3 binary dump, which is also the assertion that the file is one: the prefix has to be there **and** its page field has to agree with how many pages actually follow. A bare length check cannot tell this format from page data with nothing in front of it, and the two are `56 bytes` out of step.
 *
 * Both the codec and the detector read the format with this, so a file one accepts is a file the other recognises.
 * @throws Throws an error if the file is shorter than the prefix, does not end on a page boundary, or the page field disagrees with how many pages follow.
 */
function mfuPm3BinPagesOrFail (bin: Buffer): number {
  if (bin.length < MFU_PM3_BIN_PREFIX_LEN) throw new Error(`bin must be at least the ${MFU_PM3_BIN_PREFIX_LEN} bytes prefix, got ${bin.length} bytes`)
  const bodyLen = bin.length - MFU_PM3_BIN_PREFIX_LEN
  if (bodyLen % BYTES_PER_MFU_PAGE !== 0) throw new Error(`bin must be the prefix plus whole pages of ${BYTES_PER_MFU_PAGE} bytes, got ${bodyLen} bytes of pages`)
  // header page field is the max page index (count - 1)
  const pageCount = bodyLen / BYTES_PER_MFU_PAGE
  const maxPage = bin[MFU_PM3_BIN_PAGES_OFFSET]
  if (maxPage !== pageCount - 1) throw new Error(`bin says its max page is ${maxPage}, but ${pageCount} pages follow the prefix`)
  return pageCount
}

/** Every {@link MfuDumpFormat} the name a file arrived under could be naming, which is none at all when it has an extension this SDK knows nothing about. */
function mfuDumpFormatsOfFilename (filename?: string): MfuDumpFormat[] {
  const ext = _.last(_.toLower(filename ?? '').split('.')) ?? ''
  return MfuDumpFormatsByFileExt.get(ext) ?? []
}

/**
 * Which format a dump file is, decided by its content and never by its name, together with every other format it reads as a whole dump in.
 *
 * The order is what makes this answerable: the Flipper Zero header line, then a leading brace for JSON, then the proxmark3 binary prefix, then hex text, and page data with nothing in front of it last of all — the only reading every file of whole pages also has.
 *
 * Two formats can genuinely both fit. `filename` is consulted only there, and only to pick among the formats the bytes already allow; where it settles nothing the first in detection order is used and the rest are handed back for the caller to offer, since a dump the caller can look at beats an error they cannot act on.
 * @throws Throws an error if the file matches no format at all.
 */
function mfuDumpFormatsOrFail (file: Buffer, filename?: string): { format: MfuDumpFormat, possibleFormats: MfuDumpFormat[] } {
  const text = file.toString('utf8')
  // same detection as `mfuDumpFromFlipper`
  if (flipperFileParse(text).get('Filetype') === MFU_FLIPPER_FILETYPE) return { format: MfuDumpFormat.FLIPPER, possibleFormats: [MfuDumpFormat.FLIPPER] }
  if (/^\s*\{/.test(text)) return { format: MfuDumpFormat.PM3_JSON, possibleFormats: [MfuDumpFormat.PM3_JSON] }

  let isPm3Bin = false
  try {
    mfuPm3BinPagesOrFail(file)
    isPm3Bin = true
  } catch {} // a file the codec would refuse is simply not this format
  let isEml = false
  try {
    isEml = mfuEmlPagesOrFail(text).length > 0
  } catch {} // a file that is not hex text at all is simply not this format

  const possibleFormats = _.compact([
    isPm3Bin ? MfuDumpFormat.PM3_BIN : undefined,
    isEml ? MfuDumpFormat.EML : undefined,
    // a pm3 bin minus its header may also be a valid raw dump
    isPm3Bin && mfuTagTypesByPageCount(file.length / BYTES_PER_MFU_PAGE).length > 0 ? MfuDumpFormat.RAW : undefined,
  ])
  if (possibleFormats.length > 0) {
    const hinted = _.intersection(possibleFormats, mfuDumpFormatsOfFilename(filename))
    return { format: hinted.length === 1 ? hinted[0] : possibleFormats[0], possibleFormats }
  }

  if (file.length > 0 && file.length % BYTES_PER_MFU_PAGE === 0) return { format: MfuDumpFormat.RAW, possibleFormats: [MfuDumpFormat.RAW] }
  throw new Error(`The file does not match any dump format, got ${file.length} bytes`)
}

/**
 * The dump length of an emulable MIFARE Ultralight / NTAG tag type, which is also the assertion that the tag type is one.
 * @throws Throws an error if the tag type is not one this device can emulate.
 */
function mfuDumpLenOrFail (tagType: any): number {
  if (!isMfuEmuTagType(tagType)) throw new TypeError(`Invalid tagType: ${TagType[tagType] ?? tagType}`)
  const maxPage = MfuMaxPage.get(tagType)
  if (_.isNil(maxPage)) throw new Error(`Unknown page count of tagType = ${TagType[tagType]}`)
  return maxPage * BYTES_PER_MFU_PAGE
}

/**
 * The first of the four configuration pages of an emulable MIFARE Ultralight / NTAG tag type.
 * @throws Throws an error if the tag type has no configuration pages, naming where MIFARE Ultralight C keeps `AUTH0` instead.
 */
function mfuFirstCfgPageOrFail (tagType: any): number {
  mfuDumpLenOrFail(tagType)
  const firstCfgPage = MfuFirstCfgPageByTagType.get(tagType) ?? 0
  if (firstCfgPage > 0) return firstCfgPage
  const suffix = tagType === TagType.MF0_ICU2 ? `, it keeps AUTH0 in page 0x${MF0ICU2_AUTH0_PAGE.toString(16).toUpperCase()} and AUTH1 in the page after it` : ''
  throw new TypeError(`${TagType[tagType]} has no configuration pages${suffix}`)
}

/**
 * The assertion that a tag type is MIFARE Ultralight C, the one product that keeps `AUTH0`, `AUTH1` and a 3DES key in pages of their own.
 * @throws Throws an error if the tag type is anything else, naming what it has instead.
 */
function mfuTdesCfgTagTypeOrFail (tagType: any): void {
  mfuDumpLenOrFail(tagType)
  if (tagType === TagType.MF0_ICU2) return
  const firstCfgPage = MfuFirstCfgPageByTagType.get(tagType) ?? 0
  const suffix = firstCfgPage > 0 ? `, it keeps AUTH0 in the configuration pages from page ${mfuHexByte(firstCfgPage)}` : ', it has no key at all, only lock bytes and an OTP page'
  throw new TypeError(`${TagType[tagType]} is not a MIFARE Ultralight C${suffix}`)
}

/** A byte of a MIFARE Ultralight / NTAG — a page number, an `AUTH0`, a check byte — as the `0xNN` every datasheet of this family writes it as, so a message can be read against one. */
function mfuHexByte (value: number): string {
  return `0x${_.toUpper(value.toString(16).padStart(2, '0'))}`
}

/** Where a tag type keeps its dynamic lock bytes: the page below its first configuration page. `-1` where it has no configuration pages, which is also every tag type that has no dynamic lock bytes to find. */
function mfuDynLockPage (tagType: TagType): number {
  return (MfuFirstCfgPageByTagType.get(tagType) ?? 0) - 1
}

/**
 * Which pages of a dump belong to each of the three groups a physical-tag write opts into, for one product. Every page of the dump listed in none of them is ordinary user memory, which is what a write touches with nothing selected.
 *
 * Page 2 is in two groups at once and is therefore in neither list — {@link ChameleonUltra.mfuDumpToWritePlan} composes it instead.
 *
 * Where each group sits comes from {@link MfuFirstCfgPageByTagType} and {@link MfuDynLockPagesPerBitByTagType} rather than from an offset written here, so a product whose lock bytes or configuration pages sit somewhere else is grouped correctly without this knowing which product it is. MIFARE Ultralight C is the exception those tables deliberately exclude, and it is the one branch below.
 */
function mfuWriteGroupPages (tagType: TagType): { cfg: number[], oneWay: number[], uid: number[] } {
  const uid = [0x00, 0x01]
  const oneWay = [MFU_OTP_CC_PAGE]
  if (tagType === TagType.MF0_ICU2) {
    // its additional lock bytes, and the one-way counter above them that a write adds to rather than sets
    oneWay.push(MF0ICU2_LOCK_PAGE, MF0ICU2_COUNTER_PAGE)
    // AUTH0 and AUTH1, then the four key pages: the fields its own configuration codec pair reads and writes
    return { cfg: _.range(MF0ICU2_AUTH0_PAGE, mfuDumpLenOrFail(tagType) / BYTES_PER_MFU_PAGE), oneWay, uid }
  }
  const firstCfgPage = MfuFirstCfgPageByTagType.get(tagType) ?? 0
  // MF0ICU1 has no cfg pages or dynamic lock bytes
  if (firstCfgPage === 0) return { cfg: [], oneWay, uid }
  if (!_.isNil(MfuDynLockPagesPerBitByTagType.get(tagType))) oneWay.push(mfuDynLockPage(tagType))
  return { cfg: _.range(firstCfgPage, firstCfgPage + MFU_CFG_PAGE_COUNT), oneWay, uid }
}

/** How much each {@link MfuDumpFindingCode} matters, which is a property of the code rather than of the dump it was found in. */
const MFU_DUMP_FINDING_LEVEL: Record<MfuDumpFindingCode, MfuDumpFindingLevel> = {
  [MfuDumpFindingCode.ACCESS_RFUI_SET]: MfuDumpFindingLevel.ERROR,
  [MfuDumpFindingCode.AUTH0_PAST_LAST_PAGE]: MfuDumpFindingLevel.WARNING,
  [MfuDumpFindingCode.AUTHLIM_SET]: MfuDumpFindingLevel.WARNING,
  [MfuDumpFindingCode.BLOCK_LOCK_SET]: MfuDumpFindingLevel.WARNING,
  [MfuDumpFindingCode.BODY_INVALID]: MfuDumpFindingLevel.ERROR,
  [MfuDumpFindingCode.CC_MISMATCH]: MfuDumpFindingLevel.WARNING,
  [MfuDumpFindingCode.CFGLCK_SET]: MfuDumpFindingLevel.WARNING,
  [MfuDumpFindingCode.CHECK_BYTE]: MfuDumpFindingLevel.ERROR,
  [MfuDumpFindingCode.KEY_PAGE_ZERO]: MfuDumpFindingLevel.WARNING,
  [MfuDumpFindingCode.LOCKED_PAGES]: MfuDumpFindingLevel.WARNING,
  [MfuDumpFindingCode.NFC_COUNTER_ABSENT]: MfuDumpFindingLevel.WARNING,
  [MfuDumpFindingCode.PAGE_COUNT]: MfuDumpFindingLevel.ERROR,
  [MfuDumpFindingCode.TAG_TYPE_INVALID]: MfuDumpFindingLevel.ERROR,
  [MfuDumpFindingCode.TAG_TYPE_UNRESOLVED]: MfuDumpFindingLevel.WARNING,
}

function mfuCheckRespNakCrc16a (resp: Buffer): Buffer {
  const createErr = (status: UltraResCode, msg: string): Error => _.merge(new Error(msg), { status, data: { resp } })
  if (resp.length === 1 && resp[0] !== MFU_ACK) throw createErr(UltraResCode.HF_ERR_STAT, `received NAK 0x${toUpperHex(resp)}`)
  if (resp.length < 3) throw createErr(UltraResCode.HF_ERR_CRC, 'unexpected resp')
  const data = resp.subarray(0, -2)
  if (crc16a(data) !== resp.readUInt16LE(data.length)) throw createErr(UltraResCode.HF_ERR_CRC, 'invalid crc16a of resp')
  return data
}

const MFU_RF_ERRS = new Set<UltraResCode>([
  UltraResCode.HF_TAG_NOT_FOUND,
  UltraResCode.HF_ERR_STAT,
  UltraResCode.HF_ERR_CRC,
  UltraResCode.HF_COLLISION,
  UltraResCode.HF_ERR_BCC,
  UltraResCode.HF_ERR_PARITY,
])

/** Whether the RF link failed, as opposed to the tag refusing: retrying a refused key would use up AUTHLIM. */
function isMfuRfErr (err: any): boolean {
  const cause = err?.cause ?? err // mfuAuth wraps the original error
  return MFU_RF_ERRS.has(cause?.status) && cause?.data?.resp?.length !== 1
}

export class MfuEmuSettings {
  detection: boolean
  uid: boolean
  write: MfuEmuWriteMode

  constructor (detection: boolean, uid: boolean, write: MfuEmuWriteMode) {
    this.detection = detection
    this.uid = uid
    this.write = write
  }

  static fromCmd4037 (buf: Buffer): MfuEmuSettings {
    bufIsLenOrFail(buf, 3, 'buf')
    return bufUnpackToClass(buf, '!2?B', MfuEmuSettings)
  }
}

/** @hidden */
export class MfuMixin {
  /**
   * Get the magic mode of actived slot.
   *
   * If the actived slot is in magic mode, all read and write protection is bypassed.
   *
   * - The UID (page 0-1) can be write.
   * - Static Lock Bytes (page 2) and Dynamic Lock Bytes can be write with any value.
   * - The Capability Container CC of NTAG (page 3) can be write with any value.
   * - PWD and PACK can be read.
   * - All other pages can be read/write without authentication.
   * - The counter of NTAG can be read without authentication.
   * @group Mifare Ultralight
   * @returns The magic mode of actived slot.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMfuGetEmuMagicMode()) // false
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetEmuMagicMode (this: ChameleonUltra): Promise<boolean> {
    const cmd = Cmd.MF0_NTAG_GET_UID_MAGIC_MODE // cmd = 4019
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0] === 1
  }

  /**
   * Get the magic mode of actived slot.
   * @deprecated Renamed, Use {@link ChameleonUltra.cmdMfuGetEmuMagicMode | `cmdMfuGetEmuMagicMode()`} instead.
   * @group Alias Methods
   * @returns The magic mode of actived slot.
   */
  get cmdMfuGetMagicMode (): this['cmdMfuGetEmuMagicMode'] {
    return this.cmdMfuGetEmuMagicMode.bind(this as unknown as ChameleonUltra)
  }

  /**
   * Set the magic mode of actived slot.
   *
   * If the actived slot is in magic mode, all read and write protection is bypassed.
   *
   * - The UID (page 0-1) can be write.
   * - Static Lock Bytes (page 2) and Dynamic Lock Bytes can be write with any value.
   * - The Capability Container CC of NTAG (page 3) can be write with any value.
   * - PWD and PACK can be read.
   * - All other pages can be read/write without authentication.
   * - The counter of NTAG can be read without authentication.
   * @param enable - The magic mode of actived slot.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdMfuSetEmuMagicMode(false)
   * })(vm.ultra)
   * ```
   */
  async cmdMfuSetEmuMagicMode (this: ChameleonUltra, enable: boolean | number): Promise<void> {
    if (_.isNil(enable)) throw new TypeError('enable is required')
    const cmd = Cmd.MF0_NTAG_SET_UID_MAGIC_MODE // cmd = 4020
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!?', enable) })
    await readResp()
  }

  /**
   * Set the magic mode of actived slot.
   * @deprecated Renamed, Use {@link ChameleonUltra.cmdMfuSetEmuMagicMode | `cmdMfuSetEmuMagicMode()`} instead.
   * @group Alias Methods
   */
  get cmdMfuSetMagicMode (): this['cmdMfuSetEmuMagicMode'] {
    return this.cmdMfuSetEmuMagicMode.bind(this as unknown as ChameleonUltra)
  }

  /**
   * Get the page data of actived slot.
   * @param offset - The start page of actived slot.
   * @param length - The count of pages to be get. Must satisfy: `1 <= length <= 128`.
   * @group Mifare Ultralight
   * @returns The page data of actived slot.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.cmdMfuReadEmuPage(1)
   *   console.log(data.toString('hex')) // 'fa5c6480'
   * })(vm.ultra)
   * ```
   */
  async cmdMfuReadEmuPage (this: ChameleonUltra, offset: number = 0, length: number = 1): Promise<Buffer> {
    if (!_.inRange(length, 1, 129)) throw new TypeError('length must be in range [1, 128]')
    const cmd = Cmd.MF0_NTAG_READ_EMU_PAGE_DATA // cmd = 4021
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!BB', offset, length) })
    return (await readResp()).data
  }

  /**
   * Set the page data of actived slot.
   * @param offset - The start page of actived slot.
   * @param data - The data to be write. Length of data must be multiples of 4 and satisfy: `4 <= data.length <= 508`.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdMfuWriteEmuPage(1, Buffer.from('fa5c6480', 'hex'))
   * })(vm.ultra)
   * ```
   */
  async cmdMfuWriteEmuPage (this: ChameleonUltra, offset: number, data: Buffer): Promise<void> {
    if (!_.isSafeInteger(offset)) throw new TypeError('Invalid offset')
    if (!Buffer.isBuffer(data)) throw new TypeError('data must be a Buffer')
    if (!_.inRange(data.length, 4, 509)) throw new TypeError('data.length must be in range [4, 508]')
    const pageSize = Math.trunc(data.length / 4)
    if (data.length !== pageSize * 4) throw new TypeError('data.length must be multiples of 4')
    const cmd = Cmd.MF0_NTAG_WRITE_EMU_PAGE_DATA // cmd = 4022
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack(`!BB${data.length}s`, offset, pageSize, data) })
    await readResp()
  }

  /**
   * Get the version of actived slot. The version is used to retrieve information on the NTAG family, the product version, storage size and other product data required to identify the specific NTAG21x.
   * @group Mifare Ultralight
   * @returns The version of actived slot.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.cmdMfuGetEmuVersion()
   *   console.log(data.toString('hex')) // '0004040201001103'
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetEmuVersion (this: ChameleonUltra): Promise<Buffer | undefined> {
    const cmd = Cmd.MF0_NTAG_GET_VERSION_DATA // cmd = 4023
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    const { data } = await readResp()
    return data.length > 0 ? data : undefined
  }

  /**
   * Set the version of actived slot. The version is used to retrieve information on the NTAG family, the product version, storage size and other product data required to identify the specific NTAG21x.
   * @param version - The version of actived slot.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdMfuSetEmuVersion(Buffer.from('0004040201001103', 'hex'))
   * })(vm.ultra)
   * ```
   */
  async cmdMfuSetEmuVersion (this: ChameleonUltra, version: Buffer): Promise<void> {
    bufIsLenOrFail(version, 8, 'version')
    const cmd = Cmd.MF0_NTAG_SET_VERSION_DATA // cmd = 4024
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: version })
    await readResp()
  }

  /**
   * Get the signature of actived slot. NTAG21x features a cryptographically supported originality check. The signature is used to verify with a certain confidence that the tag is using an IC manufactured by NXP Semiconductors. The signature digital is based on standard Elliptic Curve Cryptography (curve name secp128r1), according to the ECDSA algorithm.
   * @group Mifare Ultralight
   * @returns The signature of actived slot.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.cmdMfuGetEmuSignature()
   *   console.log(data.toString('hex')) // '0000000000000000000000000000000000000000000000000000000000000000'
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetEmuSignature (this: ChameleonUltra): Promise<Buffer | undefined> {
    const cmd = Cmd.MF0_NTAG_GET_SIGNATURE_DATA // cmd = 4025
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    const { data } = await readResp()
    return data.length > 0 ? data : undefined
  }

  /**
   * Set the signature of actived slot. NTAG21x features a cryptographically supported originality check. The signature is used to verify with a certain confidence that the tag is using an IC manufactured by NXP Semiconductors. The signature digital is based on standard Elliptic Curve Cryptography (curve name secp128r1), according to the ECDSA algorithm.
   * @param signature - The signature. The signature must be a 32 bytes Buffer.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const signature = Buffer.from('0000000000000000000000000000000000000000000000000000000000000000', 'hex')
   *   await ultra.cmdMfuSetEmuSignature(signature)
   * })(vm.ultra)
   * ```
   */
  async cmdMfuSetEmuSignature (this: ChameleonUltra, signature: Buffer): Promise<void> {
    bufIsLenOrFail(signature, 32, 'signature')
    const cmd = Cmd.MF0_NTAG_SET_SIGNATURE_DATA // cmd = 4026
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: signature })
    await readResp()
  }

  /**
   * Read the counter and tearing of actived slot.
   *
   * NTAG21x features a NFC counter function. The NFC counter is enabled or disabled with the NFC_CNT_EN bit. This function enables NTAG21x to automatically increase the 24 bit counter value, triggered by the first valid READ or FAST_READ command after the NTAG21x tag is powered by an RF field.
   * @param addr - The index of the counter in the slot. NTAG213/215/216 keep their only counter at `0` here, although a reader addresses it as `2`.
   * @group Mifare Ultralight
   * @returns
   * - counter: The counter of the specified address.
   * - tearing: The tearing flag of the specified address, as a boolean rather than the byte a tag answers with. Not to be trusted — see the remark below.
   * @remarks
   * `tearing` is not the tearing flag on current firmware ([#278](https://github.com/taichunmin/chameleon-ultra.js/issues/278)). The emulator packs the tearing flag and the failed `PWD_AUTH` count into one byte of the counter page, and this command's handler masks the count rather than the flag, so what comes back is:
   *
   * - at `addr` `0`, whether a `PWD_AUTH` has failed since the last successful one, and then only on a slot whose `AUTHLIM` is set — the emulator counts a failed attempt only when there is a limit to count it against. It is the same count {@link ChameleonUltra.cmdMfuResetEmuAuthFailedCounter} returns and clears, which is where it is kept;
   * - at `addr` `1` and `2`, always `false`, because nothing writes that count there.
   *
   * So on a slot left at the factory `AUTHLIM` of `0` it is `false` at every address, whatever happened. A real tearing event raises the flag the other half of the byte holds, so it is invisible either way. There is no runtime signal to anchor a workaround to, either: a wrong answer is a well-formed boolean and looks exactly like a right one. Reading a **physical** tag is unaffected — {@link ChameleonUltra.mfuReadTearing} asks the tag itself over `CHECK_TEARING_EVENT`, which the emulator answers from the correct half of the byte.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMfuGetEmuCounter(0))
   *   // { "counter": 0, "tearing": false }
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetEmuCounter (this: ChameleonUltra, addr: number): Promise<{ counter?: number, tearing?: boolean }> {
    if (!_.includes([0, 1, 2], addr)) throw new TypeError('Invalid addr')
    const cmd = Cmd.MF0_NTAG_GET_COUNTER_DATA // cmd = 4027
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!B', addr) })
    const { data } = await readResp()
    if (data.length !== 4) return { counter: undefined, tearing: undefined }
    const [counter, tearing] = [data.readUIntBE(0, 3), data[3] === 0x00]
    return { counter, tearing }
  }

  /**
   * Set the counter and reset tearing of actived slot.
   *
   * NTAG21x features a NFC counter function. The NFC counter is enabled or disabled with the NFC_CNT_EN bit. This function enables NTAG21x to automatically increase the 24 bit counter value, triggered by the first valid READ or FAST_READ command after the NTAG21x tag is powered by an RF field.
   * @param opts.addr - The index of the counter in the slot, default is `0`. NTAG213/215/216 keep their only counter at `0` here, although a reader addresses it as `2`.
   * @param opts.counter - The counter to be write. The counter must be a 24-bit unsigned integer.
   * @param opts.resetTearing - `true` to reset tearing.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdMfuSetEmuCounter({ addr: 0, counter: 1 })
   *   console.log(await ultra.cmdMfuGetEmuCounter(0))
   *   // { "counter": 1, "tearing": false }
   * })(vm.ultra)
   * ```
   */
  async cmdMfuSetEmuCounter (this: ChameleonUltra, opts: {
    addr?: number
    counter?: number
    resetTearing?: boolean
  }): Promise<void> {
    const { addr = 0, counter = 0, resetTearing = false } = opts
    if (!_.includes([0, 1, 2], addr)) throw new TypeError('Invalid addr')
    if (!_.isSafeInteger(counter) || !_.inRange(counter, 0x1000000)) throw new TypeError('Invalid counter')
    const data = new Buffer(4)
    data[0] = (resetTearing ? 0x80 : 0x00) + addr
    data.writeUIntBE(counter, 1, 3)
    const cmd = Cmd.MF0_NTAG_SET_COUNTER_DATA // cmd = 4028
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data })
    await readResp()
  }

  /**
   * Reset the authentication failed counter of actived slot.
   * @group Mifare Ultralight
   * @returns The original value of the unsuccessful auth counter before reset.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMfuResetEmuAuthFailedCounter()) // 0
   * })(vm.ultra)
   * ```
   */
  async cmdMfuResetEmuAuthFailedCounter (this: ChameleonUltra): Promise<number> {
    const cmd = Cmd.MF0_NTAG_RESET_AUTH_CNT // cmd = 4029
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0]
  }

  /**
   * Get the number of pages the emulator of the actived slot holds, which can be fewer than the product's page count in {@link MfuMaxPage}.
   * @group Mifare Ultralight
   * @returns The number of pages the emulator of the actived slot holds.
   * @remarks
   * Returning 36 pages is a known issue of the firmware implementation of MIFARE Ultralight C, please refer to [#252](https://github.com/taichunmin/chameleon-ultra.js/issues/252) for more information.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMfuGetEmuPageSize()) // 135
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetEmuPageSize (this: ChameleonUltra): Promise<number> {
    const cmd = Cmd.MF0_NTAG_GET_PAGE_COUNT // cmd = 4030
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    const pageSize = (await readResp()).data[0]
    if (pageSize === 36) this.$emitDebug('mfu', `cmdMfuGetEmuPageSize() returning ${pageSize} pages is a known issue of the firmware implementation of MIFARE Ultralight C, please refer to https://github.com/taichunmin/chameleon-ultra.js/issues/252`)
    return pageSize
  }

  /**
   * Get the emulator write mode in the actived slot.
   * @group Mifare Ultralight
   * @returns The emulator write mode in the actived slot.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { MfuEmuWriteMode } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   console.log(MfuEmuWriteMode[await ultra.cmdMfuGetEmuWriteMode()]) // 135
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetEmuWriteMode (this: ChameleonUltra): Promise<MfuEmuWriteMode> {
    const cmd = Cmd.MF0_NTAG_GET_WRITE_MODE // cmd = 4031
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0]
  }

  /**
   * Set the emulator write mode of actived slot.
   * @param mode - The emulator write mode of actived slot.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { MfuEmuWriteMode } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdMfuSetEmuWriteMode(MfuEmuWriteMode.NORMAL)
   * })(vm.ultra)
   * ```
   */
  async cmdMfuSetEmuWriteMode (this: ChameleonUltra, mode: MfuEmuWriteMode): Promise<void> {
    if (!isMfuEmuWriteMode(mode)) throw new TypeError('Invalid mode')
    const cmd = Cmd.MF0_NTAG_SET_WRITE_MODE // cmd = 4032
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!B', mode) })
    await readResp()
  }

  /**
   * Set the emulator write mode of actived slot.
   * @deprecated Renamed, Use {@link ChameleonUltra.cmdMfuSetEmuWriteMode | `cmdMfuSetEmuWriteMode()`} instead.
   * @group Alias Methods
   */
  get cmdMfuSetWriteMode (): this['cmdMfuSetEmuWriteMode'] {
    return this.cmdMfuSetEmuWriteMode.bind(this as unknown as ChameleonUltra)
  }

  /**
   * Enable/disable the AUTH logger of NTAG emulator.
   * @param enable - `true` to enable the detection, `false` to disable the detection.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdMfuSetEmuDetectionEnable(true)
   * })(vm.ultra)
   * ```
   */
  async cmdMfuSetEmuDetectionEnable (this: ChameleonUltra, enable: boolean | number): Promise<void> {
    if (_.isNil(enable)) throw new TypeError('enable is required')
    const cmd = Cmd.MF0_NTAG_SET_DETECTION_ENABLE // cmd = 4033
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!?', enable) })
    await readResp()
  }

  /**
   * Enable/disable the AUTH logger of NTAG emulator.
   * @deprecated Renamed, Use {@link ChameleonUltra.cmdMfuSetEmuDetectionEnable | `cmdMfuSetEmuDetectionEnable()`} instead.
   * @group Alias Methods
   */
  get cmdMfuSetDetectionEnable (): this['cmdMfuSetEmuDetectionEnable'] {
    return this.cmdMfuSetEmuDetectionEnable.bind(this as unknown as ChameleonUltra)
  }

  /**
   * Get the AUTH log count of NTAG emulator.
   * @returns The count of AUTH logs.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMfuGetEmuDetectionCount()) // 0
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetEmuDetectionCount (this: ChameleonUltra): Promise<number> {
    const cmd = Cmd.MF0_NTAG_GET_DETECTION_COUNT // cmd = 4034
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data.readUInt32BE()
  }

  /**
   * Get the AUTH log count of NTAG emulator.
   * @deprecated Renamed, Use {@link ChameleonUltra.cmdMfuGetEmuDetectionCount | `cmdMfuGetEmuDetectionCount()`} instead.
   * @group Alias Methods
   * @returns The count of AUTH logs.
   */
  get cmdMfuGetDetectionCount (): this['cmdMfuGetEmuDetectionCount'] {
    return this.cmdMfuGetEmuDetectionCount.bind(this as unknown as ChameleonUltra)
  }

  /**
   * Get the AUTH log of NTAG emulator.
   * @param offset - The start log of detections to be get.
   * @returns The AUTH logs.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const pwds = await ultra.cmdMfuGetEmuDetectionLogs(0)
   *   console.log(pwds[0]?.toString('hex')) // 'AA55AA55'
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetEmuDetectionLogs (this: ChameleonUltra, offset: number = 0): Promise<Buffer[]> {
    if (!_.isSafeInteger(offset)) throw new TypeError('Invalid offset')
    const cmd = Cmd.MF0_NTAG_GET_DETECTION_LOG // cmd = 4035
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!I', offset) })
    return (await readResp()).data.chunk(4)
  }

  /**
   * Get the AUTH log of NTAG emulator.
   * @deprecated Renamed, Use {@link ChameleonUltra.cmdMfuGetEmuDetectionLogs | `cmdMfuGetEmuDetectionLogs()`} instead.
   * @group Alias Methods
   * @returns The AUTH logs.
   */
  get cmdMfuGetDetectionLogs (): this['cmdMfuGetEmuDetectionLogs'] {
    return this.cmdMfuGetEmuDetectionLogs.bind(this as unknown as ChameleonUltra)
  }

  /**
   * Get the AUTH logger of NTAG emulator is enabled or not.
   * @returns `true` if the feature of mifare MFKey32 detections is enabled, otherwise return `false`.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMfuGetEmuDetectionEnable()) // false
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetEmuDetectionEnable (this: ChameleonUltra): Promise<boolean> {
    const cmd = Cmd.MF0_NTAG_GET_DETECTION_ENABLE // cmd = 4036
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0] === 1
  }

  /**
   * Get the AUTH logger of NTAG emulator is enabled or not.
   * @deprecated Renamed, Use {@link ChameleonUltra.cmdMfuGetEmuDetectionEnable | `cmdMfuGetEmuDetectionEnable()`} instead.
   * @group Alias Methods
   * @returns `true` if the feature of mifare MFKey32 detections is enabled, otherwise return `false`.
   */
  get cmdMfuGetDetectionEnable (): this['cmdMfuGetEmuDetectionEnable'] {
    return this.cmdMfuGetEmuDetectionEnable.bind(this as unknown as ChameleonUltra)
  }

  /**
   * Get configuration of NTAG emulator.
   * @returns The configuration of NTAG emulator.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdMfuGetEmuSettings())
   *   /*
   *   {
   *     "detection": false,
   *     "uid": true,
   *     "write": 0
   *   }
   *   *\/
   * })(vm.ultra)
   * ```
   */
  async cmdMfuGetEmuSettings (this: ChameleonUltra): Promise<{
    detection: boolean
    uid: boolean
    write: MfuEmuWriteMode
  }> {
    const cmd = Cmd.MF0_NTAG_GET_EMULATOR_CONFIG // cmd = 4037
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return MfuEmuSettings.fromCmd4037((await readResp()).data)
  }

  /**
   * A protected memory area can be accessed only after a successful password verification using the PWD_AUTH command. The AUTH0 configuration byte defines the protected area. It specifies the first page that the password mechanism protects. The level of protection can be configured using the PROT bit either for write protection or read/write protection. The PWD_AUTH command takes the password as parameter and, if successful, returns the password authentication acknowledge, PACK. By setting the AUTHLIM configuration bits to a value larger than 000b, the number of unsuccessful password verifications can be limited. Each unsuccessful authentication is then counted in a counter featuring anti-tearing support. After reaching the limit of unsuccessful attempts, the memory access specified in PROT, is no longer possible.
   * @param opts.autoSelect - `true` to enable auto-select, `false` to disable auto-select.
   * @param opts.keepRfField - `true` to keep RF field after auth, `false` to disable RF field.
   * @param opts.key - The password to be verified. The password must be a 4 bytes Buffer.
   * @group Mifare Ultralight
   * @returns The password authentication acknowledge, PACK
   * @throws If `opts.key` is 16 bytes, i.e. a MIFARE Ultralight C 3DES key.
   * @remarks
   * Only the 4-byte `PWD_AUTH` password is supported; a 16-byte MIFARE Ultralight C 3DES key is rejected, please refer to [#252](https://github.com/taichunmin/chameleon-ultra.js/issues/252) for more information.
   */
  async mfuAuth (this: ChameleonUltra, opts: {
    autoSelect?: boolean
    keepRfField?: boolean
    key: Buffer
    timeout?: number
  }): Promise<Buffer> {
    try {
      const { autoSelect = true, keepRfField = true, key, timeout } = opts
      if (!Buffer.isBuffer(key)) throw new TypeError('key must be a Buffer')
      if (key.length === 16) throw new Error('auth Ultralight-C is not implemented')
      if (key.length !== 4) throw new Error('key must be a 4 bytes Buffer.')
      const resp = await this.cmdHf14aRaw({
        appendCrc: true,
        autoSelect,
        data: Buffer.pack(`!B${key.length}s`, MfuCmd.PWD_AUTH, key),
        keepRfField,
        waitResponse: true,
        timeout,
      })
      try {
        return mfuCheckRespNakCrc16a(resp)
      } catch (err) {
        const resp = err?.data?.resp
        if (resp.length === 1 && resp[0] === 0x04) err.status = UltraResCode.MF_ERR_AUTH
        throw err
      }
    } catch (err) {
      throw new Error(`Auth failed: ${err.message}`, { cause: err })
    }
  }

  /**
   * Read 4 pages (16 bytes) from Mifare Ultralight
   * @param opts.start - start page address
   * @param opts.key - The password to be verified. The password must be a 4 bytes Buffer.
   * @returns 4 pages (16 bytes)
   * @group Mifare Ultralight
   * @see [MF0ICU1 MIFARE Ultralight contactless single-ticket IC](https://www.nxp.com/docs/en/data-sheet/MF0ICU1.pdf#page=16)
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.mfuReadPages({ start: 0 })
   *   console.log(data.toString('hex')) // '040dc445420d2981e7480000e1100600'
   * })(vm.ultra)
   * ```
   */
  async mfuReadPages (this: ChameleonUltra, opts: { key?: Buffer, start: number, timeout?: number }): Promise<Buffer> {
    const { key, start, timeout } = opts
    if (!_.isSafeInteger(start)) throw new TypeError('Invalid start')
    if (!_.isNil(key)) await this.mfuAuth({ keepRfField: true, key })
    return await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: _.isNil(key),
      checkResponseCrc: true,
      data: Buffer.pack('!BB', MfuCmd.READ, start),
      timeout,
    })
  }

  /**
   * Read multiple pages from start to end. For example if the start address is 0x03 and the end address is 0x07 then pages 0x03, 0x04, 0x05, 0x06 and 0x07 are returned. If the addressed page is outside of accessible area, NTAG21x replies a NAK.
   * @param opts.start - start page address
   * @param opts.end - end page address
   * @param opts.key - The password to be verified. The password must be a 4 bytes Buffer.
   * @returns 4 pages (16 bytes)
   * @group Mifare Ultralight
   * @see [MF0ICU1 MIFARE Ultralight contactless single-ticket IC](https://www.nxp.com/docs/en/data-sheet/MF0ICU1.pdf#page=16)
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.mfuFastReadPages({ start: 0, end: 3 })
   *   console.log(data.toString('hex')) // '047c79896cb62a8171480000e1103e00'
   * })(vm.ultra)
   * ```
   */
  async mfuFastReadPages (this: ChameleonUltra, opts: { key?: Buffer, start: number, end: number, timeout?: number }): Promise<Buffer> {
    const { end, key, start, timeout } = opts
    if (!_.isSafeInteger(start) || start < 0 || start > end) throw new TypeError('Invalid start')
    if (!_.isSafeInteger(end) || end < start || end > 0xFF) throw new TypeError('Invalid end')
    if (!_.isNil(key)) await this.mfuAuth({ keepRfField: true, key })
    return await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: _.isNil(key),
      checkResponseCrc: true,
      data: Buffer.pack('!BBB', MfuCmd.FAST_READ, start, end),
      timeout,
    })
  }

  /**
   * Detect Mifare Ultralight tag and return the tag infomation.
   * @returns The tag infomation of detected tag.
   * @group Mifare Ultralight
   * @see [Proxmark3 `hf mfu info`](https://github.com/RfidResearchGroup/proxmark3/blob/4e0d4d3ad454285e62fc1a22c2ef3adda508ed01/client/src/cmdhfmfu.c#L2089)
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { NxpMfuTypeName } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const NxpMfuType = await ultra.mfuDetectTagType()
   *   console.log(`tagType = ${NxpMfuTypeName.get(NxpMfuType)}`)
   * })(vm.ultra)
   * ```
   */
  async mfuDetectTagType (this: ChameleonUltra): Promise<NxpMfuType> {
    const timeout = 500
    const tags = await this.cmdHf14aScan()
    if (tags.length > 1) throw new Error('More than one tag detected.')
    else if (tags.length === 0) throw new Error('Tag not found.')

    const tag = tags[0]
    if (!(tag.atqa.readUint16LE(0) === 0x0044 && tag.sak[0] === 0x00)) throw new Error(`Unknown tag: atqa = ${toUpperHex(tag.atqa.toReversed())}, sak = ${toUpperHex(tag.sak)}`)

    if (tag.uid[0] === 0x05) { // Infinition MY-D tests, Exam high nibble
      const nib = tag.uid[1] >>> 4
      if (nib === 1) return NxpMfuType.MY_D
      else if (nib === 2) return NxpMfuType.MY_D_NFC
      else if (nib === 3) return NxpMfuType.MY_D_MOVE
      else if (nib === 7) return NxpMfuType.MY_D_MOVE_LEAN
      else return NxpMfuType.UNKNOWN
    }

    // try GET_VERSION cmd
    // const ver1 = await this.mfuGetVersion({ timeout }).catch(err => { this.$emitErr(err) })
    const ver1 = await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: true,
      data: Buffer.pack('!B', MfuCmd.GET_VERSION),
      timeout,
    }).catch(err => { this.$emitErr(err) })
    // console.log(`ver1 = ${ver1?.toString('hex')}`)

    if (Buffer.isBuffer(ver1)) {
      if (ver1.length === 10) {
        let tagType: NxpMfuType | undefined
        tagType = MfuVerToNxpMfuType.get(toUpperHex(ver1.subarray(0, 8)))
        if (!_.isNil(tagType)) return tagType
        tagType = MfuVerToNxpMfuType.get(toUpperHex(ver1.subarray(0, 7)))
        if (!_.isNil(tagType)) return tagType
        if (ver1[2] === 0x04) return NxpMfuType.NTAG
        if (ver1[2] === 0x03) return NxpMfuType.UL_EV1
      } else if (ver1.length === 1) return NxpMfuType.UL_C
      else if (ver1.length === 0) return NxpMfuType.UL
      else return NxpMfuType.UNKNOWN
    }

    // try TDES_AUTH cmd (should has resp if it is a Ultralight-C)
    const auth1 = await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: true,
      data: Buffer.pack('!B', MfuCmd.TDES_AUTH),
      timeout,
    }).catch(err => { this.$emitErr(err) })
    // console.log(`auth1 = ${auth1?.toString('hex')}`)
    if (Buffer.isBuffer(auth1)) return NxpMfuType.UL_C

    // try read page 0x26 (should error if it is a Ultralight)
    const read1 = await this.mfuReadPages({ start: 0x26, timeout }).catch(err => { this.$emitErr(err) })
    // console.log(`read1 = ${read1?.toString('hex')}`)
    if ((read1?.length ?? 0) === 0) return NxpMfuType.UL

    // try read page 0x30 (should error if it is a ntag203)
    const read2 = await this.mfuReadPages({ start: 0x30, timeout }).catch(err => { this.$emitErr(err) })
    // console.log(`read2 = ${read2?.toString('hex')}`)
    if ((read2?.length ?? 0) === 0) return NxpMfuType.NTAG_203

    return NxpMfuType.UNKNOWN
  }

  /**
   * Read the dump of Mifare Ultralight tag.
   * @param opts.key - The key to read pages if tag is read protected.
   * @param opts.start - The first page to read, between `0` and `0xFF`. Default is `0`.
   * @param opts.end - The page to stop before, between `start` and `0x100`. Default is `0x100`.
   * @param opts.maxRetry - How many times the read of each page is retried after the RF link fails, default is `3`. Set `0` to disable. A page or key the tag refuses, or a lost device, is never retried.
   * @returns
   * - `data`: The pages from `start` to `end`, zero-filled where a page was not read.
   * - `success`: Whether each page was read. A page the tag refuses, or that still fails on the RF link after `maxRetry`, is skipped. Reading stops at a refused key or a lost device, leaving the rest `false`.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { data, success } = await ultra.mfuReadDump({ end: 0x2D })
   *   console.log(`Read ${_.sumBy(success, Number)} of ${success.length} pages.`) // Read 45 of 45 pages.
   *   return data
   * })(vm.ultra)
   * ```
   */
  async mfuReadDump (this: ChameleonUltra, opts: {
    key?: Buffer
    end?: number
    maxRetry?: number
    start?: number
  } = {}): Promise<{ data: Buffer, success: boolean[] }> {
    const { key, end = 0x100, maxRetry = 3, start = 0 } = opts
    if (!_.isSafeInteger(start) || start < 0 || start > 0xFF) throw new TypeError('Invalid start')
    if (!_.isSafeInteger(end) || end < start || end > 0x100) throw new TypeError('Invalid end')
    if (!_.isSafeInteger(maxRetry) || maxRetry < 0) throw new TypeError('Invalid maxRetry')
    const data = new Buffer(4 * (end - start))
    const success = _.times(end - start, () => false)
    let offset = 0 // pages from start
    while (offset < success.length) {
      let buf1 = new Buffer() // stays empty if the page is refused or given up on
      for (let retry = 0; retry <= maxRetry; retry++) {
        try {
          buf1 = (await this.mfuReadPages({ key, start: start + offset })).subarray(0, (success.length - offset) * 4)
          break
        } catch (err) {
          this.$emitErr(err)
          // a refused key or a lost device ends the read; a retry would reconnect
          if (!isMfuRfErr(err) || !this.isConnected()) return { data, success }
        }
      }
      if (!this.isConnected()) break // the next read would reconnect
      if (buf1.length === 0) { // refused or given up on: skip it
        offset++
        continue
      }
      data.set(buf1, offset * 4)
      success.fill(true, offset, offset + buf1.length / 4)
      offset += buf1.length / 4
    }
    return { data, success }
  }

  /**
   * Assert the tag type of actived slot is Mifare Ultralight like. Throw an error if the tag type is not Mifare Ultralight like.
   * @returns The tag type of actived slot.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const tagType = await ultra.mfuAssertEmuTagType()
   *   console.log(TagType[tagType]) // '040dc445420d2981e7480000e1100600'
   * })(vm.ultra)
   * ```
   */
  async mfuAssertEmuTagType (this: ChameleonUltra): Promise<TagType> {
    const slot = await this.cmdSlotGetActive()
    const slotInfo = await this.cmdSlotGetInfo()
    const { hfTagType } = slotInfo[slot]
    if (!isMfuEmuTagType(hfTagType)) throw new Error(`Invalid tagType: ${TagType[hfTagType]}`)
    return hfTagType
  }

  /**
   * Get the mifare ultralight settings of actived emulator slot.
   * @group Mifare Ultralight
   * @returns
   * - counters: The value of the NFC one-way counter.
   * - magic: The magic mode.
   * - pageSize: The page size.
   * - signature: The IC specific, 32-byte ECC signature.
   * - tearing: The tearing flag of the first counter address that answered, taken from {@link ChameleonUltra.cmdMfuGetEmuCounter} and not to be trusted for the reason its remark gives.
   * - version: The version information for the specific NTAG21x type.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.mfuGetEmuSettings()
   *   console.log(data)
   * })(vm.ultra)
   * ```
   */
  async mfuGetEmuSettings (this: ChameleonUltra): Promise<{
    counters: Array<number | undefined>
    magic?: boolean
    pageSize?: number
    signature?: Buffer
    tearing?: boolean
    version?: Buffer
  }> {
    await this.mfuAssertEmuTagType()
    const catchErr = (err: Error): undefined => { this.$emitErr(err) }
    const magic = await this.cmdMfuGetEmuMagicMode().catch(catchErr)
    const pageSize = await this.cmdMfuGetEmuPageSize().catch(catchErr)
    const signature = await this.cmdMfuGetEmuSignature().catch(catchErr)
    const version = await this.cmdMfuGetEmuVersion().catch(catchErr)
    let tearing: boolean | undefined
    const counters: Array<number | undefined> = []
    for (let i = 0; i < 3; i++) {
      const counter = await this.cmdMfuGetEmuCounter(i).catch(catchErr)
      counters.push(counter?.counter)
      tearing ??= counter?.tearing
    }
    return { counters, magic, pageSize, signature, tearing, version }
  }

  /**
   * The READ_CNT command is used to read out the current value of the NFC one-way counter of the Mifare Ultralight. The command has a single argument specifying the counter number and returns the 24-bit counter value of the corresponding counter. If the NFC_CNT_PWD_PROT bit is set to 1b the counter is password protected and can only be read with the READ_CNT command after a previous valid password authentication.
   * @param opts.addr - The counter addr to read. Must be `0`, `1` or `2`. Default is `2`.
   * @param opts.key - The password to be verified. The password must be a 4 bytes Buffer.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const cnt = await ultra.mfuReadCounter({ addr: 2 })
   *   console.log(cnt) // 0
   * })(vm.ultra)
   * ```
   */
  async mfuReadCounter (this: ChameleonUltra, opts: { addr?: number, key?: Buffer }): Promise<number> {
    const { addr = 2, key } = opts
    if (!_.includes([0, 1, 2], addr)) throw new TypeError('Invalid addr of counter')
    if (!_.isNil(key)) await this.mfuAuth({ keepRfField: true, key })
    const resp = await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: _.isNil(key),
      waitResponse: true,
      data: Buffer.pack('!BB', MfuCmd.READ_CNT, addr),
    })
    return mfuCheckRespNakCrc16a(resp).readUintLE(0, 3)
  }

  /**
   * The CHECK_TEARING_EVENT command reads the valid flag of one NFC one-way counter, which says whether that counter was interrupted part-way through an increment and so cannot be trusted. The command has a single argument specifying the counter address.
   *
   * Unlike {@link ChameleonUltra.mfuReadCounter}, this takes no key: `NFC_CNT_PWD_PROT` gates `READ_CNT` alone, so the valid flag is readable whether or not the counter beside it is.
   * @param opts.addr - The counter addr to read. Must be `0`, `1` or `2`. Default is `2`.
   * @returns The valid flag as the tag answered it, raw rather than decoded: `0xBD` is what a counter with no tearing event replies.
   * @group Mifare Ultralight
   * @see [MF0ULX1](https://www.nxp.com/docs/en/data-sheet/MF0ULX1.pdf) §10.10 "CHECK_TEARING_EVENT", and [`ulev1_readTearing()` | RfidResearchGroup/proxmark3](https://github.com/RfidResearchGroup/proxmark3/blob/da509461b734a61994f8e430e3151e9084bf9718/client/src/cmdhfmfu.c#L774), which its `hf mfu dump` reads beside each counter's value and which likewise takes no key.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const tearing = await ultra.mfuReadTearing({ addr: 2 })
   *   console.log(tearing) // 189, which is 0xBD: no tearing event
   * })(vm.ultra)
   * ```
   */
  async mfuReadTearing (this: ChameleonUltra, opts: { addr?: number } = {}): Promise<number> {
    const { addr = 2 } = opts
    if (!_.includes([0, 1, 2], addr)) throw new TypeError('Invalid addr of counter')
    const resp = await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: true,
      waitResponse: true,
      data: Buffer.pack('!BB', MfuCmd.CHECK_TEARING_EVENT, addr),
    })
    return mfuCheckRespNakCrc16a(resp)[0]
  }

  /**
   * The READ_SIG command returns an IC specific, 32-byte ECC signature, to verify NXP Semiconductors as the silicon vendor. The signature is programmed at chip production and cannot be changed afterwards.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.mfuReadSignature()
   *   console.log(data.toString('base64url')) // 'w9dq8MPprf1Ro-C1si32rg3y7cO8UChrtXlNyjLScS4'
   * })(vm.ultra)
   * ```
   */
  async mfuReadSignature (this: ChameleonUltra): Promise<Buffer> {
    const resp = await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: true,
      data: Buffer.pack('!BB', MfuCmd.READ_SIG, 0x00),
    })
    return mfuCheckRespNakCrc16a(resp)
  }

  /**
   * The GET_VERSION command is used to retrieve information on the NTAG family, the product version, storage size and other product data required to identify the specific NTAG21x. This command is also available on other NTAG products to have a common way of identifying products across platforms and evolution steps. The GET_VERSION command has no arguments and replies the version information for the specific NTAG21x type.
   * @group Mifare Ultralight
   * @returns
   * -  response for NTAG213, NTAG215 and NTAG216
   *
   * | Byte no. | Description | NTAG213 | NTAG215 | NTAG216 | Interpretation |
   * | --- | --- | --- | --- | --- | --- |
   * | 0 | fixed Header | 0x00 | 0x00 | 0x00 |  |
   * | 1 | vendor ID | 0x04 | 0x04 | 0x04 | NXP Semiconductors |
   * | 2 | product type | 0x04 | 0x04 | 0x04 | NTAG |
   * | 3 | product subtype | 0x02 | 0x02 | 0x02 | 50 pF |
   * | 4 | major product version | 0x01 | 0x01 | 0x01 | 1 |
   * | 5 | minor product version | 0x00 | 0x00 | 0x00 | V0 |
   * | 6 | storage size | 0x0F | 0x11 | 0x13 | [reference](https://www.nxp.com/docs/en/data-sheet/NTAG213_215_216.pdf#page=36) |
   * | 7 | protocol | 0x03 | 0x03 | 0x03 | ISO/IEC 14443-3 compliant |
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const data = await ultra.mfuGetVersion()
   *   console.log(data.toString('hex')) // '0004040201001103'
   * })(vm.ultra)
   * ```
   */
  async mfuGetVersion (this: ChameleonUltra, opts: { timeout?: number } = {}): Promise<Buffer> {
    const resp = await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: true,
      data: Buffer.pack('!B', MfuCmd.GET_VERSION),
      timeout: opts.timeout,
    })
    return mfuCheckRespNakCrc16a(resp)
  }

  /**
   * Write 1 page (4 bytes) to Mifare Ultralight
   * @param opts.start - start page address
   * @param opts.data - `4 bytes`, the page data to be written.
   * @param opts.key - The password to be verified. The password must be a 4 bytes Buffer.
   * @throws This command will throw an error if the tag does not acknowledge the write.
   * @group Mifare Ultralight
   * @see [MF0ICU1 MIFARE Ultralight contactless single-ticket IC](https://www.nxp.com/docs/en/data-sheet/MF0ICU1.pdf#page=17)
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.mfuWritePage({ start: 9, data: Buffer.from('00000000', 'hex') })
   * })(vm.ultra)
   * ```
   */
  async mfuWritePage (this: ChameleonUltra, opts: { data: Buffer, key?: Buffer, start: number }): Promise<void> {
    const { data, key, start } = opts
    if (!_.isSafeInteger(start)) throw new TypeError('Invalid start')
    bufIsLenOrFail(data, 4, 'data')
    if (!_.isNil(key)) await this.mfuAuth({ keepRfField: true, key })
    // checkResponseCrc would drop the 4-bit ACK / NAK
    const resp = await this.cmdHf14aRaw({
      appendCrc: true,
      autoSelect: _.isNil(key),
      data: Buffer.pack('!BB4s', MfuCmd.WRITE, start, data),
    })
    if (resp.length === 1 && resp[0] === MFU_ACK) return
    const msg = resp.length === 1 ? `received NAK 0x${toUpperHex(resp)}` : 'unexpected resp'
    throw _.merge(new Error(msg), { status: UltraResCode.HF_ERR_STAT, data: { resp } })
  }

  /**
   * Get the mifare ultralight emulator data of actived slot.
   *
   * The dump is always the product's page count × 4 bytes ({@link MfuMaxPage}); pages the emulator does not hold are zero padding, and {@link ChameleonUltra.cmdMfuGetEmuPageSize} says how many leading pages are real ([#252](https://github.com/taichunmin/chameleon-ultra.js/issues/252)).
   * @returns The mifare ultralight emulator data of actived slot.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const dump = await ultra.mfuReadEmuDump()
   *   console.log(`Read ${dump.length} bytes.`)
   * })(vm.ultra)
   * ```
   */
  async mfuReadEmuDump (this: ChameleonUltra): Promise<Buffer> {
    const tagType = await this.mfuAssertEmuTagType()
    const maxPage = MfuMaxPage.get(tagType)
    if (_.isNil(maxPage)) throw new Error(`Unknown page count of tagType = ${TagType[tagType]}`)
    const dump = new Buffer(maxPage * 4) // sized by the product, zero-filled
    const emuPageCount = Math.min(await this.cmdMfuGetEmuPageSize(), maxPage) // the emulator may hold fewer
    for (let i = 0; i < emuPageCount; i += 128) { // max length of resp is 512 bytes
      const buf1 = dump.subarray(i * 4)
      buf1.set(await this.cmdMfuReadEmuPage(i, Math.min(128, emuPageCount - i)))
    }
    return dump
  }

  /**
   * Write new dump to the actived slot.
   *
   * The dump is truncated to the pages the emulator holds, so one sized by the product's page count ({@link MfuMaxPage}) is always accepted; any pages beyond that are dropped ([#252](https://github.com/taichunmin/chameleon-ultra.js/issues/252)).
   * @param dump - New dump to be write to actived slot.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const dump = new Buffer(180) // Dump size of NTAG_213 is 45 pages, 180 bytes.
   *   dump.set(Buffer.from('04689571fa5c648042480fe0', 'hex'))
   *   dump.set(Buffer.from('040000ff00000000ffffffff', 'hex'), 164) // CFG0, CFG1 and PWD pages
   *   await ultra.mfuWriteEmuDump(dump)
   * })(vm.ultra)
   * ```
   */
  async mfuWriteEmuDump (this: ChameleonUltra, dump: Buffer): Promise<void> {
    const pageSize = await this.cmdMfuGetEmuPageSize()
    dump = dump.subarray(0, pageSize * 4) // truncate dump
    bufIsLenOrFail(dump, pageSize * 4, 'dump')
    for (let i = 0; i < pageSize; i += 127) { // max length of req is 512 bytes, (512 - 2) / 4 = 127
      const buf1 = dump.subarray(i * 4).subarray(0, 508) // 127 * 4
      await this.cmdMfuWriteEmuPage(i, buf1)
    }
  }

  /**
   * Generate the three UID pages (page `0` to page `2`) of a MIFARE Ultralight / NTAG dump.
   *
   * Both check bytes are always recomputed from `opts.uid`, so a check byte carried in the input is never trusted: a stale one breaks anti-collision and the tag stops answering a reader entirely.
   *
   * When a body is given, only the bytes the UID derives are written into it. The rest of page `2` — the internal byte and the static lock bytes — is left exactly as that body had it, so that editing a UID changes nothing else: a lock bit cannot be cleared on a real tag, and the internal byte belongs to the chip rather than to the identifier. Without a body there is nothing to keep, so the pages come out as they do on a tag fresh from the factory.
   * @param opts.body - If provided, the pages are written into the first 12 bytes of this buffer and it is returned as-is, with the rest of page `2` untouched. Pass a whole dump to fill its UID pages in place.
   * @param opts.uid - The `7 bytes` UID of the tag. Default to the UID the device's own factory reset uses.
   * @returns The buffer the pages were written into.
   * @group Mifare Ultralight
   * @see [MF0ICU2](https://www.nxp.com/docs/en/data-sheet/MF0ICU2.pdf) §7.5.1 "UID/serial number", which also fixes the second byte of page `2` as internal data — `0x48` here, the value the device's own factory reset writes.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const pages = ChameleonUltra.mfuGenUidPages({ uid: Buffer.from('046895FA5C6480', 'hex') })
   *   console.log(pages.toString('hex')) // '04689571fa5c648042480000'
   * })()
   * ```
   */
  static mfuGenUidPages (opts: {
    body?: Buffer
    uid?: Buffer
  } = {}): Buffer {
    const uid = opts.uid ?? MfuDefaultUid
    bufIsLenOrFail(uid, BYTES_PER_MFU_UID, 'uid')
    const isOwnBody = _.isNil(opts.body)
    const body = opts.body ?? new Buffer(MFU_UID_PAGES_LEN)
    if (!Buffer.isBuffer(body) || body.length < MFU_UID_PAGES_LEN) throw new TypeError(`body must be a Buffer with length of ${MFU_UID_PAGES_LEN} or more.`)
    // page 0 = uid[0:3] + BCC0, page 1 = uid[3:7], page 2 starts with BCC1
    body.pack('!3sB4sB',
      uid.subarray(0, 3),
      0x88 ^ uid[0] ^ uid[1] ^ uid[2],
      uid.subarray(3, 7),
      uid[3] ^ uid[4] ^ uid[5] ^ uid[6],
    )
    // with no body to keep, the pages are of no tag in particular, so they come out as one leaves the factory
    if (isOwnBody) body[MFU_INTERNAL_BYTE_OFFSET] = MFU_INTERNAL_BYTE
    return body
  }

  /**
   * Swap the endianness of each half of a MIFARE Ultralight C 3DES key, converting it between the byte order the tag is authenticated with and the byte order its key pages (`0x2C` to `0x2F`) store.
   *
   * The two orders are each other's swap, so this converts either way: give it a key read out of a dump to get one you can authenticate with, and vice versa.
   * @param key - The `16 bytes` 3DES key.
   * @returns A new buffer holding the key in the other byte order.
   * @group Mifare Ultralight
   * @see [MF0ICU2](https://www.nxp.com/docs/en/data-sheet/MF0ICU2.pdf) §7.5.7 "Programming of 3DES key to memory", whose worked example this is, and [`hf mfu wipe` | RfidResearchGroup/proxmark3](https://github.com/RfidResearchGroup/proxmark3/blob/86210615e2b4752e32e5e5669890eb2aeb69df6a/client/src/cmdhfmfu.c#L7975), which does the same swap — its own `SwapEndian64(key, 16, 8)` — to restore the factory key.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const key = Buffer.from('000102030405060708090A0B0C0D0E0F', 'hex')
   *   console.log(ChameleonUltra.mfuTdesKeySwapEndianness(key).toString('hex')) // '07060504030201000f0e0d0c0b0a0908'
   * })()
   * ```
   */
  static mfuTdesKeySwapEndianness (key: Buffer): Buffer {
    bufIsLenOrFail(key, BYTES_PER_MFU_TDES_KEY, 'key')
    const swapped = Buffer.from(key)
    swapped.subarray(0, 8).reverse()
    swapped.subarray(8, 16).reverse()
    return swapped
  }

  /**
   * Generate a blank dump: {@link MfuMaxPage} × 4 bytes, with valid UID pages and every page in its delivery state — which for the NTAG family means NDEF-formatted.
   * @param opts.tagType - Default to {@link TagType.NTAG_213 | `NTAG_213`}.
   * @param opts.key - The `4 bytes` PWD page. Default to {@link MfuDefaultKey}.
   * @param opts.pack - The `2 bytes` PACK page. Default to {@link MfuDefaultPack}.
   * @returns The blank dump.
   * @group Mifare Ultralight
   * @see Delivery state: [MF0ULX1](https://www.nxp.com/docs/en/data-sheet/MF0ULX1.pdf) Table 8, [NTAG210/212](https://www.nxp.com/docs/en/data-sheet/NTAG210_212.pdf) §8.5.6 and [NTAG213/215/216](https://www.nxp.com/docs/en/data-sheet/NTAG213_215_216.pdf) §8.5.6.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const dump = ChameleonUltra.mfuGenBlankDump({
   *     key: Buffer.from('12345678', 'hex'),
   *     pack: Buffer.from('ABCD', 'hex'),
   *     tagType: TagType.NTAG_213,
   *   })
   *   console.log(`${dump.length} bytes`) // 180 bytes
   *   console.log(dump.subarray(0xA4, 0xAC).toString('hex')) // '12345678abcd0000', the PWD and PACK pages
   * })()
   * ```
   */
  static mfuGenBlankDump (opts?: MfuGenBlankDumpOptsBase & { key?: Buffer, pack?: Buffer, tagType?: MfuTagTypeWithCfgPages }): Buffer

  /**
   * Generate a blank dump of an Ultralight C: 48 pages, with valid UID pages and every page in its delivery state.
   * @param opts.key - The `16 bytes` 3DES key, in the byte order the key pages store — {@link ChameleonUltra.mfuTdesKeySwapEndianness} converts the order you authenticate with. Default to {@link MfuDefaultTdesKey}.
   * @returns The blank dump.
   * @group Mifare Ultralight
   * @remarks All 48 pages are generated, key pages included, though the emulator currently holds fewer and drops them on write ([#252](https://github.com/taichunmin/chameleon-ultra.js/issues/252)).
   * @see Delivery state: [MF0ICU2](https://www.nxp.com/docs/en/data-sheet/MF0ICU2.pdf) §7.5.10.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const authKey = Buffer.from('000102030405060708090A0B0C0D0E0F', 'hex')
   *   const dump = ChameleonUltra.mfuGenBlankDump({
   *     key: ChameleonUltra.mfuTdesKeySwapEndianness(authKey),
   *     tagType: TagType.MF0_ICU2,
   *   })
   *   console.log(`${dump.length} bytes`) // 192 bytes
   *   console.log(dump.subarray(0x2C * 4).toString('hex')) // '07060504030201000f0e0d0c0b0a0908'
   * })()
   * ```
   */
  static mfuGenBlankDump (opts: MfuGenBlankDumpOptsBase & { key?: Buffer, tagType: TagType.MF0_ICU2 }): Buffer

  /**
   * Generate a blank dump of {@link TagType.MF0_ICU1 | `MF0_ICU1`}, or of a tag type only known at runtime — narrow the tag type first if you need to pass a key or a pack.
   * @param opts.tagType - Any of the nine tag types the `isMfuEmuTagType` guard accepts.
   * @returns The blank dump.
   * @throws Throws an error if the tag type turns out not to be one this device can emulate.
   * @group Mifare Ultralight
   * @see Delivery state: [MF0ICU1](https://www.nxp.com/docs/en/data-sheet/MF0ICU1.pdf).
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const dump = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU1 })
   *   console.log(`${dump.length} bytes`) // 64 bytes
   *   console.log(dump.subarray(12, 16).toString('hex')) // '00000000', page 3 is a blank OTP area
   * })()
   * ```
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const tagType = TagType[document.querySelector('select').value] // only known at runtime
   *   console.log(`${TagType[tagType]}: ${ChameleonUltra.mfuGenBlankDump({ tagType }).length} bytes`)
   * })()
   * ```
   */
  static mfuGenBlankDump (opts: MfuGenBlankDumpOptsBase & { tagType: TagType }): Buffer

  static mfuGenBlankDump (opts: {
    body?: Buffer
    cc?: Buffer
    key?: Buffer
    pack?: Buffer
    tagType?: TagType
    uid?: Buffer
  } = {}): Buffer {
    const tagType = opts.tagType ?? TagType.NTAG_213
    const dumpLen = mfuDumpLenOrFail(tagType)
    const body = opts.body ?? new Buffer(dumpLen)
    bufIsLenOrFail(body, dumpLen, 'body')
    // pages 0-2; a caller's body keeps its internal and static lock bytes
    if (_.isNil(opts.body)) body.set(MfuMixin.mfuGenUidPages({ uid: opts.uid }))
    else MfuMixin.mfuGenUidPages({ body, uid: opts.uid })
    // only the NTAG family leaves the factory NDEF-initialised, the rest leave page 3 a blank OTP area
    const deliveryPages = MfuDeliveryPagesByTagType.get(tagType)
    if (!_.isNil(deliveryPages)) body.set(deliveryPages, MFU_UID_PAGES_LEN) // pages 3 to 5
    else body.fill(0, MFU_UID_PAGES_LEN, MFU_UID_PAGES_LEN + BYTES_PER_MFU_PAGE) // blank OTP page 3
    if (!_.isNil(opts.cc)) {
      bufIsLenOrFail(opts.cc, 4, 'cc')
      body.set(opts.cc, MFU_UID_PAGES_LEN) // page 3
    }

    const firstCfgPage = MfuFirstCfgPageByTagType.get(tagType) ?? 0
    if (firstCfgPage > 0) {
      const key = opts.key ?? MfuDefaultKey
      bufIsLenOrFail(key, BYTES_PER_MFU_KEY, 'key')
      const pack = opts.pack ?? MfuDefaultPack
      bufIsLenOrFail(pack, BYTES_PER_MFU_PACK, 'pack')
      // cfg pages: MIRROR, RFUI, MIRROR_PAGE, AUTH0 | ACCESS, VCTID, RFUI×2 | PWD | PACK, RFUI×2
      body.subarray(firstCfgPage * 4).pack('!B2xBxB2x4s2s2x',
        _.includes([TagType.NTAG_213, TagType.NTAG_215, TagType.NTAG_216], tagType) ? 0x04 : 0, // STRG_MOD_EN, which the two smaller NTAGs have no bit for
        0xFF, // AUTH0, password protection disabled
        _.includes([TagType.MF0_UL11, TagType.MF0_UL21], tagType) ? 0x05 : 0, // VCTID, and the 17 pF parts leave it at 0
        key,
        pack,
      )
    } else if (tagType === TagType.MF0_ICU2) {
      if (!_.isNil(opts.pack)) throw new TypeError(`${TagType[tagType]} has no PACK page`)
      const key = opts.key ?? MfuDefaultTdesKey
      bufIsLenOrFail(key, BYTES_PER_MFU_TDES_KEY, 'key')
      // pages 0x2A-0x2F: AUTH0, AUTH1, 3DES key
      body.subarray(MF0ICU2_AUTH0_PAGE * 4).pack('!B7x16s', MF0ICU2_DEFAULT_AUTH0, key)
    } else {
      if (!_.isNil(opts.key)) throw new TypeError(`${TagType[tagType]} has no key`)
      if (!_.isNil(opts.pack)) throw new TypeError(`${TagType[tagType]} has no PACK page`)
    }

    return body
  }

  /**
   * Decode the four configuration pages of a dump into named fields: what the tag mirrors and where, whether strong load modulation is on, from which page `AUTH0` requires a `PWD_AUTH`, what the `ACCESS` byte permits, and the key and pack the PWD and PACK pages hold.
   *
   * The body is only read, never written, and the key and pack come back as copies of it.
   * @param opts.body - The dump, exactly the tag type's page count × `4 bytes` ({@link MfuMaxPage}).
   * @param opts.tagType - One of the seven tag types that have configuration pages.
   * @returns The named fields of the configuration pages.
   * @throws Throws an error if the tag type has no configuration pages, or if `body` is not the tag type's dump length.
   * @group Mifare Ultralight
   * @see [MF0ULX1](https://www.nxp.com/docs/en/data-sheet/MF0ULX1.pdf) §8.5.7 and [NTAG213/215/216](https://www.nxp.com/docs/en/data-sheet/NTAG213_215_216.pdf) §8.5.7 "Configuration pages", plus [`ntag_print_configuration()` | RfidResearchGroup/proxmark3](https://github.com/RfidResearchGroup/proxmark3/blob/86210615e2b4752e32e5e5669890eb2aeb69df6a/client/src/cmdhfmfu.c#L1270), which decodes the same bits.
   * @remarks The two original MIFARE Ultralight types have no such block and are rejected rather than decoded. MIFARE Ultralight C is one of them: it keeps `AUTH0` in page `0x2A` and `AUTH1` in the page after it, sharing not one field with this layout, so decoding it here would report fields the chip does not have — {@link ChameleonUltra.mfuDumpToTdesCfg} is its codec.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
   *   const cfg = ChameleonUltra.mfuDumpToCfg({ body, tagType: TagType.NTAG_213 })
   *   console.log(cfg.auth0) // 255, so password protection is disabled
   *   console.log(cfg.key.toString('hex')) // 'ffffffff'
   * })()
   * ```
   */
  static mfuDumpToCfg (opts: { body: Buffer, tagType: MfuTagTypeWithCfgPages }): MfuCfg {
    const { body, tagType } = opts
    const dumpLen = mfuDumpLenOrFail(tagType)
    const firstCfgPage = mfuFirstCfgPageOrFail(tagType)
    bufIsLenOrFail(body, dumpLen, 'body')

    const cfg = body.subarray(firstCfgPage * BYTES_PER_MFU_PAGE)
    const [mirror, mirrorPage, auth0, access] = [cfg[0], cfg[2], cfg[3], cfg[4]]
    return {
      auth0,
      authlim: access & 0x07,
      cfglck: (access & 0x40) !== 0,
      key: Buffer.from(cfg.subarray(8, 8 + BYTES_PER_MFU_KEY)),
      mirrorByte: (mirror >>> 4) & 0x03,
      mirrorMode: ((mirror >>> 6) & 0x03) as MfuMirrorMode,
      mirrorPage,
      nfcCntEn: (access & 0x10) !== 0,
      nfcCntPwdProt: (access & 0x08) !== 0,
      pack: Buffer.from(cfg.subarray(12, 12 + BYTES_PER_MFU_PACK)),
      prot: (access & 0x80) !== 0,
      strgModEn: (mirror & 0x04) !== 0,
    }
  }

  /**
   * Write the named fields of {@link ChameleonUltra.mfuDumpToCfg} back into a dump, so changing a setting is a field assignment rather than bit arithmetic.
   *
   * Only the bits a field names are written, so the RFUI bits of those four pages and the Virtual Card Type Identifier keep whatever the given body had — and the body itself is copied rather than modified. A field is written whether or not the product implements it: the mirror fields are RFUI on a product with no ASCII mirror, and they are still written there, because a product that ignores a bit still stores it.
   * @param opts.body - The dump to write into, exactly the tag type's page count × `4 bytes` ({@link MfuMaxPage}).
   * @param opts.cfg - The named fields, every one of them.
   * @param opts.tagType - One of the seven tag types that have configuration pages.
   * @returns A new dump, with the configuration pages holding `cfg`.
   * @throws Throws an error if the tag type has no configuration pages, if `body` is not the tag type's dump length, or if a field is out of range.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const tagType = TagType.NTAG_213
   *   const body = ChameleonUltra.mfuGenBlankDump({ tagType })
   *   const cfg = ChameleonUltra.mfuDumpToCfg({ body, tagType })
   *   cfg.auth0 = 0x10 // protect page 0x10 and everything above it
   *   cfg.prot = true // reading needs the password too, not just writing
   *   const protectedBody = ChameleonUltra.mfuDumpFromCfg({ body, cfg, tagType })
   *   console.log(protectedBody.subarray(0x29 * 4, 0x2B * 4).toString('hex')) // '0400001080000000'
   * })()
   * ```
   */
  static mfuDumpFromCfg (opts: { body: Buffer, cfg: MfuCfg, tagType: MfuTagTypeWithCfgPages }): Buffer {
    const { cfg, tagType } = opts
    const dumpLen = mfuDumpLenOrFail(tagType)
    const firstCfgPage = mfuFirstCfgPageOrFail(tagType)
    bufIsLenOrFail(opts.body, dumpLen, 'body')
    if (!isMfuMirrorMode(cfg?.mirrorMode)) throw new TypeError('cfg.mirrorMode must be a MfuMirrorMode')
    for (const [name, max] of [['auth0', 0xFF], ['authlim', 7], ['mirrorByte', 3], ['mirrorPage', 0xFF]] as const) {
      if (!_.isInteger(cfg[name]) || cfg[name] < 0 || cfg[name] > max) throw new TypeError(`cfg.${name} must be an integer between 0 and ${max}`)
    }
    bufIsLenOrFail(cfg.key, BYTES_PER_MFU_KEY, 'cfg.key')
    bufIsLenOrFail(cfg.pack, BYTES_PER_MFU_PACK, 'cfg.pack')

    const body = Buffer.from(opts.body)
    const view = body.subarray(firstCfgPage * BYTES_PER_MFU_PAGE)
    // the bits left standing in each byte are RFUI, and belong to whoever wrote the body
    view[0] = (view[0] & 0x0B) | (cfg.mirrorMode << 6) | (cfg.mirrorByte << 4) | (cfg.strgModEn ? 0x04 : 0)
    view[2] = cfg.mirrorPage
    view[3] = cfg.auth0
    view[4] = (view[4] & 0x20) | (cfg.prot ? 0x80 : 0) | (cfg.cfglck ? 0x40 : 0) |
      (cfg.nfcCntEn ? 0x10 : 0) | (cfg.nfcCntPwdProt ? 0x08 : 0) | cfg.authlim
    view.set(cfg.key, 8)
    view.set(cfg.pack, 12)
    return body
  }

  /**
   * Decode the `AUTH0`, `AUTH1` and key pages of a MIFARE Ultralight C dump into named fields: from which page authentication is required, whether that protection covers reading as well as writing, and the 3DES key its four key pages hold.
   *
   * This is the counterpart of {@link ChameleonUltra.mfuDumpToCfg} for the one product that has no configuration pages but is still configurable. It shares not one field with that layout, which is why it is a codec of its own rather than a tag type that one accepts.
   *
   * The body is only read, never written, and the key comes back as a copy of it.
   * @param opts.body - The dump, exactly `48 × 4 bytes` ({@link MfuMaxPage}).
   * @param opts.tagType - {@link TagType.MF0_ICU2 | `MF0_ICU2`}, the only tag type with this layout.
   * @returns The named fields of the `AUTH0`, `AUTH1` and key pages.
   * @throws Throws an error if the tag type is not MIFARE Ultralight C, or if `body` is not its dump length.
   * @group Mifare Ultralight
   * @see [MF0ICU2](https://www.nxp.com/docs/en/data-sheet/MF0ICU2.pdf) §7.5.5 "Memory access with 3DES authentication" and §7.5.7 "Programming of 3DES key to memory", plus [`ulc_print_configuration()` | RfidResearchGroup/proxmark3](https://github.com/RfidResearchGroup/proxmark3/blob/86210615e2b4752e32e5e5669890eb2aeb69df6a/client/src/cmdhfmfu.c#L1176), which reads the same two bytes.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.MF0_ICU2 })
   *   const cfg = ChameleonUltra.mfuDumpToTdesCfg({ body, tagType: TagType.MF0_ICU2 })
   *   console.log(cfg.auth0) // 48, one past the last page, so memory protection is disabled
   *   console.log(ChameleonUltra.mfuTdesKeySwapEndianness(cfg.key).toString('ascii')) // 'IEMKAERB!NACUOYF', the factory key as you authenticate with it
   * })()
   * ```
   */
  static mfuDumpToTdesCfg (opts: { body: Buffer, tagType: TagType.MF0_ICU2 }): MfuTdesCfg {
    const { body, tagType } = opts
    const dumpLen = mfuDumpLenOrFail(tagType)
    mfuTdesCfgTagTypeOrFail(tagType)
    bufIsLenOrFail(body, dumpLen, 'body')

    // 0x2A AUTH0, 0x2B AUTH1, 0x2C-0x2F key
    const view = body.subarray(MF0ICU2_AUTH0_PAGE * BYTES_PER_MFU_PAGE)
    return {
      auth0: view[0],
      key: Buffer.from(view.subarray(2 * BYTES_PER_MFU_PAGE, 2 * BYTES_PER_MFU_PAGE + BYTES_PER_MFU_TDES_KEY)),
      prot: (view[BYTES_PER_MFU_PAGE] & MF0ICU2_AUTH1_WRITE_ONLY) === 0,
    }
  }

  /**
   * Write the named fields of {@link ChameleonUltra.mfuDumpToTdesCfg} back into a MIFARE Ultralight C dump, so changing a setting is a field assignment rather than bit arithmetic.
   *
   * Only the bits a field names are written, so the RFUI bytes beside `AUTH0` and `AUTH1` keep whatever the given body had — and the body itself is copied rather than modified.
   * @param opts.body - The dump to write into, exactly `48 × 4 bytes` ({@link MfuMaxPage}).
   * @param opts.cfg - The named fields, every one of them.
   * @param opts.tagType - {@link TagType.MF0_ICU2 | `MF0_ICU2`}, the only tag type with this layout.
   * @returns A new dump, with `AUTH0`, `AUTH1` and the key pages holding `cfg`.
   * @throws Throws an error if the tag type is not MIFARE Ultralight C, if `body` is not its dump length, or if a field is out of range.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const tagType = TagType.MF0_ICU2
   *   const body = ChameleonUltra.mfuGenBlankDump({ tagType })
   *   const cfg = ChameleonUltra.mfuDumpToTdesCfg({ body, tagType })
   *   cfg.auth0 = 0x10 // protect page 0x10 and everything above it
   *   cfg.prot = false // only writing is protected, so a reader can still read it all
   *   cfg.key = ChameleonUltra.mfuTdesKeySwapEndianness(Buffer.from('000102030405060708090A0B0C0D0E0F', 'hex'))
   *   const protectedBody = ChameleonUltra.mfuDumpFromTdesCfg({ body, cfg, tagType })
   *   console.log(protectedBody.subarray(0x2A * 4).toString('hex')) // '100000000100000007060504030201000f0e0d0c0b0a0908'
   * })()
   * ```
   */
  static mfuDumpFromTdesCfg (opts: { body: Buffer, cfg: MfuTdesCfg, tagType: TagType.MF0_ICU2 }): Buffer {
    const { cfg, tagType } = opts
    const dumpLen = mfuDumpLenOrFail(tagType)
    mfuTdesCfgTagTypeOrFail(tagType)
    bufIsLenOrFail(opts.body, dumpLen, 'body')
    if (!_.isInteger(cfg?.auth0) || cfg.auth0 < 0 || cfg.auth0 > 0xFF) throw new TypeError('cfg.auth0 must be an integer between 0 and 255')
    bufIsLenOrFail(cfg.key, BYTES_PER_MFU_TDES_KEY, 'cfg.key')

    const body = Buffer.from(opts.body)
    const view = body.subarray(MF0ICU2_AUTH0_PAGE * BYTES_PER_MFU_PAGE)
    // the bytes and bits left standing are RFUI, and belong to whoever wrote the body
    view[0] = cfg.auth0
    view[BYTES_PER_MFU_PAGE] = (view[BYTES_PER_MFU_PAGE] & ~MF0ICU2_AUTH1_WRITE_ONLY) | (cfg.prot ? 0 : MF0ICU2_AUTH1_WRITE_ONLY)
    view.set(cfg.key, 2 * BYTES_PER_MFU_PAGE)
    return body
  }

  /**
   * Read the lock bytes of a dump into a per-page read-only map, so a caller can mark the pages a reader can no longer write without touching a single bit itself.
   *
   * Three shapes are read:
   *
   * - The **static lock bytes** in page 2, which every product has. Bit `n` of their little-endian word locks page `n`, for pages `0x03` to `0x0F`.
   * - The **dynamic lock bytes**, in the page below the first configuration page in {@link MfuFirstCfgPageByTagType}, covering everything above page `0x0F` at the granularity in {@link MfuDynLockPagesPerBitByTagType} — so both which products have them and where they sit come from those tables rather than from an offset written here.
   * - MIFARE Ultralight C's **additional lock bytes**, which are neither: a fixed page `0x28` and a layout no table describes, locking its user memory in groups of four pages and then `AUTH0`, `AUTH1`, the counter page and the key pages one bit each.
   *
   * Pages `0x00` to `0x02` are always marked: they hold the UID, the check bytes and the lock bytes, none of which a reader rewrites. The block-locking bits are **not** marked, because they freeze the lock bits rather than lock a page. Neither are the configuration pages, whose write protection is `AUTH0` and `CFGLCK` in {@link ChameleonUltra.mfuDumpToCfg} instead of a lock bit.
   *
   * The body is only read, never written.
   * @param opts.body - The dump, exactly the tag type's page count × `4 bytes` ({@link MfuMaxPage}).
   * @param opts.tagType - Any of the nine tag types this device can emulate.
   * @returns One `boolean` per page, `true` where the lock bytes say the page can no longer be written.
   * @throws Throws an error if the tag type is not one this device can emulate, or if `body` is not the tag type's dump length.
   * @group Mifare Ultralight
   * @see [MF0ICU1](https://www.nxp.com/docs/en/data-sheet/MF0ICU1.pdf) §7.5.2, [MF0ICU2](https://www.nxp.com/docs/en/data-sheet/MF0ICU2.pdf) §7.5.2 and §7.5.3, [MF0ULX1](https://www.nxp.com/docs/en/data-sheet/MF0ULX1.pdf) §8.5.2, [NTAG210/212](https://www.nxp.com/docs/en/data-sheet/NTAG210_212.pdf) §8.5.2 and [NTAG213/215/216](https://www.nxp.com/docs/en/data-sheet/NTAG213_215_216.pdf) §8.5.2.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { Buffer, ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const tagType = TagType.NTAG_213
   *   const body = ChameleonUltra.mfuGenBlankDump({ tagType })
   *   body.set(Buffer.from('1800', 'hex'), 0x02 * 4 + 2) // lock the Capability Container and page 4
   *   const locked = ChameleonUltra.mfuDumpToReadOnlyMap({ body, tagType })
   *   console.log(locked.flatMap((ro, page) => ro ? [page] : [])) // [0, 1, 2, 3, 4]
   * })()
   * ```
   */
  static mfuDumpToReadOnlyMap (opts: { body: Buffer, tagType: TagType }): boolean[] {
    const { body, tagType } = opts
    const dumpLen = mfuDumpLenOrFail(tagType)
    bufIsLenOrFail(body, dumpLen, 'body')
    const maxPage = dumpLen / BYTES_PER_MFU_PAGE
    const locked = _.times(maxPage, page => page < MFU_FIRST_LOCKABLE_PAGE)

    const staticLock = body.readUInt16LE(0x02 * BYTES_PER_MFU_PAGE + 2)
    for (let page = MFU_FIRST_LOCKABLE_PAGE; page < Math.min(MFU_STATIC_LOCK_END_PAGE, maxPage); page++) {
      if (((staticLock >>> page) & 1) !== 0) locked[page] = true
    }

    if (tagType === TagType.MF0_ICU2) {
      const lockBytes = body.subarray(MF0ICU2_LOCK_PAGE * BYTES_PER_MFU_PAGE)
      const lockPageGroup = (bit: number, page: number, len: number, lockByte: number): void => {
        if (((lockByte >>> bit) & 1) === 0) return
        for (let i = page; i < page + len; i++) locked[i] = true
      }
      // lock byte 2: 4 user pages per bit, block-locking bit per half
      for (const [bit, page] of [[1, 0x10], [2, 0x14], [3, 0x18], [5, 0x1C], [6, 0x20], [7, 0x24]]) lockPageGroup(bit, page, 4, lockBytes[0])
      // lock byte 3: counter, AUTH0, AUTH1, key pages
      for (const [bit, page, len] of [[0, MF0ICU2_AUTH0_PAGE - 1, 1], [1, MF0ICU2_AUTH0_PAGE, 1], [2, MF0ICU2_AUTH0_PAGE + 1, 1], [7, MF0ICU2_AUTH0_PAGE + 2, 4]]) lockPageGroup(bit, page, len, lockBytes[1])
      return locked
    }

    const pagesPerBit = MfuDynLockPagesPerBitByTagType.get(tagType)
    if (_.isNil(pagesPerBit)) return locked // its user memory ends where the static lock bytes do
    const dynLockPage = mfuDynLockPage(tagType)
    const dynLock = body.readUInt16LE(dynLockPage * BYTES_PER_MFU_PAGE)
    // last bit may run past the user pages; stop at the lock page
    for (let page = MFU_STATIC_LOCK_END_PAGE; page < dynLockPage; page++) {
      if (((dynLock >>> Math.floor((page - MFU_STATIC_LOCK_END_PAGE) / pagesPerBit)) & 1) !== 0) locked[page] = true
    }
    return locked
  }

  /**
   * Report what is inconsistent, permanent or not what it looks like in a dump, so nobody writes one to a tag and finds out afterwards that it broke anti-collision or froze the tag's configuration for good.
   *
   * **It reports and never refuses.** Writing back a dump taken off a real tag — an unusual Capability Container, lock bytes already set, an `AUTH0` somewhere surprising — is a legitimate thing to want, and this is in no position to decide the caller is wrong. Deciding a finding is disqualifying belongs to whoever called it, in front of a confirmation the user actually sees; no write path calls this. It also **never throws and never mutates**, so it is safe to run on every keystroke of an editor bound to a dump.
   *
   * What is looked at depends on what the product has. The per-type tables — {@link MfuFirstCfgPageByTagType}, {@link MfuDynLockPagesPerBitByTagType}, {@link MfuCcByTagType}, {@link MfuMaxPage} — are what decide, so a field a product does not have is never reported as missing from it. {@link MfuDumpFindingCode} is the full list of what can come back.
   *
   * Two things deliberately go unreported, because a dump is entitled to either. Page 3 that holds no Capability Container at all is one — a MIFARE Ultralight ships it as a blank OTP area, and an NTAG that was wiped reads the same. The PACK page reading `0000` is the other: it is both the delivery value and what a real tag answers in place of its pack, and nothing in a dump tells the two apart. The page holding the key has no such excuse, since all zeros is a key nobody would choose — expect {@link MfuDumpFindingCode.KEY_PAGE_ZERO | `KEY_PAGE_ZERO`} on any dump read off a tag whose key was never given, and read it as what it says: writing that dump back sets the key to zeros.
   * @param opts.body - The dump, whatever state it is in. Anything that is not a `Buffer` of whole pages comes back as a finding rather than a throw.
   * @param opts.tagType - The product the dump is of, when it is known. Left out, a page count that belongs to exactly one emulable tag type resolves it; one shared by two resolves nothing, and comes back as {@link MfuDumpFindingCode.TAG_TYPE_UNRESOLVED | `TAG_TYPE_UNRESOLVED`} so that a report which looked at almost nothing is never mistaken for a clean one.
   * @returns Every finding, those about the dump as a whole first and the rest in page order. Empty means nothing was found.
   * @group Mifare Ultralight
   * @see [MF0ICU2](https://www.nxp.com/docs/en/data-sheet/MF0ICU2.pdf) §7.5, [MF0ULX1](https://www.nxp.com/docs/en/data-sheet/MF0ULX1.pdf) §8.5 and [NTAG213/215/216](https://www.nxp.com/docs/en/data-sheet/NTAG213_215_216.pdf) §8.5, which are where each field checked here is defined, plus [`ulev1_print_configuration()` | RfidResearchGroup/proxmark3](https://github.com/RfidResearchGroup/proxmark3/blob/master/client/src/cmdhfmfu.c), which reads the same bits out of a tag on the antenna.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const tagType = TagType.NTAG_213
   *   const body = ChameleonUltra.mfuGenBlankDump({ tagType })
   *   console.log(ChameleonUltra.mfuDumpToFindings({ body, tagType })) // [], a blank dump is clean
   *   body[0x03] ^= 0xFF // a stale check byte, as an imported dump with an edited UID would have
   *   body[0x2A * 4] |= 0x40 // CFGLCK
   *   for (const finding of ChameleonUltra.mfuDumpToFindings({ body, tagType })) {
   *     console.log(`${finding.level}: ${finding.message}`)
   *   }
   * })()
   * ```
   */
  static mfuDumpToFindings (opts: { body: Buffer, tagType?: TagType }): MfuDumpFinding[] {
    const findings: MfuDumpFinding[] = []
    const add = (code: MfuDumpFindingCode, message: string, page?: number): void => {
      findings.push({ code, level: MFU_DUMP_FINDING_LEVEL[code], message, ..._.isNil(page) ? {} : { page } })
    }
    // the sort is stable, so two findings about one page come out in the order they were found
    const report = (): MfuDumpFinding[] => _.sortBy(findings, finding => finding.page ?? -1)

    const body = opts?.body
    if (!Buffer.isBuffer(body) || body.length === 0 || body.length % BYTES_PER_MFU_PAGE !== 0) {
      const got = Buffer.isBuffer(body) ? `${body.length} bytes` : `a ${typeof body}`
      add(MfuDumpFindingCode.BODY_INVALID, `A dump is a Buffer of whole pages of ${BYTES_PER_MFU_PAGE} bytes, and this is ${got}.`)
      return report()
    }
    const pages = body.length / BYTES_PER_MFU_PAGE

    let tagType = opts?.tagType
    if (!_.isNil(tagType) && !isMfuEmuTagType(tagType)) {
      add(MfuDumpFindingCode.TAG_TYPE_INVALID, `${_.isSafeInteger(tagType) ? `TagType.${TagType[tagType] ?? tagType}` : JSON.stringify(tagType)} is not a MIFARE Ultralight / NTAG tag type this device can emulate, so only what holds for every product was looked at.`)
      tagType = undefined
    }
    if (_.isNil(tagType)) {
      // unique page count → tag type, as in the codecs
      const possibleTagTypes = mfuTagTypesByPageCount(pages)
      if (possibleTagTypes.length === 0) add(MfuDumpFindingCode.PAGE_COUNT, `No tag type this device can emulate has ${pages} pages.`)
      else if (possibleTagTypes.length === 1) tagType = possibleTagTypes[0]
      else add(MfuDumpFindingCode.TAG_TYPE_UNRESOLVED, `${pages} pages is ${possibleTagTypes.map(possible => TagType[possible]).join(' and ')} alike, so nothing product-specific was looked at. Pass the tag type to have the rest of the dump read.`)
    }

    if (body.length >= MFU_UID_PAGES_LEN) {
      const uid = mfuUidFromBody(body)
      const checkBytes = [
        { expected: 0x88 ^ uid[0] ^ uid[1] ^ uid[2], name: 'BCC0', offset: 3, page: 0 },
        { expected: uid[3] ^ uid[4] ^ uid[5] ^ uid[6], name: 'BCC1', offset: 8, page: 2 },
      ]
      for (const { expected, name, offset, page } of checkBytes) {
        if (body[offset] === expected) continue
        add(MfuDumpFindingCode.CHECK_BYTE, `${name} in page ${mfuHexByte(page)} is ${mfuHexByte(body[offset])}, and the UID beside it gives ${mfuHexByte(expected)}: a stale check byte breaks anti-collision and the tag stops answering a reader at all.`, page)
      }
    }

    // nothing below can be read without a product, nor out of a dump that is not that product's own length
    if (_.isNil(tagType)) return report()
    const tagTypeName = TagType[tagType]
    const maxPage = MfuMaxPage.get(tagType) ?? 0
    if (pages !== maxPage) {
      add(MfuDumpFindingCode.PAGE_COUNT, `A ${tagTypeName} dump is ${maxPage} pages, and this is ${pages}.`)
      return report()
    }
    const lastPage = maxPage - 1

    const ccPage = 3
    const cc = body.subarray(ccPage * BYTES_PER_MFU_PAGE, (ccPage + 1) * BYTES_PER_MFU_PAGE)
    const productCc = MfuCcByTagType.get(tagType)
    if (cc[0] === MFU_CC_MAGIC && !_.isNil(productCc) && !cc.equals(productCc)) {
      add(MfuDumpFindingCode.CC_MISMATCH, `Page ${mfuHexByte(ccPage)} holds the Capability Container ${toUpperHex(cc)}, and the one that fits a ${tagTypeName} is ${toUpperHex(productCc)}: a reader sizes its NDEF data area from this.`, ccPage)
    }

    // lockable pages and block-locking bits per lock-byte layout
    const dynLockPage = mfuDynLockPage(tagType)
    const lockShapes = [{ blockLockMask: MFU_STATIC_BLOCK_LOCK_MASK, blockLockOffset: 2, from: MFU_FIRST_LOCKABLE_PAGE, name: 'static lock bytes', page: 2, to: MFU_STATIC_LOCK_END_PAGE }]
    if (tagType === TagType.MF0_ICU2) lockShapes.push({ blockLockMask: MF0ICU2_BLOCK_LOCK_MASK, blockLockOffset: 0, from: MFU_STATIC_LOCK_END_PAGE, name: 'additional lock bytes', page: MF0ICU2_LOCK_PAGE, to: maxPage })
    else if (!_.isNil(MfuDynLockPagesPerBitByTagType.get(tagType))) lockShapes.push({ blockLockMask: MFU_DYN_BLOCK_LOCK_MASK, blockLockOffset: 2, from: MFU_STATIC_LOCK_END_PAGE, name: 'dynamic lock bytes', page: dynLockPage, to: dynLockPage })

    const readOnly = MfuMixin.mfuDumpToReadOnlyMap({ body, tagType })
    for (const { blockLockMask, blockLockOffset, from, name, page, to } of lockShapes) {
      const lockedPages = _.filter(_.range(from, Math.min(to, readOnly.length)), locked => readOnly[locked])
      if (lockedPages.length > 0) {
        add(MfuDumpFindingCode.LOCKED_PAGES, `The ${name} in page ${mfuHexByte(page)} lock ${lockedPages.length} pages from ${mfuHexByte(lockedPages[0])} on, and a lock bit cannot be cleared once it is set. The read-only map says which pages.`, lockedPages[0])
      }
      // block-locking bits freeze lock bits, not pages
      if ((body[page * BYTES_PER_MFU_PAGE + blockLockOffset] & blockLockMask) === 0) continue
      add(MfuDumpFindingCode.BLOCK_LOCK_SET, `The block-locking bits of the ${name} in page ${mfuHexByte(page)} are set, freezing the lock bits they cover in whichever state those are already in rather than locking a page themselves.`, page)
    }

    if (tagType === TagType.MF0_ICU2) {
      // MF0ICU2: AUTH0 past the last page disables protection
      const auth0 = body[MF0ICU2_AUTH0_PAGE * BYTES_PER_MFU_PAGE]
      if (auth0 > lastPage && auth0 !== MF0ICU2_DEFAULT_AUTH0) {
        add(MfuDumpFindingCode.AUTH0_PAST_LAST_PAGE, `AUTH0 in page ${mfuHexByte(MF0ICU2_AUTH0_PAGE)} is ${mfuHexByte(auth0)}, past the last page ${mfuHexByte(lastPage)} of a ${tagTypeName}, so memory protection is disabled; ${mfuHexByte(MF0ICU2_DEFAULT_AUTH0)} is the value that says so on purpose.`, MF0ICU2_AUTH0_PAGE)
      }
      // MF0ICU2 key pages read back as zeros
      const keyPage = MF0ICU2_AUTH0_PAGE + 2
      if (body.subarray(keyPage * BYTES_PER_MFU_PAGE).every(byte => byte === 0)) {
        add(MfuDumpFindingCode.KEY_PAGE_ZERO, `The key pages ${mfuHexByte(keyPage)} to ${mfuHexByte(lastPage)} are all zeros, which is what a real tag answers in place of its key rather than a key anyone chose: writing this dump sets the 3DES key to zeros.`, keyPage)
      }
      return report()
    }

    const firstCfgPage = MfuFirstCfgPageByTagType.get(tagType) ?? 0
    if (firstCfgPage === 0) return report() // the original MIFARE Ultralight has no configuration pages, so there is nothing left to read
    const accessPage = firstCfgPage + 1
    const pwdPage = firstCfgPage + 2
    const cfg = MfuMixin.mfuDumpToCfg({ body, tagType: tagType as MfuTagTypeWithCfgPages })

    if (cfg.auth0 > lastPage && cfg.auth0 !== MFU_AUTH0_DISABLED) {
      add(MfuDumpFindingCode.AUTH0_PAST_LAST_PAGE, `AUTH0 is ${mfuHexByte(cfg.auth0)}, past the last page ${mfuHexByte(lastPage)} of a ${tagTypeName}, so password protection is disabled; ${mfuHexByte(MFU_AUTH0_DISABLED)} is the value that says so on purpose.`, firstCfgPage)
    }
    if ((body[accessPage * BYTES_PER_MFU_PAGE] & MFU_ACCESS_RFUI_MASK) !== 0) {
      add(MfuDumpFindingCode.ACCESS_RFUI_SET, `Bit 5 of the ACCESS byte in page ${mfuHexByte(accessPage)} is set, and the datasheet reserves it as RFUI.`, accessPage)
    }
    if (cfg.authlim !== 0) {
      add(MfuDumpFindingCode.AUTHLIM_SET, `AUTHLIM is ${cfg.authlim}, so once ${cfg.authlim} PWD_AUTH attempts have failed the tag refuses every further one; only a successful attempt clears the count.`, accessPage)
    }
    if (cfg.cfglck) {
      add(MfuDumpFindingCode.CFGLCK_SET, `CFGLCK is set, so from the next power cycle pages ${mfuHexByte(firstCfgPage)} and ${mfuHexByte(accessPage)} are permanently read-only — AUTH0, PROT, AUTHLIM and the mirror can never be changed again, though the PWD and PACK pages stay writable. It cannot be cleared on any tag once written.`, accessPage)
    }
    if (cfg.nfcCntEn && !_.includes(MFU_NFC_COUNTER_TAG_TYPES, tagType)) {
      add(MfuDumpFindingCode.NFC_COUNTER_ABSENT, `NFC_CNT_EN is set, and a ${tagTypeName} has no NFC counter for it to enable, so the bit does nothing.`, accessPage)
    }
    if (cfg.key.every(byte => byte === 0)) {
      add(MfuDumpFindingCode.KEY_PAGE_ZERO, `The PWD page ${mfuHexByte(pwdPage)} is all zeros, which is what a real tag answers in place of its key rather than a key anyone chose: writing this dump sets the key to 00000000.`, pwdPage)
    }
    return report()
  }

  /**
   * Decide which pages a write to a physical MIFARE Ultralight / NTAG tag touches and what bytes each of them gets, so that the irreversible parts of a tag are only ever written on purpose.
   *
   * A tag's pages fall into four groups, and three of them are opt-in. With nothing selected only **ordinary user memory** is planned; `uidPages` adds the UID pages, `oneWayPages` adds every page a write cannot be taken back from, and `cfgPages` adds the configuration pages — Ultralight C's `AUTH0`, `AUTH1` and key pages included. Which pages those are comes from {@link MfuFirstCfgPageByTagType} and {@link MfuDynLockPagesPerBitByTagType} rather than from a fixed offset, so a product that keeps them somewhere else is grouped right without this being told. A group a product has no pages for comes back as {@link MfuWritePlanSkipCode.GROUP_ABSENT | `GROUP_ABSENT`} rather than silently doing nothing.
   *
   * **Page 2 is the one page in two groups at once**: it holds the second check byte and the internal byte, which belong to the UID, alongside the static lock bytes, which do not. A write is a whole page and on a magic tag a page-2 write is a full overwrite, so writing it for one group's sake would silently apply the other. It is therefore composed rather than copied, and `tagPage2` — page 2 read back off the tag about to be written — is what the half the caller did not select is taken from:
   *
   * | `uidPages` | `oneWayPages` | Page 2 |
   * | --- | --- | --- |
   * | ✓ | ✓ | the dump's own page 2, whole; no read-back needed |
   * | ✓ | | the dump's check byte and internal byte, the **tag's** lock bytes |
   * | | ✓ | the **tag's** check byte and internal byte, the dump's lock bytes |
   * | | | not written at all |
   *
   * Where a read-back is needed and none was supplied, page 2 is left out with {@link MfuWritePlanSkipCode.PAGE_2_NO_READ_BACK | `PAGE_2_NO_READ_BACK`} — never written from a guess. On a tag that is not in magic mode the hardware already protects both halves in opposite directions, but a physical tag's magic status is not knowable in advance, so the rule is applied uniformly.
   *
   * It **never throws and never mutates**: a body or tag type it cannot use comes back as a skip and an empty plan, and every page's bytes are a copy. What it does not do is decide anything else — it does not consult {@link ChameleonUltra.mfuDumpToFindings}, does not read {@link ChameleonUltra.mfuDumpToReadOnlyMap}, and does not know whether the tag will accept a page. Refusing belongs to whoever calls it, in front of a confirmation the user sees.
   * @param opts.body - The dump to write, exactly the tag type's page count × `4 bytes` ({@link MfuMaxPage}).
   * @param opts.cfgPages - Add the configuration pages. Default to `false`.
   * @param opts.oneWayPages - Add the one-way pages: page 3, the static lock bytes in page 2, and the dynamic or additional lock bytes above them — plus, on {@link TagType.MF0_ICU2 | `MF0_ICU2`} alone, the one-way counter in page `0x29`, which is memory-mapped where every other product's counters are not and which a write **adds to** rather than sets. Default to `false`.
   * @param opts.tagPage2 - Page 2 as it reads on the tag about to be written, needed only when exactly one of `uidPages` and `oneWayPages` is selected.
   * @param opts.tagType - Any of the nine tag types this device can emulate.
   * @param opts.uidPages - Add the UID pages: pages `0` and `1`, and the check byte and internal byte of page 2. Default to `false`.
   * @returns The pages to write with the bytes for each, and whatever a selection asked for that could not be planned.
   * @group Mifare Ultralight
   * @see [MF0ICU2](https://www.nxp.com/docs/en/data-sheet/MF0ICU2.pdf) §7.5.1 to §7.5.3, [MF0ULX1](https://www.nxp.com/docs/en/data-sheet/MF0ULX1.pdf) §8.5.1 to §8.5.3 and [NTAG213/215/216](https://www.nxp.com/docs/en/data-sheet/NTAG213_215_216.pdf) §8.5.1 to §8.5.3, which are where each group's pages are defined, plus [magic cards notes | RfidResearchGroup/proxmark3](https://github.com/RfidResearchGroup/proxmark3/blob/master/doc/magic_cards_notes.md), whose Ultralight section is why a page-2 write is treated as a full overwrite.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const tagType = TagType.NTAG_213
   *   const body = ChameleonUltra.mfuGenBlankDump({ tagType })
   *   const plan = ChameleonUltra.mfuDumpToWritePlan({ body, tagType })
   *   console.log(plan.pages.length) // 36, pages 0x04 to 0x27: ordinary user memory and nothing else
   * })()
   * ```
   * @example
   * <details>
   * <summary>Write a dump to a magic tag, UID included, without touching its lock bytes</summary>
   *
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * const { Buffer, ChameleonUltra, TagType } = window.ChameleonUltraJS
   * const ultra = new ChameleonUltra()
   * // ... register an adapter, then:
   * const tagType = TagType.NTAG_213
   * const body = ChameleonUltra.mfuGenBlankDump({ tagType, uid: Buffer.from('046895FA5C6480', 'hex') })
   * const tagPage2 = await ultra.mfuReadPages({ start: 0x02 }).then(pages => pages.subarray(0, 4))
   * const plan = ChameleonUltra.mfuDumpToWritePlan({ body, tagPage2, tagType, uidPages: true })
   * for (const skip of plan.skipped) console.warn(skip.message) // nothing here means the plan is complete
   * for (const { data, page } of plan.pages) await ultra.mfuWritePage({ data, start: page })
   * ```
   *
   * </details>
   */
  static mfuDumpToWritePlan (opts: {
    body: Buffer
    cfgPages?: boolean
    oneWayPages?: boolean
    tagPage2?: Buffer
    tagType: TagType
    uidPages?: boolean
  }): MfuWritePlan {
    const { body, cfgPages = false, oneWayPages = false, tagPage2, tagType, uidPages = false } = opts ?? {}
    const skipped: MfuWritePlanSkip[] = []

    if (!isMfuEmuTagType(tagType)) {
      skipped.push({ code: MfuWritePlanSkipCode.TAG_TYPE_INVALID, message: `${TagType[tagType] ?? tagType} is not a MIFARE Ultralight / NTAG tag type this device can emulate, so its pages cannot be grouped and nothing was planned.` })
      return { pages: [], skipped }
    }
    const dumpLen = mfuDumpLenOrFail(tagType)
    if (!Buffer.isBuffer(body) || body.length !== dumpLen) {
      skipped.push({ code: MfuWritePlanSkipCode.BODY_INVALID, message: `A dump of a ${TagType[tagType]} is ${dumpLen} bytes, and what was given is ${Buffer.isBuffer(body) ? `${body.length} bytes` : 'not a Buffer'}: nothing was planned.` })
      return { pages: [], skipped }
    }

    const pageOf = (page: number): Buffer => Buffer.from(body.subarray(page * BYTES_PER_MFU_PAGE, (page + 1) * BYTES_PER_MFU_PAGE))
    const groups = mfuWriteGroupPages(tagType)
    const planned = new Set<number>()
    for (const [selected, pages, name] of [
      [uidPages, groups.uid, 'UID pages'],
      [oneWayPages, groups.oneWay, 'one-way pages'],
      [cfgPages, groups.cfg, 'configuration pages'],
    ] as const) {
      if (!selected) continue
      // a selection the product has no pages for is said out loud, so ticking a box is never a silent no-op
      if (pages.length === 0) skipped.push({ code: MfuWritePlanSkipCode.GROUP_ABSENT, message: `A ${TagType[tagType]} has no ${name}, so selecting them planned nothing.` })
      for (const page of pages) planned.add(page)
    }
    // user memory = pages in no group
    const grouped = new Set([MFU_STRADDLE_PAGE, ...groups.uid, ...groups.oneWay, ...groups.cfg])
    for (let page = MFU_FIRST_USER_PAGE; page < dumpLen / BYTES_PER_MFU_PAGE; page++) {
      if (!grouped.has(page)) planned.add(page)
    }

    const page2 = ((): Buffer | undefined => {
      if (!uidPages && !oneWayPages) return undefined // neither half was selected, so the page is left alone entirely
      const composed = pageOf(MFU_STRADDLE_PAGE)
      if (uidPages && oneWayPages) return composed // both halves were selected, so the dump's own page 2 goes down whole
      if (!Buffer.isBuffer(tagPage2) || tagPage2.length !== BYTES_PER_MFU_PAGE) {
        const kept = uidPages ? 'static lock bytes' : 'check byte and internal byte'
        skipped.push({ code: MfuWritePlanSkipCode.PAGE_2_NO_READ_BACK, message: `Page ${mfuHexByte(MFU_STRADDLE_PAGE)} was not planned: writing it would overwrite the tag's ${kept}, which the selection does not cover, and no ${BYTES_PER_MFU_PAGE} bytes read-back of that page was given to keep them from.`, page: MFU_STRADDLE_PAGE })
        return undefined
      }
      // unselected half of page 2 comes from the tag
      if (uidPages) composed.set(tagPage2.subarray(MFU_STATIC_LOCK_OFFSET), MFU_STATIC_LOCK_OFFSET)
      else composed.set(tagPage2.subarray(0, MFU_STATIC_LOCK_OFFSET))
      return composed
    })()
    if (!_.isNil(page2)) planned.add(MFU_STRADDLE_PAGE)

    const pages = _.sortBy([...planned]).map(page => ({
      data: page === MFU_STRADDLE_PAGE && !_.isNil(page2) ? page2 : pageOf(page),
      page,
    }))
    return { pages, skipped }
  }

  /**
   * Convert a MIFARE Ultralight / NTAG keys `.dic` string to keys, the same way {@link ChameleonUltra.mf1KeysFromDict} does for MIFARE Classic: `#` comments, blank lines and duplicates are stripped.
   * @param dict - MIFARE Ultralight / NTAG keys `.dic` string.
   * @returns The `4 bytes` keys imported from the string.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const dict = '#test\r\nFFFFFFFF\r\n\r\n'
   *   const keys = ChameleonUltra.mfuKeysFromDict(dict)
   *   console.log(keys.map(key => key.toString('hex').toUpperCase()))
   *   // ['FFFFFFFF']
   * })()
   * ```
   */
  static mfuKeysFromDict (dict: string): Buffer[] {
    return keysFromDict(dict, BYTES_PER_MFU_KEY)
  }

  /**
   * Convert a dump to the hex text the official CLI's `hf mfu eload` and `esave` use for exporting MIFARE Ultralight / NTAG: one page per line, `4 bytes` of hex each.
   *
   * The version and the signature are written above the pages as the `#` comments the CLI's own `esave` writes them as, in its wording and its order. `eload` strips `#` to end of line before parsing and so does {@link ChameleonUltra.mfuDumpFromEml}, so both are ordinary pages-only files to a reader that wants nothing else.
   *
   * Each is written only when it is given. A field nobody named is left out rather than written as zeros, because the absence of the line is the only way this format can say a field was never read — write zeros and a reader can no longer tell the two apart. The counters have no comment of the CLI's to go in and so are not taken here at all; {@link ChameleonUltra.mfuDumpToPm3Bin} is the format that carries them.
   * @param opts - The dump, and the two things the CLI writes into the file beside it.
   * @returns The hex text for exporting the dump.
   * @throws Throws an error if `body` is not a Buffer, or is not a whole number of pages; or if `version` or `signature` is given and is the wrong length.
   * @group Mifare Ultralight
   * @see The official CLI's `hf mfu eload` and `hf mfu esave`, which read and write this format — search the [ChameleonUltra](https://github.com/RfidResearchGroup/ChameleonUltra) firmware repo's Python client for those command names.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra, MfuVerByTagType, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
   *   console.log(ChameleonUltra.mfuDumpToEml({ body }))
   *   // '04C8CB2A\n5B7E3480\n...'
   *   console.log(ChameleonUltra.mfuDumpToEml({ body, version: MfuVerByTagType.get(TagType.NTAG_213) }))
   *   // '# Version: 0004040201000F03\n04C8CB2A\n5B7E3480\n...'
   * })()
   * ```
   */
  static mfuDumpToEml (opts: MfuDumpToEmlOpts): string {
    const { body, signature, version } = opts
    if (!Buffer.isBuffer(body)) throw new TypeError('body must be a Buffer')
    if (body.length % BYTES_PER_MFU_PAGE !== 0) throw new Error(`body must be whole pages of ${BYTES_PER_MFU_PAGE} bytes`)
    if (!_.isNil(version)) bufIsLenOrFail(version, MFU_VERSION_LEN, 'version')
    if (!_.isNil(signature)) bufIsLenOrFail(signature, MFU_SIGNATURE_LEN, 'signature')
    return _.compact([
      // the CLI's own labels and its own order: the version, then the signature, then the pages
      _.isNil(version) ? undefined : `# Version: ${toUpperHex(version)}`,
      _.isNil(signature) ? undefined : `# Signature: ${toUpperHex(signature)}`,
      ...body.chunk(BYTES_PER_MFU_PAGE).map(toUpperHex),
    ]).join('\n')
  }

  /**
   * Import a dump from the hex text the official CLI's `hf mfu eload` and `esave` use, one page per line.
   *
   * This format records no product, so the page count is the only thing that can identify the tag type, and it is not always decisive: `20` pages is either {@link TagType.MF0_UL11 | `MF0_UL11`} or {@link TagType.NTAG_210 | `NTAG_210`}, and `41` pages is either {@link TagType.MF0_UL21 | `MF0_UL21`} or {@link TagType.NTAG_212 | `NTAG_212`}. Both are reported in `possibleTagTypes` and neither is picked; ask the user instead of guessing.
   *
   * A page count no product has is kept as a partial dump rather than rejected, since a read that stopped early is a normal thing to have.
   *
   * Beyond the pages the file carries whatever the official CLI's `esave` wrote above them: the version and the signature, each as a `#` comment. Each comes back only when the file had it, so `undefined` means the file said nothing there, which is not the same as a file carrying zeros. Any other comment is ignored, and the counters are carried by no comment of the CLI's and so by nothing here.
   * @param eml - The hex text of the dump. Blank lines are ignored, `#` opens a comment that runs to the end of the line, and any other line must be exactly one page of hex.
   * @returns What the file said: the body, how many of its pages were real, every tag type it could be, the tag type itself when exactly one matched, and the version and signature the file's comments carried.
   * @throws Throws an error if a line is neither blank nor exactly one page of hex, or if a `Version` or `Signature` comment is not that field's length in hex, naming the line either way.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra, MfuVerByTagType, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
   *   const version = MfuVerByTagType.get(TagType.NTAG_213)
   *   const resp = ChameleonUltra.mfuDumpFromEml(ChameleonUltra.mfuDumpToEml({ body, version }))
   *   console.log(TagType[resp.tagType]) // 'NTAG_213'
   *   console.log(resp.pagesRead) // 45
   *   console.log(resp.version?.toString('hex')) // '0004040201000f03'
   *   console.log(resp.signature) // undefined, since the file said nothing there
   * })()
   * ```
   */
  static mfuDumpFromEml (eml: Buffer | Uint8Array | string): MfuDumpFromEmlResp {
    if (ArrayBuffer.isView(eml)) eml = Buffer.fromView(eml)
    if (Buffer.isBuffer(eml)) eml = eml.toString('utf8')
    if (!_.isString(eml)) throw new TypeError('invalid type of eml')
    return { ...mfuDumpFromBody(Buffer.concat(mfuEmlPagesOrFail(eml))), ...mfuEmlFieldsOrFail(eml) }
  }

  /**
   * Convert a dump to the binary file [proxmark3](https://github.com/RfidResearchGroup/proxmark3)'s `hf mfu dump` writes alongside its JSON: a `56 bytes` prefix of everything the tag keeps outside its pages, then the pages themselves.
   *
   * The prefix records the page count as a **max page index**, one less than the number of pages that follow. Writing the count there instead makes every other tool read one page too many, or drop the last one.
   *
   * Everything the prefix carries is optional here and defaults to zero, which is exactly what proxmark3 writes when the tag could not answer — an Ultralight has neither a version nor a signature nor a counter, and its file has zeros in all three.
   * @param opts - The dump and everything the tag keeps outside it.
   * @returns The binary file for exporting the dump.
   * @throws Throws an error if `body` is not a Buffer, is not a whole number of pages, is empty, or is longer than the `255` pages proxmark3 loads back; or if any of the prefix fields is the wrong length or out of range.
   * @remarks proxmark3 truncates a `.bin` longer than `255` pages on load rather than refusing it, which is why a longer body is refused here instead of written and silently cut there. No emulable tag type comes close to the limit.
   * @group Mifare Ultralight
   * @see [proxmark3](https://github.com/RfidResearchGroup/proxmark3)'s `mfu_dump_t` in `include/mifare.h`, which is the layout this writes.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra, MfuVerByTagType, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
   *   const bin = ChameleonUltra.mfuDumpToPm3Bin({ body, version: MfuVerByTagType.get(TagType.NTAG_213) })
   *   console.log(bin.length) // 236 = 56 + 45 * 4
   * })()
   * ```
   */
  static mfuDumpToPm3Bin (opts: MfuDumpToPm3Opts): Buffer {
    const { body, counters, signature, version } = mfuDumpToPm3OrFail(opts)

    const bin = new Buffer(MFU_PM3_BIN_PREFIX_LEN + body.length)
    version.copy(bin, 0)
    bin[MFU_PM3_BIN_PAGES_OFFSET] = body.length / BYTES_PER_MFU_PAGE - 1 // the max page index, not the page count
    signature.copy(bin, MFU_PM3_BIN_SIG_OFFSET)
    for (const [addr, { counter, tearing }] of counters.entries()) {
      const offset = MFU_PM3_BIN_COUNTERS_OFFSET + addr * MFU_PM3_BIN_COUNTER_LEN
      bin.writeUIntLE(counter, offset, MFU_PM3_COUNTER_LEN)
      bin[offset + MFU_PM3_COUNTER_LEN] = tearing
    }
    body.copy(bin, MFU_PM3_BIN_PREFIX_LEN)
    return bin
  }

  /**
   * Import a dump from the binary file [proxmark3](https://github.com/RfidResearchGroup/proxmark3)'s `hf mfu dump` writes, reading its `56 bytes` prefix and the pages behind it.
   *
   * The prefix names the **max page index** rather than the page count, so what the file says it holds is one more than the byte at that offset. That byte is also how this reader tells the format apart from a file of bare page data of the same length: a file is only accepted when the page field agrees with how many pages actually follow the prefix.
   *
   * The prefix's fields are what the tag answered outside its page range, so each comes back as its own field rather than folded into the body. As on hardware, the page count is the only thing that identifies the tag type — the version bytes are **not** consulted, since proxmark3 writes zeros there for every tag that has no `GET_VERSION`.
   * @param bin - The binary file of the dump.
   * @returns What the file said: the body, how many of its pages were real, every tag type it could be, the tag type itself when exactly one matched, and the version, signature and counters from the prefix.
   * @throws Throws an error if the file is shorter than the prefix, does not end on a page boundary, or the page field disagrees with how many pages follow.
   * @remarks Two `.bin` files proxmark3 itself reads are **not** accepted here, both by design: the legacy `48 bytes` prefix of its `old_mfu_dump_t`, which it keeps only to convert older files, and a file of bare page data with no prefix at all. It tells all three apart by recomputing the check bytes over the page data rather than by the page field, so it accepts one more case than this does — a file `hf mfu esave --end` wrote, whose page field is left at whatever the emulator held and so disagrees with the pages that follow.
   * @group Mifare Ultralight
   * @see [proxmark3](https://github.com/RfidResearchGroup/proxmark3)'s `mfu_dump_t` in `include/mifare.h`, which is the layout this reads.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
   *   const resp = ChameleonUltra.mfuDumpFromPm3Bin(ChameleonUltra.mfuDumpToPm3Bin({ body }))
   *   console.log(TagType[resp.tagType]) // 'NTAG_213'
   *   console.log(resp.pagesRead) // 45
   * })()
   * ```
   */
  static mfuDumpFromPm3Bin (bin: Buffer | Uint8Array): MfuDumpFromPm3BinResp {
    if (ArrayBuffer.isView(bin)) bin = Buffer.fromView(bin)
    if (!Buffer.isBuffer(bin)) throw new TypeError('invalid type of bin')
    mfuPm3BinPagesOrFail(bin)

    const counters: MfuCounter[] = []
    for (let addr = 0; addr < MFU_COUNTERS_LEN; addr++) {
      const offset = MFU_PM3_BIN_COUNTERS_OFFSET + addr * MFU_PM3_BIN_COUNTER_LEN
      counters.push({ counter: bin.readUIntLE(offset, MFU_PM3_COUNTER_LEN), tearing: bin[offset + MFU_PM3_COUNTER_LEN] })
    }
    return {
      ...mfuDumpFromBody(Buffer.from(bin.subarray(MFU_PM3_BIN_PREFIX_LEN))),
      counters,
      signature: Buffer.from(bin.subarray(MFU_PM3_BIN_SIG_OFFSET, MFU_PM3_BIN_SIG_OFFSET + MFU_SIGNATURE_LEN)),
      version: Buffer.from(bin.subarray(0, MFU_VERSION_LEN)),
    }
  }

  /**
   * Convert a dump to the JSON object [proxmark3](https://github.com/RfidResearchGroup/proxmark3)'s `hf mfu dump` writes alongside its binary file: a card object of everything the tag keeps outside its pages, then the pages as one hex string each.
   *
   * The whole card object is written, not only the parts a caller named. A file carrying nothing but page data is valid JSON and loads without complaint, but it has silently dropped the version, the signature and the counters, and the loss only shows up when someone tries to use them — so a value nobody gave is written as the zeros proxmark3 itself writes for a tag that could not answer.
   *
   * The UID is read out of the dump rather than taken as an argument, so it cannot disagree with pages `0` and `1`, which are what a reader actually sees.
   * @param opts - The dump and everything the tag keeps outside it.
   * @returns The JSON object for exporting the dump.
   * @throws Throws an error if `body` is not a Buffer, is not a whole number of pages, is empty, or is longer than the `255` pages proxmark3 loads back; or if any of the card fields is the wrong length or out of range.
   * @group Mifare Ultralight
   * @see [saveFileJSONex | RfidResearchGroup/proxmark3](https://github.com/RfidResearchGroup/proxmark3/blob/master/client/src/fileutils.c), whose `jsfMfuMemory` case is the layout this writes.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra, MfuVerByTagType, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
   *   const json = ChameleonUltra.mfuDumpToPm3Json({ body, version: MfuVerByTagType.get(TagType.NTAG_213) })
   *   console.log(JSON.stringify(json, null, 2))
   * })()
   * ```
   */
  static mfuDumpToPm3Json (opts: MfuDumpToPm3Opts): MfuDumpToPm3JsonResp {
    const { body, counters, signature, version } = mfuDumpToPm3OrFail(opts)
    const counterHex = (addr: number): string => toUpperHex(new Buffer(MFU_PM3_COUNTER_LEN).writeUIntLE(counters[addr].counter, 0, MFU_PM3_COUNTER_LEN))
    const tearingHex = (addr: number): string => toUpperHex(Buffer.of(counters[addr].tearing))

    return {
      Created: 'chameleon-ultra.js',
      FileType: MFU_PM3_JSON_FILE_TYPE,
      blocks: _.fromPairs(_.map(body.chunk(BYTES_PER_MFU_PAGE), (page, pageNo) => [pageNo, toUpperHex(page)])),
      Card: {
        Counter0: counterHex(0),
        Counter1: counterHex(1),
        Counter2: counterHex(2),
        Signature: toUpperHex(signature),
        // the two reserved fields, written as the zeros proxmark3 writes so the card object is complete
        TBO_0: toUpperHex(new Buffer(MFU_PM3_TBO0_LEN)),
        TBO_1: toUpperHex(new Buffer(MFU_PM3_TBO1_LEN)),
        Tearing0: tearingHex(0),
        Tearing1: tearingHex(1),
        Tearing2: tearingHex(2),
        UID: toUpperHex(mfuUidFromBody(body)),
        Version: toUpperHex(version),
      },
    }
  }

  /**
   * Import a dump from the JSON file [proxmark3](https://github.com/RfidResearchGroup/proxmark3)'s `hf mfu dump` writes, reading its card object and its per-page hex strings.
   *
   * Pages are read from `0` upwards and stop at the first one the file omits, which is what proxmark3 does too: a file with a hole in it is a dump whose read stopped there, not a dump to be padded across the gap. As with every other format that carries only page data, the page count is the only thing that identifies the tag type.
   *
   * Every card field is optional, and one the file left out comes back `undefined` rather than as zeros — a counter that is genuinely `0` and a counter nobody recorded are different answers, and only the file can say which it meant.
   * @param pm3Json - The JSON of the dump. A string, `Uint8Array` or `Buffer` is parsed with `JSON.parse`.
   * @returns What the file said: the body, how many of its pages were real, every tag type it could be, the tag type itself when exactly one matched, and whichever of the version, signature, UID and counters the card object carried.
   * @throws Throws an error if the file type marker is not proxmark3's MIFARE Ultralight one, if a page is not exactly one page of hex, if a card field that is present is the wrong length, or if the file holds more than the `255` pages proxmark3 loads back.
   * @remarks Two card fields are read differently from the rest, both by design. The UID comes back as the card object declared it and is informational, since proxmark3's own loader ignores it and rebuilds the tag from the pages — a file whose UID disagrees with page `0` is loaded from the pages by both tools. `TBO_0` and `TBO_1` are not read back at all, matching {@link ChameleonUltra.mfuDumpFromPm3Bin}, which ignores the same two bytes of the binary prefix: proxmark3 writes them as zero for every tag and has never recorded anything in them. One more thing differs from proxmark3: a page that is present but is not exactly one page of hex is refused here, where proxmark3 warns and reads the file as ending there. Losing pages to a typo without saying so is what this codec exists to prevent, and it is what {@link ChameleonUltra.mfuDumpFromEml} does with a bad line too.
   * @group Mifare Ultralight
   * @see [loadFileJSONex | RfidResearchGroup/proxmark3](https://github.com/RfidResearchGroup/proxmark3/blob/master/client/src/fileutils.c), whose `mfu` case is the layout this reads.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
   *   const resp = ChameleonUltra.mfuDumpFromPm3Json(ChameleonUltra.mfuDumpToPm3Json({ body }))
   *   console.log(TagType[resp.tagType]) // 'NTAG_213'
   *   console.log(resp.pagesRead) // 45
   * })()
   * ```
   */
  static mfuDumpFromPm3Json (pm3Json: Buffer | Uint8Array | string | MfuDumpToPm3JsonResp): MfuDumpFromPm3JsonResp {
    const json = pm3JsonOrFail(pm3Json)
    if (json.FileType !== MFU_PM3_JSON_FILE_TYPE) throw new Error(`Unsupported FileType: ${json.FileType}`)

    const blocks = json.blocks ?? {}
    const pages: Buffer[] = []
    for (let pageNo = 0; !_.isNil(blocks[pageNo]); pageNo++) { // stop at the first page the file omits, as proxmark3 does
      if (pageNo >= MFU_PM3_MAX_PAGES) throw new Error(`blocks must be at most ${MFU_PM3_MAX_PAGES} pages, which is all proxmark3 loads back`)
      const hex = blocks[pageNo]
      if (!_.isString(hex) || !MFU_PAGE_HEX_REGEX.test(hex)) throw new Error(`Invalid page at blocks[${pageNo}]: ${JSON.stringify(hex)}`)
      pages.push(Buffer.from(hex, 'hex'))
    }

    const card = json.Card ?? {}
    const counters: Array<Partial<MfuCounter>> = []
    for (let addr = 0; addr < MFU_COUNTERS_LEN; addr++) {
      const counter = mfuPm3JsonHexOrFail(card, `Counter${addr}`, MFU_PM3_COUNTER_LEN)
      const tearing = mfuPm3JsonHexOrFail(card, `Tearing${addr}`, MFU_TEARING_LEN)
      counters.push({
        ...(_.isNil(counter) ? {} : { counter: counter.readUIntLE(0, MFU_PM3_COUNTER_LEN) }),
        ...(_.isNil(tearing) ? {} : { tearing: tearing[0] }),
      })
    }
    // UID length unchecked: pages 0-1 are authoritative
    let uid: Buffer | undefined
    if (!_.isNil(card.UID)) {
      if (!_.isString(card.UID)) throw new TypeError('Card.UID must be a hex string')
      uid = Buffer.from(card.UID, 'hex')
    }
    return {
      ...mfuDumpFromBody(Buffer.concat(pages)),
      counters,
      signature: mfuPm3JsonHexOrFail(card, 'Signature', MFU_SIGNATURE_LEN),
      uid,
      version: mfuPm3JsonHexOrFail(card, 'Version', MFU_VERSION_LEN),
    }
  }

  /**
   * Convert a dump to the `.nfc` file a [Flipper Zero](https://github.com/flipperdevices/flipperzero-firmware) saves an NFC tag as: `Key: value` lines with comments between them, one line per page.
   *
   * It is the only format that records which product the dump is of, so `tagType` is required and is written as one of the Flipper Zero's own product names. Two emulable tag types — {@link TagType.NTAG_210 | `NTAG_210`} and {@link TagType.NTAG_212 | `NTAG_212`} — have no such name and are refused, because the only alternative is a string its loader would reject. {@link MfuFlipperNameByTagType} is the mapping.
   *
   * `ATQA` is written **byte-swapped**, most significant byte first, which is what a Flipper Zero and its companion apps display correctly. Counters are written as decimal numbers where every other format stores raw bytes; their tearing flags stay hex.
   * @param opts - The dump, the product it is of, and everything the tag keeps outside it.
   * @returns The text of the `.nfc` file for exporting the dump.
   * @throws Throws an error if the tag type is not one this device can emulate or is one a Flipper Zero has no name for; if `body` is not the whole dump of that tag type; or if any of the other fields is the wrong length or out of range.
   * @remarks Key order matters, even though it does not to {@link ChameleonUltra.mfuDumpFromFlipper}: a Flipper Zero reads each key by walking the file forwards from where the last one was found, so a file whose keys are in another order fails to load there. The lines are written in its own order for that reason.
   * @group Mifare Ultralight
   * @see `mf_ultralight_save` in [flipperdevices/flipperzero-firmware](https://github.com/flipperdevices/flipperzero-firmware), which is the layout this writes.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra, MfuVerByTagType, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const tagType = TagType.NTAG_213
   *   const body = ChameleonUltra.mfuGenBlankDump({ tagType })
   *   console.log(ChameleonUltra.mfuDumpToFlipper({ body, tagType, version: MfuVerByTagType.get(tagType) }))
   *   // 'Filetype: Flipper NFC device\nVersion: 4\n...'
   * })()
   * ```
   */
  static mfuDumpToFlipper (opts: MfuDumpToFlipperOpts): string {
    const {
      atqa = MFU_ATQA,
      body,
      counters = [],
      failedAuthAttempts = 0,
      sak = MFU_SAK,
      signature = new Buffer(MFU_SIGNATURE_LEN),
      tagType,
      version = new Buffer(MFU_VERSION_LEN),
    } = opts
    const dumpLen = mfuDumpLenOrFail(tagType)
    const flipperName = MfuFlipperNameByTagType.get(tagType)
    if (_.isNil(flipperName)) throw new TypeError(`A Flipper Zero has no name for ${TagType[tagType]}, so a .nfc file cannot say what this dump is`)
    if (!Buffer.isBuffer(body)) throw new TypeError('body must be a Buffer')
    if (body.length !== dumpLen) throw new Error(`body must be the ${dumpLen} bytes of a ${TagType[tagType]} dump, got ${body.length} bytes`)
    const pagesTotal = dumpLen / BYTES_PER_MFU_PAGE
    const { pagesRead = pagesTotal } = opts
    if (!_.isSafeInteger(pagesRead) || !_.inRange(pagesRead, pagesTotal + 1)) throw new TypeError(`pagesRead must be between 0 and ${pagesTotal}`)
    // decimal fields are read back as uint32
    if (!_.isSafeInteger(failedAuthAttempts) || !_.inRange(failedAuthAttempts, MFU_FLIPPER_UINT_LIMIT)) throw new TypeError('failedAuthAttempts must be a 32-bit unsigned integer')
    bufIsLenOrFail(atqa, 2, 'atqa')
    bufIsLenOrFail(sak, 1, 'sak')
    bufIsLenOrFail(signature, MFU_SIGNATURE_LEN, 'signature')
    bufIsLenOrFail(version, MFU_VERSION_LEN, 'version')

    return [
      `Filetype: ${MFU_FLIPPER_FILETYPE}`,
      `Version: ${MFU_FLIPPER_FILE_VERSION}`,
      `Device type: ${MFU_FLIPPER_PROTOCOL_NAME}`,
      '# UID is common for all formats',
      `UID: ${flipperToHex(mfuUidFromBody(body))}`,
      '# ISO14443-3A specific data',
      // Flipper stores ATQA reversed
      `ATQA: ${flipperToHex(atqa.toReversed())}`,
      `SAK: ${flipperToHex(sak)}`,
      `# ${MFU_FLIPPER_PROTOCOL_NAME} specific data`,
      `Data format version: ${MFU_FLIPPER_DATA_VERSION}`,
      `${MFU_FLIPPER_TYPE_KEY}: ${flipperName}`,
      `Signature: ${flipperToHex(signature)}`,
      `Mifare version: ${flipperToHex(version)}`,
      // counters in decimal, tearing in hex
      ..._.flatMap(mfuCountersOrFail(counters), ({ counter, tearing }, addr) => [`Counter ${addr}: ${counter}`, `Tearing ${addr}: ${flipperToHex(Buffer.of(tearing))}`]),
      `Pages total: ${pagesTotal}`,
      `Pages read: ${pagesRead}`,
      // write every page; `Pages read` marks the real ones
      ..._.map(body.chunk(BYTES_PER_MFU_PAGE), (page, pageNo) => `Page ${pageNo}: ${flipperToHex(page)}`),
      `Failed authentication attempts: ${failedAuthAttempts}`,
      '', // the format ends every line with a newline, the last one included
    ].join('\n')
  }

  /**
   * Import a dump from the `.nfc` file a [Flipper Zero](https://github.com/flipperdevices/flipperzero-firmware) saves an NFC tag as, reading its `Key: value` lines and skipping the comments between them.
   *
   * This is the only format that says which product it is of, so the tag type is **resolved outright** and is never guessed from the page count — two of the Flipper Zero's own products have 231 pages each, so a guess would import an NTAG I2C 1K as an NTAG216. A file naming a product this device cannot emulate is refused with the product named, rather than imported as something else.
   *
   * Product names are matched case-insensitively, so a file written by a third-party firmware fork still imports. The mapping is {@link MfuTagTypeByFlipperName}.
   *
   * Three fields are not what they look like. `ATQA` is stored **byte-swapped** and is swapped back here, except in the oldest files this reads, which stored it the same way round as everywhere else. Counters are decimal numbers where every other format stores raw bytes, and their tearing flags are hex beside them. How much of the dump is real is the `Pages read` count — the format has no per-page unread marker, and none is invented.
   * @param nfc - The text of the `.nfc` file. A `Uint8Array` or `Buffer` is read as UTF-8.
   * @returns What the file said: the body, how many of its pages were real, the tag type it named, and the anti-collision data, version, signature and counters it carried.
   * @throws Throws an error if the file is not a Flipper Zero NFC file, is older than a Flipper Zero itself reads back, names no product or one this device cannot emulate, omits a field its own loader requires, or holds more pages than the product it names.
   * @remarks A file older than the `Pages read` key is read the way a Flipper Zero reads it: every page it holds is real. The product is read from `Device type` when the same file is also older than the dedicated product key — on a current file that key holds `NTAG/Ultralight`, the name of the whole family, which cannot say which product a dump is of.
   *
   * A file holding **more** pages than the product it names is refused rather than truncated, which is the question this format is the first to raise: it is the only one that says what it is, so a file longer than its own product contradicts itself. Every product a Flipper Zero writes has the same page count as ours, so no file it saved reaches this — one that does was edited by hand, and dropping its last pages silently is the failure these codecs exist to prevent. A file holding fewer pages is padded instead, since a read that stopped early is a normal thing to have.
   * @group Mifare Ultralight
   * @see `mf_ultralight_load` in [flipperdevices/flipperzero-firmware](https://github.com/flipperdevices/flipperzero-firmware), which is the layout this reads.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const tagType = TagType.NTAG_213
   *   const body = ChameleonUltra.mfuGenBlankDump({ tagType })
   *   const resp = ChameleonUltra.mfuDumpFromFlipper(ChameleonUltra.mfuDumpToFlipper({ body, tagType }))
   *   console.log(TagType[resp.tagType]) // 'NTAG_213'
   *   console.log(resp.pagesRead) // 45
   * })()
   * ```
   */
  static mfuDumpFromFlipper (nfc: Buffer | Uint8Array | string): MfuDumpFromFlipperResp {
    if (ArrayBuffer.isView(nfc)) nfc = Buffer.fromView(nfc)
    if (Buffer.isBuffer(nfc)) nfc = nfc.toString('utf8')
    if (!_.isString(nfc)) throw new TypeError('invalid type of nfc')

    const kv = flipperFileParse(nfc)
    const filetype = kv.get('Filetype')
    if (filetype !== MFU_FLIPPER_FILETYPE) throw new Error(`Unsupported Filetype: ${JSON.stringify(filetype)}`)
    const fileVersion = flipperUintOrFail(kv, 'Version')
    if (fileVersion < MFU_FLIPPER_MIN_FILE_VERSION) throw new Error(`Unsupported Version: ${fileVersion}, a Flipper Zero itself reads back ${MFU_FLIPPER_MIN_FILE_VERSION} and above`)

    // older files put the product in `Device type`
    const deviceType = kv.get('Device type')
    const flipperName = kv.get(MFU_FLIPPER_TYPE_KEY) ?? (deviceType === MFU_FLIPPER_PROTOCOL_NAME ? undefined : deviceType)
    if (_.isNil(flipperName)) throw new Error(`Missing ${JSON.stringify(MFU_FLIPPER_TYPE_KEY)}, so the file does not say which product it is of`)
    const tagType = MfuTagTypeByFlipperName.get(_.toLower(flipperName))
    if (_.isNil(tagType)) throw new Error(`${JSON.stringify(flipperName)} is not a tag type this device can emulate`)
    const dumpLen = mfuDumpLenOrFail(tagType)

    const rawAtqa = flipperHexOrFail(kv, 'ATQA', 2)
    const counters = _.times(MFU_COUNTERS_LEN, addr => {
      const counter = flipperUintOrFail(kv, `Counter ${addr}`)
      if (counter >= MFU_COUNTER_LIMIT) throw new Error(`Counter ${addr} must be a 24-bit unsigned integer, got ${counter}`)
      return { counter, tearing: flipperHexOrFail(kv, `Tearing ${addr}`, MFU_TEARING_LEN)[0] }
    })

    // a file older than the `Pages read` key has no partial dump to record: everything it holds was read
    const dataVersion = kv.has('Data format version') ? flipperUintOrFail(kv, 'Data format version') : 0
    const pagesTotal = flipperUintOrFail(kv, 'Pages total')
    const pagesRead = dataVersion < MFU_FLIPPER_DATA_VERSION ? pagesTotal : flipperUintOrFail(kv, 'Pages read')
    if (pagesRead > pagesTotal) throw new Error(`Pages read is ${pagesRead}, but the file holds ${pagesTotal} pages`)
    if (pagesTotal * BYTES_PER_MFU_PAGE > dumpLen) throw new Error(`the file holds ${pagesTotal} pages, more than the ${dumpLen / BYTES_PER_MFU_PAGE} pages of a ${TagType[tagType]}`)

    // pad to the full dump; `pagesRead` marks the real pages
    const body = new Buffer(dumpLen)
    for (let pageNo = 0; pageNo < pagesTotal; pageNo++) flipperHexOrFail(kv, `Page ${pageNo}`, BYTES_PER_MFU_PAGE).copy(body, pageNo * BYTES_PER_MFU_PAGE)

    return {
      // ATQA was not reversed in the oldest file version
      atqa: fileVersion > MFU_FLIPPER_LSB_ATQA_FILE_VERSION ? rawAtqa.toReversed() : rawAtqa,
      body,
      counters,
      failedAuthAttempts: kv.has('Failed authentication attempts') ? flipperUintOrFail(kv, 'Failed authentication attempts') : 0,
      pagesRead,
      possibleTagTypes: [tagType],
      sak: flipperHexOrFail(kv, 'SAK', 1),
      signature: flipperHexOrFail(kv, 'Signature', MFU_SIGNATURE_LEN),
      tagType,
      // UID length unchecked, as in `mfuDumpFromPm3Json`
      uid: flipperHexOrFail(kv, 'UID'),
      version: flipperHexOrFail(kv, 'Mifare version', MFU_VERSION_LEN),
    }
  }

  /**
   * Import a MIFARE Ultralight / NTAG dump file of any format this SDK reads, working out which one it is from the file's own bytes.
   *
   * The format is decided by content, never by a file extension. Extensions lie, and one of them lies dangerously: the official CLI writes bare page data to any filename it was not told to write hex to, so `.bin` covers both that and [proxmark3](https://github.com/RfidResearchGroup/proxmark3)'s prefixed dump. Those two differ by a `56 bytes` prefix, and reading one as the other shifts every page without a word.
   *
   * Detection runs in one order: the {@link ChameleonUltra.mfuDumpFromFlipper | Flipper Zero} header line, then a leading brace for {@link ChameleonUltra.mfuDumpFromPm3Json | proxmark3 JSON}, then the {@link ChameleonUltra.mfuDumpFromPm3Bin | proxmark3 binary} prefix — taken only when its page field agrees with how many pages follow it — then {@link ChameleonUltra.mfuDumpFromEml | hex text}, and page data with nothing in front of it last, since that is the one reading every file of whole pages also has.
   *
   * Where two formats genuinely both fit, the file is still imported: `format` is the first of them in that order, and `possibleFormats` names every one, so a caller can offer the other readings instead of leaving a user holding a file and an error. Read the ones past the first — a file that is a whole dump twice over is two dumps a `56 bytes` prefix apart.
   * @param file - The file's bytes. A string is read as the text of one of the text formats.
   * @param filename - The name the file arrived under, used **only** to break a tie between formats the bytes already allow. It never overrides what the bytes say, and an extension this SDK does not know simply says nothing. {@link MfuDumpFormatsByFileExt} is the mapping.
   * @returns What the file said, discriminated by the `format` it turned out to be: the body, how many of its pages were real, every tag type it could be, the tag type itself when exactly one matched, every format the file could be read as, and whatever else that format carries.
   * @throws Throws an error if the file matches no format — which, since page data is what every file of whole pages also is, means a file that is empty or does not end on a page boundary. Once the format is known, whatever that format's own importer throws is thrown from here too: a `.nfc` file of a product this device cannot emulate is refused here exactly as it is there.
   * @group Mifare Ultralight
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async () => {
   *   const { ChameleonUltra, MfuDumpFormat, TagType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const body = ChameleonUltra.mfuGenBlankDump({ tagType: TagType.NTAG_213 })
   *   const resp = ChameleonUltra.mfuDumpFromFile(ChameleonUltra.mfuDumpToPm3Bin({ body }))
   *   console.log(resp.format) // 'pm3Bin'
   *   console.log(resp.possibleFormats) // ['pm3Bin'], so nothing else it could be
   *   console.log(TagType[resp.tagType]) // 'NTAG_213'
   *   if (resp.format === MfuDumpFormat.PM3_BIN) console.log(resp.signature.toString('hex'))
   * })()
   * ```
   */
  static mfuDumpFromFile (file: Buffer | Uint8Array | string, filename?: string): MfuDumpFromFileResp {
    if (_.isString(file)) file = Buffer.from(file, 'utf8')
    if (ArrayBuffer.isView(file)) file = Buffer.fromView(file)
    if (!Buffer.isBuffer(file)) throw new TypeError('invalid type of file')

    const { format, possibleFormats } = mfuDumpFormatsOrFail(file, filename)
    switch (format) {
      case MfuDumpFormat.EML:
        return { ...MfuMixin.mfuDumpFromEml(file), format, possibleFormats }
      case MfuDumpFormat.FLIPPER:
        return { ...MfuMixin.mfuDumpFromFlipper(file), format, possibleFormats }
      case MfuDumpFormat.PM3_BIN:
        return { ...MfuMixin.mfuDumpFromPm3Bin(file), format, possibleFormats }
      case MfuDumpFormat.PM3_JSON:
        return { ...MfuMixin.mfuDumpFromPm3Json(file), format, possibleFormats }
      // the page data is the dump, so this format needs no codec of its own
      case MfuDumpFormat.RAW:
        return { ...mfuDumpFromBody(Buffer.from(file)), format, possibleFormats }
    }
  }
}
