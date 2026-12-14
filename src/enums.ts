import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { type EnumLike, type MfuTagFeature } from './types'

export const BYTES_PER_MF1_KEY = 6
/** The length of a MIFARE Ultralight / NTAG `PWD_AUTH` key, in bytes. */
export const BYTES_PER_MFU_KEY = 4
/** The length of the acknowledge a MIFARE Ultralight / NTAG answers a successful `PWD_AUTH` with, in bytes. */
export const BYTES_PER_MFU_PACK = 2
/** The length of a MIFARE Ultralight C 3DES key, in bytes. */
export const BYTES_PER_MFU_TDES_KEY = 16
/** The length of a MIFARE Ultralight / NTAG UID, in bytes. Every emulable type has a double size UID. */
export const BYTES_PER_MFU_UID = 7

export enum AnimationMode {
  FULL = 0,
  SHORT = 1,
  NONE = 2,
  SYMMETRIC = 3,
}

/** Coarse battery charge rating derived by the firmware from the battery level. */
export enum BatteryCondition {
  CRITICAL = 0,
  LOW = 1,
  FAIR = 2,
  GOOD = 3,
  EXCELLENT = 4,
}

export enum ButtonAction {
  /** No Function */
  DISABLE = 0,
  /** Select next slot */
  CYCLE_SLOT_INC = 1,
  /** Select previous slot */
  CYCLE_SLOT_DEC = 2,
  /** Read then simulate the ID/UID card number */
  CLONE_IC_UID = 3,
  /** Show Battery Level */
  BATTERY = 4,
}

export enum ButtonType {
  BUTTON_A = 0x41,
  BUTTON_B = 0x42,
}

export enum Cmd {
  GET_APP_VERSION = 1000,
  CHANGE_DEVICE_MODE = 1001,
  GET_DEVICE_MODE = 1002,
  SET_ACTIVE_SLOT = 1003,
  SET_SLOT_TAG_TYPE = 1004,
  SET_SLOT_DATA_DEFAULT = 1005,
  SET_SLOT_ENABLE = 1006,
  SET_SLOT_TAG_NICK = 1007,
  GET_SLOT_TAG_NICK = 1008,
  SLOT_DATA_CONFIG_SAVE = 1009,
  ENTER_BOOTLOADER = 1010,
  GET_DEVICE_CHIP_ID = 1011,
  GET_DEVICE_ADDRESS = 1012,
  SAVE_SETTINGS = 1013,
  RESET_SETTINGS = 1014,
  SET_ANIMATION_MODE = 1015,
  GET_ANIMATION_MODE = 1016,
  GET_GIT_VERSION = 1017,
  GET_ACTIVE_SLOT = 1018,
  GET_SLOT_INFO = 1019,
  WIPE_FDS = 1020,
  DELETE_SLOT_TAG_NICK = 1021,
  GET_ENABLED_SLOTS = 1023,
  DELETE_SLOT_SENSE_TYPE = 1024,
  GET_BATTERY_INFO = 1025,
  GET_BUTTON_PRESS_CONFIG = 1026,
  SET_BUTTON_PRESS_CONFIG = 1027,
  GET_LONG_BUTTON_PRESS_CONFIG = 1028,
  SET_LONG_BUTTON_PRESS_CONFIG = 1029,
  SET_BLE_PAIRING_KEY = 1030,
  GET_BLE_PAIRING_KEY = 1031,
  DELETE_ALL_BLE_BONDS = 1032,
  GET_DEVICE_MODEL = 1033,
  GET_DEVICE_SETTINGS = 1034,
  GET_DEVICE_CAPABILITIES = 1035,
  GET_BLE_PAIRING_ENABLE = 1036,
  SET_BLE_PAIRING_ENABLE = 1037,
  GET_ALL_SLOT_NICKS = 1038,
  GET_SLEEP_TIMEOUT = 1039,
  SET_SLEEP_TIMEOUT = 1040,
  GET_LONG_PRESS_THRESHOLD = 1041,
  SET_LONG_PRESS_THRESHOLD = 1042,
  GET_BATTERY_INFO_EX = 1043,

  HF14A_SCAN = 2000,
  MF1_DETECT_SUPPORT = 2001,
  MF1_DETECT_PRNG = 2002,
  MF1_STATIC_NESTED_ACQUIRE = 2003,
  MF1_DARKSIDE_ACQUIRE = 2004,
  MF1_DETECT_NT_DIST = 2005,
  MF1_NESTED_ACQUIRE = 2006,
  MF1_AUTH_ONE_KEY_BLOCK = 2007,
  MF1_READ_ONE_BLOCK = 2008,
  MF1_WRITE_ONE_BLOCK = 2009,
  HF14A_RAW = 2010,
  MF1_MANIPULATE_VALUE_BLOCK = 2011,
  MF1_CHECK_KEYS_OF_SECTORS = 2012,
  MF1_HARDNESTED_ACQUIRE = 2013,
  MF1_ENC_NESTED_ACQUIRE = 2014,
  MF1_CHECK_KEYS_ON_BLOCK = 2015,
  HF14A_SCAN_KEEP = 2016,
  HF14A_GET_CONFIG = 2200,
  HF14A_SET_CONFIG = 2201,

  EM410X_SCAN = 3000,
  EM410X_WRITE_TO_T55XX = 3001,
  EM410X_ELECTRA_WRITE_TO_T55XX = 3006,
  HIDPROX_SCAN = 3002,
  HIDPROX_WRITE_TO_T55XX = 3003,
  VIKING_SCAN = 3004,
  VIKING_WRITE_TO_T55XX = 3005,
  ADC_GENERIC_READ = 3009,
  IOPROX_SCAN = 3010,
  IOPROX_WRITE_TO_T55XX = 3011,
  IOPROX_DECODE_RAW = 3012,
  IOPROX_COMPOSE_ID = 3013,
  PAC_SCAN = 3014,
  PAC_WRITE_TO_T55XX = 3015,
  LF_T55XX_WRITE = 3016,
  IDTECK_WRITE_TO_T55XX = 3018,
  JABLOTRON_SCAN = 3019,
  JABLOTRON_WRITE_TO_T55XX = 3020,
  PYRAMID_SCAN = 3021,
  EM4X05_SCAN = 3030,
  LF_SNIFF = 3031,

  MF1_WRITE_EMU_BLOCK_DATA = 4000,
  HF14A_SET_ANTI_COLL_DATA = 4001,
  MF1_SET_DETECTION_ENABLE = 4004,
  MF1_GET_DETECTION_COUNT = 4005,
  MF1_GET_DETECTION_LOG = 4006,
  MF1_GET_DETECTION_ENABLE = 4007,
  MF1_READ_EMU_BLOCK_DATA = 4008,
  MF1_GET_EMULATOR_CONFIG = 4009,
  MF1_GET_GEN1A_MODE = 4010,
  MF1_SET_GEN1A_MODE = 4011,
  MF1_GET_GEN2_MODE = 4012,
  MF1_SET_GEN2_MODE = 4013,
  MF1_GET_BLOCK_ANTI_COLL_MODE = 4014,
  MF1_SET_BLOCK_ANTI_COLL_MODE = 4015,
  MF1_GET_WRITE_MODE = 4016,
  MF1_SET_WRITE_MODE = 4017,
  HF14A_GET_ANTI_COLL_DATA = 4018,
  MF0_NTAG_GET_UID_MAGIC_MODE = 4019,
  MF0_NTAG_SET_UID_MAGIC_MODE = 4020,
  MF0_NTAG_READ_EMU_PAGE_DATA = 4021,
  MF0_NTAG_WRITE_EMU_PAGE_DATA = 4022,
  MF0_NTAG_GET_VERSION_DATA = 4023,
  MF0_NTAG_SET_VERSION_DATA = 4024,
  MF0_NTAG_GET_SIGNATURE_DATA = 4025,
  MF0_NTAG_SET_SIGNATURE_DATA = 4026,
  MF0_NTAG_GET_COUNTER_DATA = 4027,
  MF0_NTAG_SET_COUNTER_DATA = 4028,
  MF0_NTAG_RESET_AUTH_CNT = 4029,
  MF0_NTAG_GET_PAGE_COUNT = 4030,
  MF0_NTAG_GET_WRITE_MODE = 4031,
  MF0_NTAG_SET_WRITE_MODE = 4032,
  MF0_NTAG_SET_DETECTION_ENABLE = 4033,
  MF0_NTAG_GET_DETECTION_COUNT = 4034,
  MF0_NTAG_GET_DETECTION_LOG = 4035,
  MF0_NTAG_GET_DETECTION_ENABLE = 4036,
  MF0_NTAG_GET_EMULATOR_CONFIG = 4037,
  MF1_SET_FIELD_OFF_DO_RESET = 4038,
  MF1_GET_FIELD_OFF_DO_RESET = 4039,
  MF1_GET_PRNG_TYPE = 4040,
  MF1_SET_PRNG_TYPE = 4041,

  EM410X_SET_EMU_ID = 5000,
  EM410X_GET_EMU_ID = 5001,
  HIDPROX_SET_EMU_ID = 5002,
  HIDPROX_GET_EMU_ID = 5003,
  VIKING_SET_EMU_ID = 5004,
  VIKING_GET_EMU_ID = 5005,
  PAC_SET_EMU_ID = 5006,
  PAC_GET_EMU_ID = 5007,
  IOPROX_SET_EMU_ID = 5008,
  IOPROX_GET_EMU_ID = 5009,
  JABLOTRON_SET_EMU_ID = 5010,
  JABLOTRON_GET_EMU_ID = 5011,
  IDTECK_SET_EMU_ID = 5012,
  IDTECK_GET_EMU_ID = 5013,

