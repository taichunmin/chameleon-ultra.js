import { type Buffer } from '@taichunmin/buffer'
import { type SetOptional } from 'type-fest'
import { type SerialPort as SerialPortPolyfill } from 'web-serial-polyfill'
import { type ChameleonUltra } from './ChameleonUltra'
import type CustomEventTarget from './CustomEventTarget'
import { type Hf14aAntiColl } from './mixin/Hf14a'
import { type Mf1EmuSettings } from './mixin/Mf1'
import { type HidProxFormat, type Mf1KeyType, type Mf1PrngType, type TagType } from './enums'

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
export type Hf14aAntiCollData = Pick<Hf14aAntiColl, 'uid' | 'atqa' | 'sak' | 'ats'>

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