  HF14A_4_APDU_RECV = 6000,
  HF14A_4_APDU_SEND = 6001,
  HF14A_4_SET_ANTI_COLL = 6002,
  HF14A_4_STATIC_RESP = 6003,
  HF14A_4_READER_APDU = 6004,
  HF14A_4_EMV_SCAN = 6005,
}

export enum DarksideStatus {
  /** normal process */
  OK = 0,
  /** the random number cannot be fixed, this situation may appear on some UID card */
  CANT_FIX_NT = 1,
  /** the direct authentification is successful, maybe the key is just the default one */
  LUCKY_AUTH_OK = 2,
  /** the card does not respond to NACK, it may be a card that fixes Nack logic vulnerabilities */
  NO_NAK_SENT = 3,
  /** card change while running DARKSIDE */
  TAG_CHANGED = 4,
}

export enum DeviceMode {
  TAG = 0,
  READER = 1,
}

export enum DeviceModel {
  ULTRA = 0,
  LITE = 1,
}

export enum DfuFwId {
  BOOTLOADER = 0x00,
  APPLICATION = 0x01,
  SOFTDEVICE = 0x02,
}

export enum DfuFwType {
  SOFTDEVICE = 0x00,
  APPLICATION = 0x01,
  BOOTLOADER = 0x02,
  UNKNOWN = 0xFF,
}

export enum DfuObjType {
  /** Invalid object type. */
  INVALID = 0,
  /** Command object. */
  COMMAND = 1,
  /** Data object. */
  DATA = 2,
}

export enum DfuOp {
  /** Retrieve protocol version. */
  PROTOCOL_VERSION = 0x00,
  /** Create selected object. */
  OBJECT_CREATE = 0x01,
  /** Set receipt notification. */
  RECEIPT_NOTIF_SET = 0x02,
  /** Request CRC of selected object. */
  CRC_GET = 0x03,
  /** Execute selected object. */
  OBJECT_EXECUTE = 0x04,
  /** Select object. */
  OBJECT_SELECT = 0x06,
  /** Retrieve MTU size. */
  MTU_GET = 0x07,
  /** Write selected object. */
  OBJECT_WRITE = 0x08,
  /** Ping. */
  PING = 0x09,
  /** Retrieve hardware version. */
  HARDWARE_VERSION = 0x0A,
  /** Retrieve firmware version. */
  FIRMWARE_VERSION = 0x0B,
  /** Abort the DFU procedure. */
  ABORT = 0x0C,
  /** Response. */
  RESPONSE = 0x60,
  /** Invalid opcode. */
  INVALID = 0xFF,
}

export enum DfuResCode {
  /** Invalid opcode. */
  INVALID = 0x00,
  /** Operation successful. */
  SUCCESS = 0x01,
  /** Opcode not supported. */
  OP_CODE_NOT_SUPPORTED = 0x02,
  /** Missing or invalid parameter value. */
  INVALID_PARAMETER = 0x03,
  /** Not enough memory for the data object. */
  INSUFFICIENT_RESOURCES = 0x04,
  /** Data object does not match the firmware and hardware requirements, the signature is wrong, or parsing the command failed. */
  INVALID_OBJECT = 0x05,
  /** Not a valid object type for a Create request. */
  UNSUPPORTED_TYPE = 0x07,
  /** The state of the DFU process does not allow this operation. */
  OPERATION_NOT_PERMITTED = 0x08,
  /** Operation failed. */
  OPERATION_FAILED = 0x0A,
  /** Extended error. The next byte of the response contains the error code of the extended error. */
  EXT_ERROR = 0x0B,
  /** No extended error code has been set. This error indicates an implementation problem. */
  NO_ERROR = 0x0B00,
  /** Invalid error code. This error code should never be used outside of development. */
  INVALID_ERROR_CODE = 0x0B01,
  /** The format of the command was incorrect. This error code is not used in the current implementation, because NRF_DFU_RES_CODE_OP_CODE_NOT_SUPPORTED and NRF_DFU_RES_CODE_INVALID_PARAMETER cover all possible format errors. */
  WRONG_COMMAND_FORMAT = 0x0B02,
  /** The command was successfully parsed, but it is not supported or unknown. */
  UNKNOWN_COMMAND = 0x0B03,
  /** The init command is invalid. The init packet either has an invalid update type or it is missing required fields for the update type (for example, the init packet for a SoftDevice update is missing the SoftDevice size field). */
  INIT_COMMAND_INVALID = 0x0B04,
  /** The firmware version is too low. For an application or SoftDevice, the version must be greater than or equal to the current version. For a bootloader, it must be greater than the current version. to the current version. This requirement prevents downgrade attacks. */
  FW_VERSION_FAILURE = 0x0B05,
  /** The hardware version of the device does not match the required hardware version for the update. */
  HW_VERSION_FAILURE = 0x0B06,
  /** The array of supported SoftDevices for the update does not contain the FWID of the current SoftDevice or the first FWID is '0' on a bootloader which requires the SoftDevice to be present. */
  SD_VERSION_FAILURE = 0x0B07,
  /** The init packet does not contain a signature. This error code is not used in the current implementation, because init packets without a signature are regarded as invalid. */
  SIGNATURE_MISSING = 0x0B08,
  /** The hash type that is specified by the init packet is not supported by the DFU bootloader. */
  WRONG_HASH_TYPE = 0x0B09,
  /** The hash of the firmware image cannot be calculated. */
  HASH_FAILED = 0x0B0A,
  /** The type of the signature is unknown or not supported by the DFU bootloader. */
  WRONG_SIGNATURE_TYPE = 0x0B0B,
  /** The hash of the received firmware image does not match the hash in the init packet. */
  VERIFICATION_FAILED = 0x0B0C,
  /** The available space on the device is insufficient to hold the firmware. */
  INSUFFICIENT_SPACE = 0x0B0D,
}

export enum FreqType {
  /** No Freq */
  NONE = 0,
  /** Low Freq: 125 kHz */
  LF = 1,
  /** High Freq: 13.56 MHz */
  HF = 2,
}

export enum Hf14aBccMode {
  /** follow standard */
  STANDARD = 0,
  /** auto calculate from UID */
  UID_CALC = 1,
  /** use BCC from block 0 */
  BLOCK0 = 2,
}

export enum Hf14aCascadeLevelMode {
  /** follow standard */
  STANDARD = 0,
  /** force this cascade level */
  FORCE = 1,
  /** skip this cascade level */
  SKIP = 2,
}

export enum Hf14aRatsMode {
  /** follow standard */
  STANDARD = 0,
  /** force RATS */
  FORCE = 1,
  /** skip RATS */
  SKIP = 2,
}

export enum HidProxFormat {
  /** HID H10301 26-bit */
  H10301 = 1,
  /** Indala 26-bit */
  IND26 = 2,
  /** Indala 27-bit */
  IND27 = 3,
  /** Indala ASC 27-bit */
  INDASC27 = 4,
  /** Tecom 27-bit */
  TECOM27 = 5,
  /** 2804 Wiegand 28-bit */
  W2804 = 6,
  /** Indala 29-bit */
  IND29 = 7,
  /** ATS Wiegand 30-bit */
  ATSW30 = 8,
  /** HID ADT 31-bit */
  ADT31 = 9,
  /** HID Check Point 32-bit */
  HCP32 = 10,
  /** HID Hewlett-Packard 32-bit */
  HPP32 = 11,
  /** Kastle 32-bit */
  KASTLE = 12,
  /** Indala/Kantech KFS 32-bit */
  KANTECH = 13,
  /** Wiegand 32-bit */
  WIE32 = 14,
  /** HID D10202 33-bit */
  D10202 = 15,
  /** HID H10306 34-bit */
  H10306 = 16,
  /** Honeywell/Northern N10002 34-bit */
  N10002 = 17,
  /** Indala Optus 34-bit */
  OPTUS34 = 18,
  /** Cardkey Smartpass 34-bit */
  SMP34 = 19,
  /** BQT 34-bit */
  BQT34 = 20,
  /** HID Corporate 1000 35-bit Std */
  C1K35S = 21,
  /** HID KeyScan 36-bit */
  C15001 = 22,
  /** HID Simplex 36-bit */
  S12906 = 23,
  /** HID 36-bit Siemens */
  SIE36 = 24,
  /** HID H10320 37-bit BCD */
  H10320 = 25,
  /** HID H10302 37-bit huge ID */
  H10302 = 26,
  /** HID H10304 37-bit */
  H10304 = 27,
  /** HID P10004 37-bit PCSC */
  P10004 = 28,
  /** HID Generic 37-bit */
  HGEN37 = 29,
  /** PointGuard MDI 37-bit */
  MDI37 = 30,
  /** HID ACTProx 36-bit */
  ACTPHID = 42,
}

export enum Mf1EmuWriteMode {
  /** Normal write as standard mifare */
  NORMAL = 0,
  /** Send NACK to write attempts */
  DENIED = 1,
  /** Acknowledge writes, but don't remember contents */
  DECEIVE = 2,
  /** Store data to RAM, but not save to persistent storage */
  SHADOW = 3,
  /** Shadow requested, will be changed to SHADOW and stored to ROM */
  SHADOW_REQ = 4,
}

export enum Mf1KeyType {
  KEY_A = 0x60,
  KEY_B = 0x61,
}

export enum Mf1PrngType {
  /** StaticNested: the random number of the card response is fixed */
  STATIC = 0,
  /** Nested: the random number of the card response is weak */
  WEAK = 1,
  /** HardNested: the random number of the card response is unpredictable */
  HARD = 2,
}

/**
 * Operators of mifare classic value block manipulation.
 */
export enum Mf1VblockOperator {
  /** decrement value by X (0 ~ 2147483647) from src to dst */
  DECREMENT = 0xC0,
  /** increment value by X (0 ~ 2147483647) from src to dst */
  INCREMENT = 0xC1,
  /** copy value from src to dst (Restore and Transfer) */
  RESTORE = 0xC2,
}

export enum MfuCmd {
  CHECK_TEARING_EVENT = 0x3E,
  COMP_WRITE = 0xA0,
  FAST_READ = 0x3A,
  GET_VERSION = 0x60,
  INCR_CNT = 0xA5,
  /**
   * 3DES Authentication for MF0ICU2. Known issue of MIFARE Ultralight C ([#252](https://github.com/taichunmin/chameleon-ultra.js/issues/252)).
   */
  TDES_AUTH = 0x1A,
  PWD_AUTH = 0x1B,
  READ = 0x30,
  READ_CNT = 0x39,
  READ_SIG = 0x3C,
  VCSL = 0x4B,
  WRITE = 0xA2,
}

/**
 * What {@link ChameleonUltra.mfuDumpToFindings} found in a dump, one stable code per thing it looks at. The code is what a caller matches on; the message beside it is for a human and its wording is not a contract.
 *
 * {@link MfuDumpFindingCode.BODY_INVALID | `BODY_INVALID`}, {@link MfuDumpFindingCode.TAG_TYPE_INVALID | `TAG_TYPE_INVALID`}, {@link MfuDumpFindingCode.TAG_TYPE_UNRESOLVED | `TAG_TYPE_UNRESOLVED`} and {@link MfuDumpFindingCode.PAGE_COUNT | `PAGE_COUNT`} say the report itself is limited: what was handed in is not a dump, or not one of a product that can be reasoned about. The rest are about the dump's own content, and each names the datasheet field it comes from.
 *
 * A code absent from a report means only that nothing was found — for a product that has no such field at all, nothing is looked at and nothing is reported, which is why {@link MfuFirstCfgPageByTagType}, {@link MfuDynLockPagesPerBitByTagType} and {@link MfuCcByTagType} decide what runs.
 */
export enum MfuDumpFindingCode {
  /** Bit 5 of the `ACCESS` byte is set, which every datasheet of this family reserves as RFUI. */
  ACCESS_RFUI_SET = 'accessRfuiSet',
  /** `AUTH0` is past the product's last page but is not the `0xFF` that means "deliberately disabled", so password protection is off by what reads as a typo. */
  AUTH0_PAST_LAST_PAGE = 'auth0PastLastPage',
  /** `AUTHLIM` is not `0`, so the tag stops accepting `PWD_AUTH` for good once that many attempts have failed. */
  AUTHLIM_SET = 'authlimSet',
  /** Block-locking bits are set, freezing lock bits rather than locking a page. */
  BLOCK_LOCK_SET = 'blockLockSet',
  /** What was given is not a `Buffer` of whole `4 bytes` pages, so it is not a dump at all. */
  BODY_INVALID = 'bodyInvalid',
  /** Page `3` holds a Capability Container that is not the one the product ships ({@link MfuCcByTagType}), so a reader would size its NDEF data area from a value that does not fit. */
  CC_MISMATCH = 'ccMismatch',
  /** `CFGLCK` is set. Writing it is irreversible on every product that has it. */
  CFGLCK_SET = 'cfglckSet',
  /** A check byte does not match the UID beside it, which breaks anti-collision and stops the tag answering a reader at all. */
  CHECK_BYTE = 'checkByte',
  /** The page where the product keeps its key is all zeros, which is what a real tag answers in place of its key rather than a key anyone chose. */
  KEY_PAGE_ZERO = 'keyPageZero',
  /** One shape of lock bytes marks pages read-only. Setting a lock bit is irreversible on every product of this family. */
  LOCKED_PAGES = 'lockedPages',
  /** `NFC_CNT_EN` is set on a product with no NFC counter for it to enable, where the bit does nothing. */
  NFC_COUNTER_ABSENT = 'nfcCounterAbsent',
  /** The dump is not the page count of the product it is for, or — with no tag type given — of any product this device can emulate. */
  PAGE_COUNT = 'pageCount',
  /** The tag type given is not one this device can emulate, so nothing product-specific was looked at. */
  TAG_TYPE_INVALID = 'tagTypeInvalid',
  /** No tag type was given and the page count belongs to two products, so nothing product-specific was looked at. The report is not a clean bill of health — pass the tag type to get one. */
  TAG_TYPE_UNRESOLVED = 'tagTypeUnresolved',
}

/** How much a {@link MfuDumpFindingCode} matters. Neither level refuses anything — {@link ChameleonUltra.mfuDumpToFindings} reports and the caller decides. */
export enum MfuDumpFindingLevel {
  /** The dump contradicts itself or the product it claims to be, and writing it produces a tag that misbehaves. */
  ERROR = 'error',
  /** The dump is coherent, but writing it does something permanent or something other than what it looks like. */
  WARNING = 'warning',
}

/**
 * Why {@link ChameleonUltra.mfuDumpToWritePlan} left a page out of a plan that a group selection asked for, one stable code per reason. The code is what a caller matches on; the message beside it is for a human and its wording is not a contract.
 *
 * Every one of them means the same thing about the write: that part of it does not happen. Nothing here is recoverable by the planner — it plans what it can establish and never guesses about a page whose write cannot be taken back.
 */
export enum MfuWritePlanSkipCode {
  /** What was given is not a `Buffer` of the tag type's dump length, so it is not a dump of that product and nothing was planned. */
  BODY_INVALID = 'bodyInvalid',
  /** A group was selected that the product has no pages for — {@link TagType.MF0_ICU1 | `MF0_ICU1`}'s configuration pages, which it does not have. The rest of the plan is unaffected; this exists so that ticking a box is never a silent no-op. */
  GROUP_ABSENT = 'groupAbsent',
  /** Page 2 has to be composed from both the dump and the tag, and no `4 bytes` read-back of it was supplied. The two halves of that page belong to different groups and a write is a whole page, so writing it would have applied a group the caller did not select. */
  PAGE_2_NO_READ_BACK = 'page2NoReadBack',
  /** The tag type given is not one this device can emulate, so its pages could not be grouped and nothing was planned. */
  TAG_TYPE_INVALID = 'tagTypeInvalid',
}

/**
 * The dump file formats {@link ChameleonUltra.mfuDumpFromFile} tells apart, each named after the codec pair that reads and writes it.
 *
 * Four of them are somebody's file format, and each has a codec of its own. {@link MfuDumpFormat.RAW | `RAW`} is not: it is the page data with nothing in front of it and nothing behind it, which is what the official CLI writes to any file it was not told to write as hex. It needs no codec — a dump *is* that — and exists here only as something detection can conclude.
 */
export enum MfuDumpFormat {
  /** The hex text of the official CLI's `hf mfu eload` and `esave`, read by {@link ChameleonUltra.mfuDumpFromEml}. */
  EML = 'eml',
  /** The `.nfc` file of a [Flipper Zero](https://github.com/flipperdevices/flipperzero-firmware), read by {@link ChameleonUltra.mfuDumpFromFlipper}. */
  FLIPPER = 'flipper',
  /** The binary file of [proxmark3](https://github.com/RfidResearchGroup/proxmark3)'s `hf mfu dump`, read by {@link ChameleonUltra.mfuDumpFromPm3Bin}. */
  PM3_BIN = 'pm3Bin',
  /** The JSON file of [proxmark3](https://github.com/RfidResearchGroup/proxmark3)'s `hf mfu dump`, read by {@link ChameleonUltra.mfuDumpFromPm3Json}. */
  PM3_JSON = 'pm3Json',
  /** The page data of a dump and nothing else, with no prefix in front of it. */
  RAW = 'raw',
}

export enum MfuEmuWriteMode {
  /** Normal write as standard mifare */
  NORMAL = 0,
  /** Send NACK to write attempts */
  DENIED = 1,
  /** Acknowledge writes, but don't remember contents */
  DECEIVE = 2,
  /** Store data to RAM, but not save to persistent storage */
  SHADOW = 3,
  /** Shadow requested, will be changed to SHADOW and stored to ROM */
  SHADOW_REQ = 4,
}

/**
 * What a MIFARE Ultralight EV1 / NTAG mirrors into its user memory as ASCII, the `MIRROR_CONF` field in the first configuration page.
 *
 * The mirror is assembled while the tag is read, so it never occupies the pages it appears in — writing to them still stores what you wrote. Where it appears is the mirror page and mirror byte, which {@link ChameleonUltra.mfuDumpToCfg} decodes alongside this.
 *
 * Only the NTAG family mirrors anything: the two MIFARE Ultralight EV1 types have no ASCII mirror at all, and {@link TagType.NTAG_210 | `NTAG_210`} and {@link TagType.NTAG_212 | `NTAG_212`} have no NFC counter to mirror, which leaves them {@link MfuMirrorMode.OFF | `OFF`} and {@link MfuMirrorMode.UID | `UID`}. A product that mirrors nothing still stores the bits, so they decode either way.
 *
 * @see [NTAG213/215/216](https://www.nxp.com/docs/en/data-sheet/NTAG213_215_216.pdf) §8.5.5 "ASCII mirror function", and [`is_ntag()` | RfidResearchGroup/ChameleonUltra](https://github.com/RfidResearchGroup/ChameleonUltra/blob/3d1ffe9b4744c22b594d4c11997851eaabeea3d7/firmware/application/src/rfid/nfctag/hf/nfc_mf0_ntag.c#L276), which is what gates the emulator's own mirroring.
 */
export enum MfuMirrorMode {
  /** Nothing is mirrored. */
  OFF = 0,
  /** The `7 bytes` UID, as `14 bytes` of ASCII hex. */
  UID = 1,
  /** The NFC counter, as `6 bytes` of ASCII hex. */
  COUNTER = 2,
  /** The UID, an `x` separator and the NFC counter, `21 bytes` in all. */
  UID_COUNTER = 3,
}

export enum NxpMfuType {
  UNKNOWN = 0x0,
  UL = 1,
  UL_C = 2,
  UL_EV1_48 = 3,
  UL_EV1_128 = 4,
  NTAG = 5,
  NTAG_203 = 6,
  NTAG_210 = 7,
  NTAG_212 = 8,
  NTAG_213 = 9,
  NTAG_215 = 10,
  NTAG_216 = 11,
  MY_D = 12,
  MY_D_NFC = 13,
  /** my-d move / my-d move NFC */
  MY_D_MOVE = 14,
  MY_D_MOVE_LEAN = 15,
  NTAG_I2C_1K = 16,
  NTAG_I2C_2K = 17,
  NTAG_I2C_1K_PLUS = 18,
  NTAG_I2C_2K_PLUS = 19,
  FUDAN_UL = 20,
  NTAG_213_F = 21,
  NTAG_216_F = 22,
  UL_EV1 = 23,
  UL_NANO_40 = 24,
  NTAG_213_TT = 25,
  NTAG_213_C = 26,
  NTAG_210u = 27,
  UL_AES = 28,
}

export enum TagType {
  // 特定的且必須存在的標誌不存在的類型
  UNDEFINED = 0,
  // 1xx: ASK Tag-Talk-First
  EM410X = 100,
  EM410X_16 = 101,
  EM410X_32 = 102,
  EM410X_64 = 103,
  EM410X_ELECTRA = 104,
  PAC = 150,
  Viking = 170,
  Jablotron = 180,
  // 2xx: FSK Tag-Talk-First
  HIDProx = 200,
  ioProx = 201,
  Pyramid = 202,
  // 3xx: PSK Tag-Talk-First
  IDTECK = 310,
  // 4xx: Reader-Talk-First
  LF_END = 999,
  // 10xx: MIFARE Classic series
  MIFARE_Mini = 1000,
  MIFARE_1024 = 1001,
  MIFARE_2048 = 1002,
  MIFARE_4096 = 1003,
  // 11xx: MFUL / NTAG series
  /** NTAG213 (NT2H1511) */
  NTAG_213 = 1100,
  /** NTAG215 (NT2H1511) */
  NTAG_215 = 1101,
  /** NTAG216 (NT2H1611) */
  NTAG_216 = 1102,
  /** Mifare Ultralight (MF0ICU1) */
  MF0_ICU1 = 1103,
  /** Mifare Ultralight C (MF0ICU2) */
  MF0_ICU2 = 1104,
  /** Mifare Ultralight EV1 (MF0UL11/MF0ULH11) */
  MF0_UL11 = 1105,
  /** Mifare Ultralight EV2 (MF0UL21/MF0ULH21) */
  MF0_UL21 = 1106,
  /** NTAG210 (NT2L1011) */
  NTAG_210 = 1107,
  /** NTAG212 (NT2L1211) */
  NTAG_212 = 1108,
  // 12xx: MIFARE Plus series
  // 13xx: DESFire series
  // 14xx: ST25TA series
  // 30xx: ISO14443-4 T=CL series
  /** ISO14443-4 T=CL, emulated by Static Responses or host APDU exchange */
  HF14A_4 = 3000,
}

export enum Slot {
  SLOT_1 = 0,
  SLOT_2 = 1,
  SLOT_3 = 2,
  SLOT_4 = 3,
  SLOT_5 = 4,
  SLOT_6 = 5,
  SLOT_7 = 6,
  SLOT_8 = 7,
}

export enum UltraResCode {
  /** IC card operation is successful */
  HF_TAG_OK = 0x00,
  /** IC card not found */
  HF_TAG_NOT_FOUND = 0x01,
  /** Abnormal IC card status */
  HF_ERR_STAT = 0x02,
  /** IC card communication verification abnormal */
  HF_ERR_CRC = 0x03,
  /** IC card conflict */
  HF_COLLISION = 0x04,
  /** IC card BCC error */
  HF_ERR_BCC = 0x05,
  /** MF card verification failed */
  MF_ERR_AUTH = 0x06,
  /** IC card parity error */
  HF_ERR_PARITY = 0x07,
  /** ATS should be present but card NAKed, or ATS too large */
  HF_ERR_ATS = 0x08,

  /** LF tag operation is successful */
  LF_TAG_OK = 0x40,
  /** Unable to search for a valid LF tag */
  LF_TAG_NO_FOUND = 0x41,
  /** LF tag requires login before read */
  LF_TAG_LOGIN_REQUIRED = 0x42,

  /** Invalid param error */
  PAR_ERR = 0x60,
  /** Wrong device mode error */
  DEVICE_MODE_ERROR = 0x66,
  /** invalid cmd error */
  INVALID_CMD = 0x67,
  /** Device operation succeeded */
  DEVICE_SUCCESS = 0x68,
  /** Not implemented error */
  NOT_IMPLEMENTED = 0x69,
  /** Flash write failed */
  FLASH_WRITE_FAIL = 0x70,
  /** Flash read failed */
  FLASH_READ_FAIL = 0x71,
  /** Invalid slot type */
  INVALID_SLOT_TYPE = 0x72,
  /** Memory allocation or access error */
  MEM_ERR = 0x73,
  /** Unable to create the response of cmd */
  CREATE_RESPONSE_ERR = 0x74,
  /** Execution of cmd failed */
  CMD_ERR = 0x75,
}

export function createIsEnum <T extends EnumLike> (e: T): (val: any) => val is T[keyof T] {
  const ev = new Set(_.values(_.pickBy(e, (v, k) => !_.isNumber(e[v]))))
  return (val: any): val is T[keyof T] => ev.has(val)
}

/**
 * Narrow to one of `arr`'s elements.
 *
 * The narrowed type is `T[number]`, **not** `ValueOf<T>`: on a tuple, `ValueOf` resolves to `T[keyof T]`, which drags in `length` and every `Array` method alongside the elements. That union is wide enough to still satisfy most call sites, so the mistake stays invisible until a narrowed value is passed somewhere that wants the element type itself.
 */
export function createIsValueOfArr <T extends readonly any[]> (arr: T): (val: any) => val is T[number] {
  const set = new Set(arr)
  return (val: any): val is T[number] => set.has(val)
}

export const isAnimationMode = /* @__PURE__ */ createIsEnum(AnimationMode)
export const isBatteryCondition = /* @__PURE__ */ createIsEnum(BatteryCondition)
export const isButtonAction = /* @__PURE__ */ createIsEnum(ButtonAction)
export const isButtonType = /* @__PURE__ */ createIsEnum(ButtonType)
export const isCmd = /* @__PURE__ */ createIsEnum(Cmd)
export const isDarksideStatus = /* @__PURE__ */ createIsEnum(DarksideStatus)
export const isDeviceMode = /* @__PURE__ */ createIsEnum(DeviceMode)
export const isDeviceModel = /* @__PURE__ */ createIsEnum(DeviceModel)
export const isDfuFwId = /* @__PURE__ */ createIsEnum(DfuFwId)
export const isFreqType = /* @__PURE__ */ createIsEnum(FreqType)
export const isHf14aBccMode = /* @__PURE__ */ createIsEnum(Hf14aBccMode)
export const isHf14aCascadeLevelMode = /* @__PURE__ */ createIsEnum(Hf14aCascadeLevelMode)
export const isHf14aRatsMode = /* @__PURE__ */ createIsEnum(Hf14aRatsMode)
export const isMf1EmuWriteMode = /* @__PURE__ */ createIsEnum(Mf1EmuWriteMode)
export const isMf1KeyType = /* @__PURE__ */ createIsEnum(Mf1KeyType)
export const isMf1PrngType = /* @__PURE__ */ createIsEnum(Mf1PrngType)
export const isMf1VblockOperator = /* @__PURE__ */ createIsEnum(Mf1VblockOperator)
export const isMfuEmuWriteMode = /* @__PURE__ */ createIsEnum(MfuEmuWriteMode)
export const isMfuMirrorMode = /* @__PURE__ */ createIsEnum(MfuMirrorMode)
export const isSlot = /* @__PURE__ */ createIsEnum(Slot)
export const isTagType = /* @__PURE__ */ createIsEnum(TagType)
export const isUltraResCode = /* @__PURE__ */ createIsEnum(UltraResCode)

export const isSuccessUltraResCode = /* @__PURE__ */ createIsValueOfArr([
  UltraResCode.HF_TAG_OK,
  UltraResCode.LF_TAG_OK,
  UltraResCode.DEVICE_SUCCESS,
] as const)
export const isMfuEmuTagType = /* @__PURE__ */ createIsValueOfArr([
  TagType.MF0_ICU1,
  TagType.MF0_ICU2,
  TagType.MF0_UL11,
  TagType.MF0_UL21,
  TagType.NTAG_210,
  TagType.NTAG_212,
  TagType.NTAG_213,
  TagType.NTAG_215,
  TagType.NTAG_216,
] as const)
export const isValidDfuObjType = /* @__PURE__ */ createIsValueOfArr([
  DfuObjType.COMMAND,
  DfuObjType.DATA,
] as const)
export const isValidFreqType = /* @__PURE__ */ createIsValueOfArr([
  FreqType.HF,
  FreqType.LF,
] as const)

export const TagTypeLfIdLen = /* @__PURE__ */ new Map<TagType, number>([
  [TagType.EM410X, 5],
  [TagType.EM410X_16, 5],
  [TagType.EM410X_32, 5],
  [TagType.EM410X_64, 5],
  [TagType.EM410X_ELECTRA, 13],
  [TagType.PAC, 8],
  [TagType.Viking, 4],
  [TagType.Jablotron, 5],
  [TagType.HIDProx, 13],
  [TagType.ioProx, 16],
  [TagType.Pyramid, 16],
  [TagType.IDTECK, 8],
])

// facility, id, issueLevel, oem
export const HidProxFormatLimit = /* @__PURE__ */ new Map<HidProxFormat, [number, number, number, number]>([
  [HidProxFormat.H10301, [0xFF, 0xFFFF, 0, 0]],
  [HidProxFormat.IND26, [0xFFF, 0xFFF, 0, 0]],
  [HidProxFormat.IND27, [0x1FFF, 0x3FFF, 0, 0]],
  [HidProxFormat.INDASC27, [0x1FFF, 0x3FFF, 0, 0]],
  [HidProxFormat.TECOM27, [0x7FF, 0xFFFF, 0, 0]],
  [HidProxFormat.W2804, [0xFF, 0x7FFF, 0, 0]],
  [HidProxFormat.IND29, [0x1FFF, 0xFFFF, 0, 0]],
  [HidProxFormat.ATSW30, [0xFFF, 0xFFFF, 0, 0]],
  [HidProxFormat.ADT31, [0xF, 0x7FFFFF, 0, 0]],
  [HidProxFormat.HCP32, [0, 0x3FFF, 0, 0]],
  [HidProxFormat.HPP32, [0xFFF, 0x7FFFF, 0, 0]],
  [HidProxFormat.KASTLE, [0xFF, 0xFFFF, 0x1F, 0]],
  [HidProxFormat.KANTECH, [0xFF, 0xFFFF, 0, 0]],
  [HidProxFormat.WIE32, [0xFFF, 0xFFFF, 0, 0]],
  [HidProxFormat.D10202, [0x7F, 0xFFFFFF, 0, 0]],
  [HidProxFormat.H10306, [0xFFFF, 0xFFFF, 0, 0]],
  [HidProxFormat.N10002, [0xFFFF, 0xFFFF, 0, 0]],
  [HidProxFormat.OPTUS34, [0x3FF, 0xFFFF, 0, 0]],
  [HidProxFormat.SMP34, [0x3FF, 0xFFFF, 0x7, 0]],
  [HidProxFormat.BQT34, [0xFF, 0xFFFFFF, 0, 0]],
  [HidProxFormat.C1K35S, [0xFFF, 0xFFFFF, 0, 0]],
  [HidProxFormat.C15001, [0xFF, 0xFFFF, 0, 0x3FF]],
  [HidProxFormat.S12906, [0xFF, 0xFFFFFF, 0x3, 0]],
  [HidProxFormat.SIE36, [0x3FFFF, 0xFFFF, 0, 0]],
  [HidProxFormat.H10320, [0, 99999999, 0, 0]],
  [HidProxFormat.H10302, [0, 0x7FFFFFFFF, 0, 0]],
  [HidProxFormat.H10304, [0xFFFF, 0x7FFFF, 0, 0]],
  [HidProxFormat.P10004, [0x1FFF, 0x3FFFF, 0, 0]],
  [HidProxFormat.HGEN37, [0, 0xFFFFFFFF, 0, 0]],
  [HidProxFormat.MDI37, [0xF, 0x1FFFFFFF, 0, 0]],
])

export const HidProxFormatName = /* @__PURE__ */ new Map<HidProxFormat, string>([
  [HidProxFormat.H10301, 'HID H10301 26-bit'],
  [HidProxFormat.IND26, 'Indala 26-bit'],
  [HidProxFormat.IND27, 'Indala 27-bit'],
  [HidProxFormat.INDASC27, 'Indala ASC 27-bit'],
  [HidProxFormat.TECOM27, 'Tecom 27-bit'],
  [HidProxFormat.W2804, '2804 Wiegand 28-bit'],
  [HidProxFormat.IND29, 'Indala 29-bit'],
  [HidProxFormat.ATSW30, 'ATS Wiegand 30-bit'],
  [HidProxFormat.ADT31, 'HID ADT 31-bit'],
  [HidProxFormat.HCP32, 'HID Check Point 32-bit'],
  [HidProxFormat.HPP32, 'HID Hewlett-Packard 32-bit'],
  [HidProxFormat.KASTLE, 'Kastle 32-bit'],
  [HidProxFormat.KANTECH, 'Indala/Kantech KFS 32-bit'],
  [HidProxFormat.WIE32, 'Wiegand 32-bit'],
  [HidProxFormat.D10202, 'HID D10202 33-bit'],
  [HidProxFormat.H10306, 'HID H10306 34-bit'],
  [HidProxFormat.N10002, 'Honeywell/Northern N10002 34-bit'],
  [HidProxFormat.OPTUS34, 'Indala Optus 34-bit'],
  [HidProxFormat.SMP34, 'Cardkey Smartpass 34-bit'],
  [HidProxFormat.BQT34, 'BQT 34-bit'],
  [HidProxFormat.C1K35S, 'HID Corporate 1000 35-bit Std'],
  [HidProxFormat.C15001, 'HID KeyScan 36-bit'],
  [HidProxFormat.S12906, 'HID Simplex 36-bit'],
  [HidProxFormat.SIE36, 'HID 36-bit Siemens'],
  [HidProxFormat.H10320, 'HID H10320 37-bit BCD'],
  [HidProxFormat.H10302, 'HID H10302 37-bit huge ID'],
  [HidProxFormat.H10304, 'HID H10304 37-bit'],
  [HidProxFormat.P10004, 'HID P10004 37-bit PCSC'],
  [HidProxFormat.HGEN37, 'HID Generic 37-bit'],
  [HidProxFormat.MDI37, 'PointGuard MDI 37-bit'],
])

export const Mf1AtqaSakDefaultMap = {
  4: {
    [TagType.MIFARE_Mini]: [[0x04, 0x00], [0x09]],
    [TagType.MIFARE_1024]: [[0x04, 0x00], [0x08]], // example: ABCDEF00 89 08 0400 6263646566676869
    [TagType.MIFARE_2048]: [[0x04, 0x00], [0x08]],
    [TagType.MIFARE_4096]: [[0x02, 0x00], [0x18]],
  },
  7: {
    [TagType.MIFARE_Mini]: [[0x44, 0x00], [0x09]],
    [TagType.MIFARE_1024]: [[0x44, 0x00], [0x08]], // example: 04FE5572AA4880 88 4400 C82000000000
    [TagType.MIFARE_2048]: [[0x44, 0x00], [0x08]],
    [TagType.MIFARE_4096]: [[0x42, 0x00], [0x18]],
  },
} as const

export const MfuVerToNxpMfuType = /* @__PURE__ */ new Map([
  ['0004030101000B', NxpMfuType.UL_EV1_48],
  ['0004030101000E', NxpMfuType.UL_EV1_128],
  ['0004030102000B', NxpMfuType.UL_NANO_40],
  ['0004030104000F03', NxpMfuType.UL_AES],
  ['0004030201000B', NxpMfuType.UL_EV1_48],
  ['0004030201000E', NxpMfuType.UL_EV1_128],
  ['0004040101000B', NxpMfuType.NTAG_210],
  ['0004040101000E', NxpMfuType.NTAG_212],
  ['0004040102000B', NxpMfuType.NTAG_210u],
  ['0004040201000F', NxpMfuType.NTAG_213],
  ['00040402010011', NxpMfuType.NTAG_215],
  ['00040402010013', NxpMfuType.NTAG_216],
  ['0004040201010F', NxpMfuType.NTAG_213_C],
  ['0004040202000B', NxpMfuType.NTAG_210u],
  ['0004040203000F', NxpMfuType.NTAG_213_TT],
  ['0004040401000F', NxpMfuType.NTAG_213_F],
  ['00040404010013', NxpMfuType.NTAG_216_F],
  ['00040405020113', NxpMfuType.NTAG_I2C_1K],
  ['00040405020115', NxpMfuType.NTAG_I2C_2K],
  ['00040405020213', NxpMfuType.NTAG_I2C_1K_PLUS],
  ['00040405020215', NxpMfuType.NTAG_I2C_2K_PLUS],
  ['0034210101000E', NxpMfuType.UL_EV1_128], // Mikron JSC Russia EV1 41 pages tag
  ['0053040201000F', NxpMfuType.NTAG_213], // Shanghai Feiju Microelectronics Co. Ltd. China (Xiaomi Air Purifier filter)
])

/**
 * Get the page count of a MIFARE Ultralight / NTAG product, keyed by either the {@link TagType} the device emulates or the {@link NxpMfuType} identified on the antenna. Both give the same count for the same product.
 *
 * Values are a count of pages, not the number of the last page, so a dump is this count × 4 bytes. For how many pages the emulator holds, ask {@link ChameleonUltra.cmdMfuGetEmuPageSize}.
 */
export const MfuMaxPage = /* @__PURE__ */ new Map<NxpMfuType | TagType, number>([
  [NxpMfuType.FUDAN_UL, 0x10],
  [NxpMfuType.MY_D_MOVE_LEAN, 0x10],
  [NxpMfuType.MY_D_MOVE, 0x26],
  [NxpMfuType.MY_D_NFC, 0x100],
  [NxpMfuType.MY_D, 0x10],
  [NxpMfuType.NTAG_203, 0x2A],
  [NxpMfuType.NTAG_210, 0x14],
  [NxpMfuType.NTAG_210u, 0x14],
  [NxpMfuType.NTAG_212, 0x29],
  [NxpMfuType.NTAG_213_C, 0x2D],
  [NxpMfuType.NTAG_213_F, 0x2D],
  [NxpMfuType.NTAG_213_TT, 0x2D],
  [NxpMfuType.NTAG_213, 0x2D],
  [NxpMfuType.NTAG_215, 0x87],
  [NxpMfuType.NTAG_216_F, 0xE7],
  [NxpMfuType.NTAG_216, 0xE7],
  [NxpMfuType.NTAG_I2C_1K_PLUS, 0xEA],
  [NxpMfuType.NTAG_I2C_1K, 0xEA],
  [NxpMfuType.NTAG_I2C_2K_PLUS, 0xEA],
  [NxpMfuType.NTAG_I2C_2K, 0xEA],
  [NxpMfuType.UL_AES, 0x38],
  [NxpMfuType.UL_C, 0x30],
  [NxpMfuType.UL_EV1_128, 0x29],
  [NxpMfuType.UL_EV1_48, 0x14],
  [NxpMfuType.UL_EV1, 0x14],
  [NxpMfuType.UL_NANO_40, 0x0B],
  [NxpMfuType.UL, 0x10],
  [TagType.MF0_ICU1, 0x10],
  [TagType.MF0_ICU2, 0x30],
  [TagType.MF0_UL11, 0x14],
  [TagType.MF0_UL21, 0x29],
  [TagType.NTAG_210, 0x14],
  [TagType.NTAG_212, 0x29],
  [TagType.NTAG_213, 0x2D],
  [TagType.NTAG_215, 0x87],
  [TagType.NTAG_216, 0xE7],
])

/**
 * The NFC Forum Type 2 Tag Capability Container that fits a MIFARE Ultralight / NTAG product, keyed by the {@link TagType} the device emulates.
 *
 * `E1 10 <MLEN> 00`, where `MLEN` is the NDEF data area size in units of 8 bytes. `MLEN` is **not** computable from the page count — NXP ships NTAG215 and NTAG216 announcing slightly less than their user memory — so every value here is transcribed rather than derived.
 *
 * The five NTAG values are the delivery state from their datasheets ([NTAG210/212](https://www.nxp.com/docs/en/data-sheet/NTAG210_212.pdf) §8.5.6, [NTAG213/215/216](https://www.nxp.com/docs/en/data-sheet/NTAG213_215_216.pdf) §8.5.6), so {@link ChameleonUltra.mfuGenBlankDump} writes them by default. The four Ultralight types have **no** Capability Container at delivery — page 3 leaves the factory as a blank OTP area — so their values are what you would write to NDEF-format one, covering that type's user memory: 48 bytes for {@link TagType.MF0_ICU1} and {@link TagType.MF0_UL11}, 128 for {@link TagType.MF0_UL21}, 144 for {@link TagType.MF0_ICU2}.
 *
 * Do not mutate the returned `Buffer`; copy it first.
 */
export const MfuCcByTagType = /* @__PURE__ */ new Map<TagType, Buffer>([
  [TagType.MF0_ICU1, Buffer.from('E1100600', 'hex')],
  [TagType.MF0_ICU2, Buffer.from('E1101200', 'hex')],
  [TagType.MF0_UL11, Buffer.from('E1100600', 'hex')],
  [TagType.MF0_UL21, Buffer.from('E1101000', 'hex')],
  [TagType.NTAG_210, Buffer.from('E1100600', 'hex')],
  [TagType.NTAG_212, Buffer.from('E1101000', 'hex')],
  [TagType.NTAG_213, Buffer.from('E1101200', 'hex')],
  [TagType.NTAG_215, Buffer.from('E1103E00', 'hex')],
  [TagType.NTAG_216, Buffer.from('E1106D00', 'hex')],
])

/**
 * The `PWD_AUTH` key in the PWD page of a MIFARE Ultralight EV1 / NTAG that has never been personalised.
 *
 * Do not mutate this `Buffer`; copy it first.
 *
 * @see [MF0ULX1](https://www.nxp.com/docs/en/data-sheet/MF0ULX1.pdf) Table 8 and [NTAG213/215/216](https://www.nxp.com/docs/en/data-sheet/NTAG213_215_216.pdf) Table 11.
 */
export const MfuDefaultKey = /* @__PURE__ */ Buffer.from('FFFFFFFF', 'hex')

/**
 * The key acknowledge in the PACK page of a MIFARE Ultralight EV1 / NTAG that has never been personalised.
 *
 * Do not mutate this `Buffer`; copy it first.
 *
 * @see [MF0ULX1](https://www.nxp.com/docs/en/data-sheet/MF0ULX1.pdf) Table 8 and [NTAG213/215/216](https://www.nxp.com/docs/en/data-sheet/NTAG213_215_216.pdf) Table 11.
 */
export const MfuDefaultPack = /* @__PURE__ */ Buffer.from('0000', 'hex')

/** @deprecated Renamed, Use {@link MfuDefaultPack | `MfuDefaultPack`} instead. */
export const MfuDefaultKeyAck = MfuDefaultPack

/**
 * The 3DES key in the key pages of a MIFARE Ultralight C that has never been personalised, in the byte order those pages store.
 *
 * The cipher authenticates with the other byte order, {@link ChameleonUltra.mfuTdesKeySwapEndianness} of this. Tools differ over which of the two they call "the key", so check before pasting one in: proxmark3's `hf mfu` takes this page order and swaps it internally, and its own default key list holds this same value.
 *
 * Do not mutate this `Buffer`; copy it first.
 *
 * @see [MF0ICU2](https://www.nxp.com/docs/en/data-sheet/MF0ICU2.pdf) §7.5.10 "Initial memory configuration", Table 13.
 */
export const MfuDefaultTdesKey = /* @__PURE__ */ Buffer.from('BREAKMEIFYOUCAN!', 'ascii')

/**
 * The UID the device's own factory reset writes into a MIFARE Ultralight / NTAG slot, and the one {@link ChameleonUltra.mfuGenBlankDump} generates from unless told otherwise.
 *
 * Do not mutate this `Buffer`; copy it first.
 *
 * @see [`nfc_tag_mf0_ntag_data_factory()` | RfidResearchGroup/ChameleonUltra](https://github.com/RfidResearchGroup/ChameleonUltra/blob/3d1ffe9b4744c22b594d4c11997851eaabeea3d7/firmware/application/src/rfid/nfctag/hf/nfc_mf0_ntag.c#L1200)
 */
export const MfuDefaultUid = /* @__PURE__ */ Buffer.from('046895FA5C6480', 'hex')

/**
 * What pages 3 to 5 of a MIFARE Ultralight / NTAG product hold when it leaves the factory, keyed by the {@link TagType} the device emulates: its Capability Container followed by an empty NDEF message TLV.
 *
 * Only the NTAG family ships NDEF-initialised, so only those five have an entry. The four MIFARE Ultralight types leave the factory with page 3 a blank OTP area and their user memory undefined, which is what an absent entry means here — not that we failed to look it up.
 *
 * A reader needs both halves to call a tag NDEF-formatted: a Capability Container alone, with no TLV behind it, reads as an unformatted tag. That is why this covers three pages rather than just the container in {@link MfuCcByTagType}.
 *
 * Do not mutate the returned `Buffer`; copy it first.
 *
 * @see [NTAG210/212](https://www.nxp.com/docs/en/data-sheet/NTAG210_212.pdf) §8.5.6 "Memory content at delivery" and [NTAG213/215/216](https://www.nxp.com/docs/en/data-sheet/NTAG213_215_216.pdf) §8.5.6 "Memory content at delivery".
 */
export const MfuDeliveryPagesByTagType = /* @__PURE__ */ new Map<TagType, Buffer>([
  [TagType.NTAG_210, Buffer.from('E11006000300FE0000000000', 'hex')],
  [TagType.NTAG_212, Buffer.from('E11010000103900A340300FE', 'hex')],
  [TagType.NTAG_213, Buffer.from('E11012000103A00C340300FE', 'hex')],
  [TagType.NTAG_215, Buffer.from('E1103E000300FE0000000000', 'hex')],
  [TagType.NTAG_216, Buffer.from('E1106D000300FE0000000000', 'hex')],
])

/**
 * The page the four configuration pages of a MIFARE Ultralight / NTAG product start at, keyed by the {@link TagType} the device emulates. They run `MIRROR`/`MOD` and `AUTH0`, then `ACCESS`, then the PWD page, then the PACK page.
 *
 * `0` means the tag type has no such block — page 0 is never a valid first configuration page, and this is the firmware's own convention. It does not mean the tag type is unconfigurable: {@link TagType.MF0_ICU2 | `MF0_ICU2`} keeps `AUTH0` and `AUTH1` in pages `0x2A` and `0x2B`, laid out differently and deliberately outside this table. `undefined` means the tag type is not a MIFARE Ultralight / NTAG one we can emulate.
 *
 * @see [`get_first_cfg_page_by_tag_type()` | RfidResearchGroup/ChameleonUltra](https://github.com/RfidResearchGroup/ChameleonUltra/blob/3d1ffe9b4744c22b594d4c11997851eaabeea3d7/firmware/application/src/rfid/nfctag/hf/nfc_mf0_ntag.c#L228)
 */
export const MfuFirstCfgPageByTagType = /* @__PURE__ */ new Map<TagType, number>([
  [TagType.MF0_ICU1, 0],
  [TagType.MF0_ICU2, 0],
  [TagType.MF0_UL11, 0x10],
  [TagType.MF0_UL21, 0x25],
  [TagType.NTAG_210, 0x10],
  [TagType.NTAG_212, 0x25],
  [TagType.NTAG_213, 0x29],
  [TagType.NTAG_215, 0x83],
  [TagType.NTAG_216, 0xE3],
])

/**
 * How many pages one bit of the dynamic lock bytes locks, keyed by the {@link TagType} the device emulates.
 *
 * The dynamic lock bytes are the page below the first configuration page in {@link MfuFirstCfgPageByTagType}, and they lock the pages from `0x10` up to the page below themselves — everything the static lock bytes in page 2 cannot reach. Their first two bytes are the lock bits, least significant bit first, so bit `n` locks the pages starting at `0x10 + n × ` this value; their third byte is the block-locking bits, which freeze the lock bits rather than lock any page.
 *
 * No entry means the tag type has no dynamic lock bytes: the three products whose user memory ends at page `0x0F` have no pages left for them to cover, and {@link TagType.MF0_ICU2 | `MF0_ICU2`} instead has additional lock bytes of its own in page `0x28`, laid out per page group rather than at one granularity. {@link ChameleonUltra.mfuDumpToReadOnlyMap} is what reads all three shapes.
 *
 * @see [MF0ULX1](https://www.nxp.com/docs/en/data-sheet/MF0ULX1.pdf) §8.5.2, [NTAG210/212](https://www.nxp.com/docs/en/data-sheet/NTAG210_212.pdf) §8.5.2 and [NTAG213/215/216](https://www.nxp.com/docs/en/data-sheet/NTAG213_215_216.pdf) §8.5.2 "Dynamic Lock Bytes".
 */
export const MfuDynLockPagesPerBitByTagType = /* @__PURE__ */ new Map<TagType, number>([
  [TagType.MF0_UL21, 2],
  [TagType.NTAG_212, 2],
  [TagType.NTAG_213, 2],
  [TagType.NTAG_215, 16],
  [TagType.NTAG_216, 16],
])

/**
 * Every {@link MfuDumpFormat} a filename extension could name, keyed by the **lowercased extension** with no leading dot.
 *
 * This is a hint and never an answer. {@link ChameleonUltra.mfuDumpFromFile} consults it only when the bytes themselves match more than one format, and only to pick among the formats those bytes already allow — an extension never overrides what a file plainly is. `.bin` names two formats and so breaks no tie on its own, which is the point: it is what both [proxmark3](https://github.com/RfidResearchGroup/proxmark3)'s prefixed dump and bare page data are written as, and that is exactly the pair a reader cannot afford to confuse. A tie it does not break is not an error — the file is imported as the first format detection tried, with the rest named in `possibleFormats`.
 *
 * An extension absent here says nothing, which is not the same as saying the file is wrong: the official CLI writes bare page data to whatever filename it was given.
 */
export const MfuDumpFormatsByFileExt = /* @__PURE__ */ new Map<string, MfuDumpFormat[]>([
  ['bin', [MfuDumpFormat.PM3_BIN, MfuDumpFormat.RAW]],
  ['eml', [MfuDumpFormat.EML]],
  ['json', [MfuDumpFormat.PM3_JSON]],
  ['nfc', [MfuDumpFormat.FLIPPER]],
  ['txt', [MfuDumpFormat.EML]],
])

/**
 * The name a [Flipper Zero](https://github.com/flipperdevices/flipperzero-firmware) `.nfc` file gives a MIFARE Ultralight / NTAG product, keyed by the {@link TagType} the device emulates. It is the only dump format that records which product a dump came from, which is what lets {@link ChameleonUltra.mfuDumpFromFlipper} resolve a tag type outright.
 *
 * Seven of the nine emulable tag types have a name there. {@link TagType.NTAG_210 | `NTAG_210`} and {@link TagType.NTAG_212 | `NTAG_212`} have none, so {@link ChameleonUltra.mfuDumpToFlipper} refuses them rather than inventing a string a Flipper Zero would refuse to load.
 *
 * The mapping runs the other way in {@link MfuTagTypeByFlipperName}, which is derived from this one.
 *
 * @see `mf_ultralight_features` in [flipperdevices/flipperzero-firmware](https://github.com/flipperdevices/flipperzero-firmware), whose `device_name` per product is what these are transcribed from. Note the spelling: their four MIFARE Ultralight names say "Mifare".
 */
export const MfuFlipperNameByTagType = /* @__PURE__ */ new Map<TagType, string>([
  [TagType.MF0_ICU1, 'Mifare Ultralight'],
  [TagType.MF0_ICU2, 'Mifare Ultralight C'],
  [TagType.MF0_UL11, 'Mifare Ultralight 11'],
  [TagType.MF0_UL21, 'Mifare Ultralight 21'],
  [TagType.NTAG_213, 'NTAG213'],
  [TagType.NTAG_215, 'NTAG215'],
  [TagType.NTAG_216, 'NTAG216'],
])

/**
 * The {@link TagType} this device emulates for a product a [Flipper Zero](https://github.com/flipperdevices/flipperzero-firmware) `.nfc` file names, **keyed by the lowercased name** — lowercase what you look up. Third-party firmware forks spell these names their own way, so {@link ChameleonUltra.mfuDumpFromFlipper} matches them case-insensitively and so does this table.
 *
 * Derived from {@link MfuFlipperNameByTagType}, so the two directions can never disagree.
 *
 * A name absent here is either a product this device cannot emulate — NTAG203 and the four NTAG I2C variants are the ones a Flipper Zero can write — or not a Flipper Zero product at all. Both are refused on import: a page count cannot tell the two apart, and NTAG216 and NTAG I2C 1K have the same one.
 */
export const MfuTagTypeByFlipperName = /* @__PURE__ */ new Map<string, TagType>(
  Array.from(MfuFlipperNameByTagType, ([tagType, name]): [string, TagType] => [_.toLower(name), tagType]),
)

/**
 * Which of the counters, the `GET_VERSION` response and the `READ_SIG` signature a MIFARE Ultralight / NTAG product has **at all**, keyed by the {@link TagType} the device emulates.
 *
 * This is what keeps `undefined` meaning only "we did not read it" everywhere else: without this table an exporter cannot tell a signature it failed to read from a tag type that has no signature, so it cannot know whether writing 32 zero bytes is faithful or fabricated.
 *
 * @see [`get_counter_data_by_index()`, `get_version_page_by_tag_type()` and `get_signature_page_by_tag_type()` | RfidResearchGroup/ChameleonUltra](https://github.com/RfidResearchGroup/ChameleonUltra/blob/3d1ffe9b4744c22b594d4c11997851eaabeea3d7/firmware/application/src/rfid/nfctag/hf/nfc_mf0_ntag.c#L450)
 */
export const MfuTagFeatureByTagType = /* @__PURE__ */ new Map<TagType, MfuTagFeature>([
  [TagType.MF0_ICU1, { counterAddrs: [], hasSignature: false, hasVersion: false }],
  [TagType.MF0_ICU2, { counterAddrs: [], hasSignature: false, hasVersion: false }],
  [TagType.MF0_UL11, { counterAddrs: [0, 1, 2], hasSignature: true, hasVersion: true }],
  [TagType.MF0_UL21, { counterAddrs: [0, 1, 2], hasSignature: true, hasVersion: true }],
  [TagType.NTAG_210, { counterAddrs: [], hasSignature: true, hasVersion: true }],
  [TagType.NTAG_212, { counterAddrs: [], hasSignature: true, hasVersion: true }],
  [TagType.NTAG_213, { counterAddrs: [2], hasSignature: true, hasVersion: true }],
  [TagType.NTAG_215, { counterAddrs: [2], hasSignature: true, hasVersion: true }],
  [TagType.NTAG_216, { counterAddrs: [2], hasSignature: true, hasVersion: true }],
])

/**
 * The 8-byte `GET_VERSION` response of a MIFARE Ultralight / NTAG product, keyed by the {@link TagType} the device emulates. Byte 6 is the storage size, which is what tells the types of one family apart.
 *
 * A tag type with no entry has no `GET_VERSION` at all — {@link MfuTagFeatureByTagType} says which — so an absent entry is never a value we merely failed to look up.
 *
 * Byte 3 is the product subtype, which encodes the on-chip resonance capacitor rather than anything a reader cares about. Each value here is the one belonging to the exact part {@link NxpMfuTypeName} names for that tag type — so `01` (17 pF) for the two MIFARE Ultralight EV1 types, which are named as `MF0UL1101` and `MF0UL2101` rather than as the 50 pF `MF0ULH…` parts. Note the device's own emulator answers `02` for them instead.
 *
 * Do not mutate the returned `Buffer`; copy it first.
 *
 * @see [MF0ULX1](https://www.nxp.com/docs/en/data-sheet/MF0ULX1.pdf) Table 3 and Table 15, [NTAG210/212](https://www.nxp.com/docs/en/data-sheet/NTAG210_212.pdf) Table 19 and [NTAG213/215/216](https://www.nxp.com/docs/en/data-sheet/NTAG213_215_216.pdf) Table 28.
 */
export const MfuVerByTagType = /* @__PURE__ */ new Map<TagType, Buffer>([
  [TagType.MF0_UL11, Buffer.from('0004030101000B03', 'hex')],
  [TagType.MF0_UL21, Buffer.from('0004030101000E03', 'hex')],
  [TagType.NTAG_210, Buffer.from('0004040101000B03', 'hex')],
  [TagType.NTAG_212, Buffer.from('0004040101000E03', 'hex')],
  [TagType.NTAG_213, Buffer.from('0004040201000F03', 'hex')],
  [TagType.NTAG_215, Buffer.from('0004040201001103', 'hex')],
  [TagType.NTAG_216, Buffer.from('0004040201001303', 'hex')],
])

export const NxpMfuTypeName = /* @__PURE__ */ new Map<NxpMfuType | TagType, string>([
  [NxpMfuType.FUDAN_UL, 'FUDAN Ultralight Compatible (or other compatible)'],
  [NxpMfuType.MY_D_MOVE_LEAN, 'INFINEON my-d™ move lean (SLE 66R01L)'],
  [NxpMfuType.MY_D_MOVE, 'INFINEON my-d™ move (SLE 66R01P) / INFINEON my-d™ move NFC (SLE 66R01P)'],
  [NxpMfuType.MY_D_NFC, 'INFINEON my-d™ NFC (SLE 66RxxP)'],
  [NxpMfuType.MY_D, 'INFINEON my-d™ (SLE 66RxxS)'],
  [NxpMfuType.NTAG_203, 'NTAG 203 144bytes (NT2H0301F0DT)'],
  [NxpMfuType.NTAG_210, 'NTAG 210 48bytes (NT2L1011G0DU)'],
  [NxpMfuType.NTAG_210u, 'NTAG 210u (micro) 48bytes (NT2L1001G0DU)'],
  [NxpMfuType.NTAG_212, 'NTAG 212 128bytes (NT2L1211G0DU)'],
  [NxpMfuType.NTAG_213_C, 'NTAG 213C 144bytes (NT2H1311C1DTL)'],
  [NxpMfuType.NTAG_213_F, 'NTAG 213F 144bytes (NT2H1311F0DTL)'],
  [NxpMfuType.NTAG_213_TT, 'NTAG 213TT 144bytes (NT2H1311TTDU)'],
  [NxpMfuType.NTAG_213, 'NTAG 213 144bytes (NT2H1311G0DU)'],
  [NxpMfuType.NTAG_215, 'NTAG 215 504bytes (NT2H1511G0DU)'],
  [NxpMfuType.NTAG_216_F, 'NTAG 216F 888bytes (NT2H1611F0DTL)'],
  [NxpMfuType.NTAG_216, 'NTAG 216 888bytes (NT2H1611G0DU)'],
  [NxpMfuType.NTAG_I2C_1K_PLUS, 'NTAG I2C plus 888bytes (NT3H2111FHK)'],
  [NxpMfuType.NTAG_I2C_1K, 'NTAG I2C 888bytes (NT3H1101FHK)'],
  [NxpMfuType.NTAG_I2C_2K_PLUS, 'NTAG I2C plus 1912bytes (NT3H2211FHK)'],
  [NxpMfuType.NTAG_I2C_2K, 'NTAG I2C 1904bytes (NT3H1201FHK)'],
  [NxpMfuType.NTAG, 'NTAG UNKNOWN'],
  [NxpMfuType.UL_AES, 'MIFARE Ultralight AES'],
  [NxpMfuType.UL_C, 'MIFARE Ultralight C (MF0ULC)'],
  [NxpMfuType.UL_EV1_128, 'MIFARE Ultralight EV1 128bytes (MF0UL2101)'],
  [NxpMfuType.UL_EV1_48, 'MIFARE Ultralight EV1 48bytes (MF0UL1101)'],
  [NxpMfuType.UL_EV1, 'MIFARE Ultralight EV1 UNKNOWN'],
  [NxpMfuType.UL_NANO_40, 'MIFARE Ultralight Nano 40bytes (MF0UNH00)'],
  [NxpMfuType.UL, 'MIFARE Ultralight (MF0ICU1)'],
  [TagType.MF0_ICU1, 'MIFARE Ultralight (MF0ICU1)'],
  [TagType.MF0_ICU2, 'MIFARE Ultralight C (MF0ULC)'],
  [TagType.MF0_UL11, 'MIFARE Ultralight EV1 48bytes (MF0UL1101)'],
  [TagType.MF0_UL21, 'MIFARE Ultralight EV1 128bytes (MF0UL2101)'],
  [TagType.NTAG_210, 'NTAG 210 48bytes (NT2L1011G0DU)'],
  [TagType.NTAG_212, 'NTAG 212 128bytes (NT2L1211G0DU)'],
  [TagType.NTAG_213, 'NTAG 213 144bytes (NT2H1311G0DU)'],
  [TagType.NTAG_215, 'NTAG 215 504bytes (NT2H1511G0DU)'],
  [TagType.NTAG_216, 'NTAG 216 888bytes (NT2H1611G0DU)'],
])

/**
 * @see [MIFARE type identification procedure](https://www.nxp.com/docs/en/application-note/AN10833.pdf)
 */
export const NxpTypeBySak = /* @__PURE__ */ new Map([
  [0x00, 'MIFARE Ultralight Classic/C/EV1/Nano | NTAG 2xx'],
  [0x08, 'MIFARE Classic 1K | Plus SE 1K | Plug S 2K | Plus X 2K'],
  [0x09, 'MIFARE Mini 0.3k'],
  [0x10, 'MIFARE Plus 2K'],
  [0x11, 'MIFARE Plus 4K'],
  [0x18, 'MIFARE Classic 4K | Plus S 4K | Plus X 4K'],
  [0x19, 'MIFARE Classic 2K'],
  [0x20, 'MIFARE Plus EV1/EV2 | DESFire EV1/EV2/EV3 | DESFire Light | NTAG 4xx | MIFARE Plus S 2/4K | MIFARE Plus X 2/4K | MIFARE Plus SE 1K'],
  [0x28, 'SmartMX with MIFARE Classic 1K'],
  [0x38, 'SmartMX with MIFARE Classic 4K'],
])

export const UltraErrMsg = /* @__PURE__ */ new Map([
  [UltraResCode.HF_TAG_OK, 'HF tag operation succeeded'],
  [UltraResCode.HF_TAG_NOT_FOUND, 'HF tag not found, place the tag on the front of ChameleonUltra (the side with LEDs)'],
  [UltraResCode.HF_ERR_STAT, 'HF tag status error'],
  [UltraResCode.HF_ERR_CRC, 'HF tag data crc error'],
  [UltraResCode.HF_COLLISION, 'HF tag collision'],
  [UltraResCode.HF_ERR_BCC, 'HF tag uid bcc error'],
  [UltraResCode.MF_ERR_AUTH, 'HF tag auth failed'],
  [UltraResCode.HF_ERR_PARITY, 'HF tag data parity error'],
  [UltraResCode.HF_ERR_ATS, 'HF tag was supposed to send ATS but didn\'t'],

  [UltraResCode.LF_TAG_OK, 'LF tag operation succeeded'],
  [UltraResCode.LF_TAG_NO_FOUND, 'LF tag not found, place the tag on the back of ChameleonUltra (the side with buttons and the chameleon logo)'],
  [UltraResCode.LF_TAG_LOGIN_REQUIRED, 'LF tag login required'],

  [UltraResCode.PAR_ERR, 'invalid param'],
  [UltraResCode.DEVICE_MODE_ERROR, 'wrong device mode'],
  [UltraResCode.INVALID_CMD, 'invalid cmd'],
  [UltraResCode.DEVICE_SUCCESS, 'Device operation succeeded'],
  [UltraResCode.NOT_IMPLEMENTED, 'Not implemented'],
  [UltraResCode.FLASH_WRITE_FAIL, 'Flash write failed'],
  [UltraResCode.FLASH_READ_FAIL, 'Flash read failed'],
  [UltraResCode.INVALID_SLOT_TYPE, 'Invalid slot tagType'],
  [UltraResCode.MEM_ERR, 'Memory error'],
  [UltraResCode.CREATE_RESPONSE_ERR, 'Failed to create response'],
  [UltraResCode.CMD_ERR, 'Cmd execution failed'],
])

export const DfuErrMsg = /* @__PURE__ */ new Map<number, string>([
  // DFU operation result code.
  [DfuResCode.INVALID, 'Invalid opcode'],
  [DfuResCode.SUCCESS, 'Operation successful'],
  [DfuResCode.OP_CODE_NOT_SUPPORTED, 'Opcode not supported'],
  [DfuResCode.INVALID_PARAMETER, 'Missing or invalid parameter value'],
  [DfuResCode.INSUFFICIENT_RESOURCES, 'Not enough memory for the data object'],
  [DfuResCode.INVALID_OBJECT, 'Data object does not match the firmware and hardware requirements, the signature is wrong, or parsing the command failed'],
  [DfuResCode.UNSUPPORTED_TYPE, 'Not a valid object type for a Create request'],
  [DfuResCode.OPERATION_NOT_PERMITTED, 'The state of the DFU process does not allow this operation'],
  [DfuResCode.OPERATION_FAILED, 'Operation failed'],
  [DfuResCode.EXT_ERROR, 'Extended error'],

  // DFU extended error code.
  [DfuResCode.NO_ERROR, 'No extended error code has been set. This error indicates an implementation problem'],
  [DfuResCode.INVALID_ERROR_CODE, 'Invalid error code. This error code should never be used outside of development'],
  [DfuResCode.WRONG_COMMAND_FORMAT, 'The format of the command was incorrect. This error code is not used in the current implementation, because NRF_DFU_RES_CODE_OP_CODE_NOT_SUPPORTED and NRF_DFU_RES_CODE_INVALID_PARAMETER cover all possible format errors'],
  [DfuResCode.UNKNOWN_COMMAND, 'The command was successfully parsed, but it is not supported or unknown'],
  [DfuResCode.INIT_COMMAND_INVALID, 'The init command is invalid. The init packet either has an invalid update type or it is missing required fields for the update type (for example, the init packet for a SoftDevice update is missing the SoftDevice size field)'],
  [DfuResCode.FW_VERSION_FAILURE, 'The firmware version is too low. For an application or SoftDevice, the version must be greater than or equal to the current version. For a bootloader, it must be greater than the current version. to the current version. This requirement prevents downgrade attacks'],
  [DfuResCode.HW_VERSION_FAILURE, 'The hardware version of the device does not match the required hardware version for the update'],
  [DfuResCode.SD_VERSION_FAILURE, 'The array of supported SoftDevices for the update does not contain the FWID of the current SoftDevice or the first FWID is "0" on a bootloader which requires the SoftDevice to be present'],
  [DfuResCode.SIGNATURE_MISSING, 'The init packet does not contain a signature. This error code is not used in the current implementation, because init packets without a signature are regarded as invalid'],
  [DfuResCode.WRONG_HASH_TYPE, 'The hash type that is specified by the init packet is not supported by the DFU bootloader'],
  [DfuResCode.HASH_FAILED, 'The hash of the firmware image cannot be calculated'],
  [DfuResCode.WRONG_SIGNATURE_TYPE, 'The type of the signature is unknown or not supported by the DFU bootloader'],
  [DfuResCode.VERIFICATION_FAILED, 'The hash of the received firmware image does not match the hash in the init packet'],
  [DfuResCode.INSUFFICIENT_SPACE, 'The available space on the device is insufficient to hold the firmware'],
])
