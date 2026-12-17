import { type Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import type { TransformStream, UnderlyingSink, WritableStream } from 'stream/web'
import type * as WebBluetooth from 'webbluetooth'
import { type ChameleonUltra } from '../ChameleonUltra'
import { sleep } from '../helper'
import { setObject } from '../iifeExportHelper'
import { type AdapterInstallResp, type UltraPlugin, type UltraSerialPort, type PluginInstallContext } from '../types'

const DFU_CTRL_CHAR_UUID = toCanonicalUUID('8ec90001-f315-4f60-9fb8-838830daea50')
const DFU_PACKT_CHAR_UUID = toCanonicalUUID('8ec90002-f315-4f60-9fb8-838830daea50')
const DFU_SERV_UUID = toCanonicalUUID(0xFE59)
const ULTRA_RX_CHAR_UUID = toCanonicalUUID('6e400002-b5a3-f393-e0a9-e50e24dcca9e')
const ULTRA_SERV_UUID = toCanonicalUUID('6e400001-b5a3-f393-e0a9-e50e24dcca9e')
const ULTRA_TX_CHAR_UUID = toCanonicalUUID('6e400003-b5a3-f393-e0a9-e50e24dcca9e')

// The bootloader's ATT MTU is 247, so a DFU packet carries up to 244 bytes. Web Bluetooth doesn't report the
// negotiated MTU. The adapter starts at 244 bytes and drops to 20, which fits any MTU, if the browser refuses a write
// or if dfuUpdateObject() sends the same object a third time.
const DFU_MAX_PACKET_SIZE = 244
const DFU_MIN_PACKET_SIZE = 20
const DFU_MAX_RESENDS = 2

const BLE_SCAN_FILTERS: BluetoothLEScanFilter[] = [
  { name: 'ChameleonUltra' }, // Chameleon Ultra
  { name: 'ChameleonLite' }, // Chameleon Lite
  { namePrefix: 'CU-' }, // Chameleon Ultra DFU
  { namePrefix: 'CL-' }, // Chameleon Lite DFU
  { services: [DFU_SERV_UUID] }, // DFU
  { services: [ULTRA_SERV_UUID] }, // bluefy not support name filter
]

export default class WebbleAdapter implements UltraPlugin {
  #isOpen: boolean = false
  #dfuPacketSize: number = DFU_MAX_PACKET_SIZE
  #dfuLastObject: Buffer | null = null
  #dfuResendCnt: number = 0
  bluetooth?: typeof WebBluetooth.webbluetooth
  Buffer?: typeof Buffer
  ctrlChar: BluetoothRemoteGATTCharacteristic | null = null
  device: BluetoothDevice | null = null
  emitErr: (err: Error) => void
  name = 'adapter'
  packtChar: BluetoothRemoteGATTCharacteristic | null = null
  port: UltraSerialPort | null = null
  rxChar: BluetoothRemoteGATTCharacteristic | null = null
  TransformStream: typeof TransformStream
  ultra?: ChameleonUltra
  WritableStream: typeof WritableStream

  constructor () {
    this.WritableStream = (globalThis as any).WritableStream
    this.TransformStream = (globalThis as any).TransformStream
    this.emitErr = (err: Error): void => { this.ultra?.emitter.emit('error', _.set(new Error(err.message), 'cause', err)) }
  }

  /**
   * Get the Web Bluetooth API: `navigator.bluetooth` if available, otherwise lazy-load the `webbluetooth` package (Node.js).
   * @param ultra - Emits `debug` events about which API was loaded and any load error.
   * @returns The Web Bluetooth API, or `undefined` if not available.
   */
  static async getBluetooth (ultra?: ChameleonUltra): Promise<typeof WebBluetooth.webbluetooth | undefined> {
    const debug = (formatter: any, ...args: [] | any[]): void => { ultra?.emitter.emit('debug', 'webble', formatter, ...args) }
    const navBluetooth = (globalThis as any).navigator?.bluetooth
    if (!_.isNil(navBluetooth)) {
      debug('bluetooth = navigator.bluetooth')
      return navBluetooth
    }
    try {
      const { bluetooth } = await import('webbluetooth')
      debug(`bluetooth = webbluetooth${_.isNil(bluetooth) ? ' (unavailable)' : ''}`)
      return bluetooth
    } catch (err) {
      debug(`failed to load webbluetooth: ${err.message}`)
      return undefined
    }
  }

  #debug (formatter: any, ...args: [] | any[]): void {
    this.ultra?.emitter.emit('debug', 'webble', formatter, ...args)
  }

  async install (context: PluginInstallContext, pluginOption: any): Promise<AdapterInstallResp> {
    const { ultra, Buffer } = context
    ;[this.ultra, this.Buffer] = [ultra, Buffer]

    if (!_.isNil(ultra.$adapter)) await ultra.disconnect(new Error('adapter replaced'))
    this.bluetooth ??= await WebbleAdapter.getBluetooth(ultra)
    const _isSupported = await this.bluetooth?.getAvailability() ?? false
    const adapter: AdapterInstallResp = {
      isSupported: (): boolean => _isSupported,
    }

    // connect gatt
    const gattIsConnected = (): boolean => { return this.device?.gatt?.connected ?? false }

    ultra.addHook('connect', async (ctx: any, next: () => Promise<unknown>) => {
      if (ultra.$adapter !== adapter) return await next() // 代表已經被其他 adapter 接管

      try {
        if (!adapter.isSupported()) throw new Error('WebBLE not supported')
        this.device = await this.bluetooth?.requestDevice({
          filters: BLE_SCAN_FILTERS,
          optionalServices: [DFU_SERV_UUID, ULTRA_SERV_UUID],
        }).catch(err => { throw _.set(new Error(err.message), 'cause', err) }) ?? null
        if (_.isNil(this.device)) throw new Error('no device')
        this.device.addEventListener('gattserverdisconnected', () => {
          if (_.isNil(ultra.port)) return // already disconnected by us
          void ultra.disconnect(new Error('WebBLE gattserverdisconnected'), { unexpected: true }).catch(() => {})
        })
        this.#debug(`device selected, name = ${this.device.name ?? 'null'}, id = ${this.device.id}`)

        for (let i = 0; i < 100; i++) {
          if (gattIsConnected()) break
          await this.device.gatt?.connect().catch(this.emitErr)
          await sleep(100)
        }
        if (!gattIsConnected()) throw new Error('Failed to connect gatt')

        const servs = new Map(_.map((await this.device?.gatt?.getPrimaryServices()) ?? [], serv => [toCanonicalUUID(serv.uuid), serv]))
        this.#debug(`gattServUuids = ${JSON.stringify([...servs.keys()])}`)

        const txStream = new this.TransformStream()
        const txStreamOnNotify = async (event: any): Promise<void> => {
          const dv = event?.target?.value
          if (!ArrayBuffer.isView(dv)) return
          const writer = txStream.writable.getWriter()
          if (_.isNil(writer)) throw new Error('Failed to get txStream writer')
          await writer.write(this.Buffer?.fromView(dv))
          writer.releaseLock()
        }
        if (servs.has(ULTRA_SERV_UUID)) {
          this.port = {
            isOpen: () => this.#isOpen,
            readable: txStream.readable,
            writable: new this.WritableStream(new UltraRxSink(this)),
          }
          const serv = servs.get(ULTRA_SERV_UUID)
          if (_.isNil(serv)) throw new Error(`Failed to find gatt serv, uuid = ${ULTRA_SERV_UUID}`)
          const chars = new Map(_.map((await serv.getCharacteristics()) ?? [], char => [toCanonicalUUID(char.uuid), char]))
          this.#debug(`gattCharUuids = ${JSON.stringify([...chars.keys()])}`)

          this.rxChar = chars.get(ULTRA_RX_CHAR_UUID) ?? null
          if (_.isNil(this.rxChar)) throw new Error(`Failed to find rxChar, uuid = ${ULTRA_TX_CHAR_UUID}`)
          const txChar = chars.get(ULTRA_TX_CHAR_UUID)
          if (_.isNil(txChar)) throw new Error(`Failed to find txChar, uuid = ${ULTRA_RX_CHAR_UUID}`)
          txChar.addEventListener('characteristicvaluechanged', txStreamOnNotify)
          await txChar.startNotifications()
          this.#isOpen = true
        } else if (servs.has(DFU_SERV_UUID)) {
          this.port = {
            isOpen: () => this.#isOpen,
            isDfu: () => true,
            readable: txStream.readable,
            writable: new this.WritableStream(new DfuRxSink(this)),
            dfuWriteObject: async (buf: Buffer, mtu?: number): Promise<void> => {
              if (_.isNil(this.packtChar) || _.isNil(this.Buffer)) throw new Error('this.#adapter.packtChar can not be null')
              // dfuUpdateObject() sends an object again when its CRC check fails. If a browser cuts packets to a
              // smaller MTU instead of refusing them, every check fails until the packets are 20 bytes.
              const last = this.#dfuLastObject
              this.#dfuResendCnt = (buf.buffer === last?.buffer && buf.byteOffset === last.byteOffset) ? this.#dfuResendCnt + 1 : 0
              this.#dfuLastObject = buf
              if (this.#dfuResendCnt >= DFU_MAX_RESENDS && this.#dfuPacketSize !== DFU_MIN_PACKET_SIZE) {
                this.#debug(`dfu object sent ${this.#dfuResendCnt + 1} times, using ${DFU_MIN_PACKET_SIZE}-byte packets`)
                this.#dfuPacketSize = DFU_MIN_PACKET_SIZE
              }
              let chunk: Buffer | undefined
              for (const buf1 of buf.chunk(this.#dfuPacketSize)) {
                if (chunk?.length !== buf1.length) chunk = new this.Buffer(buf1.length)
                chunk.set(buf1)
                try {
                  await this.packtChar.writeValueWithoutResponse(chunk.buffer)
                } catch (err) {
                  if (this.#dfuPacketSize === DFU_MIN_PACKET_SIZE) throw err
                  // The browser negotiated a smaller MTU. The object's CRC check fails, and dfuUpdateObject() sends it again.
                  this.#debug(`dfu packet of ${this.#dfuPacketSize} bytes refused (${err.message}), using ${DFU_MIN_PACKET_SIZE}`)
                  this.#dfuPacketSize = DFU_MIN_PACKET_SIZE
                  return
                }
                if (this.#dfuPacketSize === DFU_MIN_PACKET_SIZE) await sleep(5) // wait for data to be processed
              }
            },
          }
          const serv = servs.get(DFU_SERV_UUID)
          if (_.isNil(serv)) throw new Error(`Failed to find gatt serv, uuid = ${DFU_SERV_UUID}`)
          const chars = new Map(_.map((await serv.getCharacteristics()) ?? [], char => [toCanonicalUUID(char.uuid), char]))
          this.#debug(`gattCharUuids = ${JSON.stringify([...chars.keys()])}`)

          this.packtChar = chars.get(DFU_PACKT_CHAR_UUID) ?? null
          if (_.isNil(this.packtChar)) throw new Error(`Failed to find packtChar, uuid = ${DFU_PACKT_CHAR_UUID}`)
          const ctrlChar = this.ctrlChar = chars.get(DFU_CTRL_CHAR_UUID) ?? null
          if (_.isNil(ctrlChar)) throw new Error(`Failed to find ctrlChar, uuid = ${DFU_CTRL_CHAR_UUID}`)
          ctrlChar.addEventListener('characteristicvaluechanged', txStreamOnNotify)
          await ctrlChar.startNotifications()
          ;[this.#dfuPacketSize, this.#dfuLastObject, this.#dfuResendCnt] = [DFU_MAX_PACKET_SIZE, null, 0]
          this.#isOpen = true
        }

        if (!this.#isOpen) throw new Error('Failed to find supported service')
        ultra.port = this.port
        return await next()
      } catch (err) {
        this.emitErr(err)
        throw err
      }
    })

    ultra.addHook('disconnect', async (ctx: any, next: () => Promise<unknown>) => {
      if (ultra.$adapter !== adapter || _.isNil(this.device)) return await next() // 代表已經被其他 adapter 接管

      const teardownErr = (err: Error): void => { this.#debug(`ignored while disconnecting: ${err.message}`) }
      await next().catch(teardownErr)
      this.#isOpen = false
      try {
        if (gattIsConnected()) this.device.gatt?.disconnect()
      } catch (err) { teardownErr(err) }
      for (const k of ['port', 'rxChar', 'ctrlChar', 'packtChar', 'device'] as const) this[k] = null
      this.#dfuLastObject = null
    })

    return adapter
  }
}

setObject(globalThis, ['ChameleonUltraJS', 'WebbleAdapter'], WebbleAdapter)

class UltraRxSink implements UnderlyingSink<Buffer> {
  readonly #adapter: WebbleAdapter
  Buffer: typeof Buffer

  constructor (adapter: WebbleAdapter) {
    this.#adapter = adapter
    if (_.isNil(this.#adapter.Buffer)) throw new Error('this.#adapter.Buffer can not be null')
    this.Buffer = this.#adapter.Buffer
  }

  #debug (formatter: any, ...args: [] | any[]): void {
    this.#adapter.ultra?.emitter.emit('debug', 'webble', formatter, ...args)
  }

  async write (chunk: Buffer): Promise<void> {
    try {
      if (_.isNil(this.#adapter.rxChar)) throw new Error('this.#adapter.rxChar can not be null')

      // 20 bytes are left for the attribute data
      // https://stackoverflow.com/questions/38913743/maximum-packet-length-for-bluetooth-le
      let buf2: Buffer | null = null
      for (const buf1 of chunk.chunk(20)) {
        if (!this.Buffer.isBuffer(buf2) || buf1.length !== buf2.length) buf2 = new this.Buffer(buf1.length)
        buf2.set(buf1)
        this.#debug(`bleWrite = ${buf2.toString('hex')}`)
        await this.#adapter.rxChar.writeValueWithoutResponse(buf2.buffer)
      }
    } catch (err) {
      this.#adapter.emitErr(err)
      throw err
    }
  }
}

class DfuRxSink implements UnderlyingSink<Buffer> {
  readonly #adapter: WebbleAdapter
  Buffer: typeof Buffer

  constructor (adapter: WebbleAdapter) {
    this.#adapter = adapter
    if (_.isNil(this.#adapter.Buffer)) throw new Error('this.#adapter.Buffer can not be null')
    this.Buffer = this.#adapter.Buffer
  }

  #debug (formatter: any, ...args: [] | any[]): void {
    this.#adapter.ultra?.emitter.emit('debug', 'webble', formatter, ...args)
  }

  async write (chunk: Buffer): Promise<void> {
    try {
      if (chunk.length !== chunk.buffer.byteLength) chunk = chunk.slice()
      if (_.isNil(this.#adapter.ctrlChar)) throw new Error('this.#adapter.ctrlChar can not be null')
      if (chunk.length > 20) throw new Error('chunk.length > 20 (BLE MTU)')
      this.#debug(`bleWrite = ${chunk.toString('hex')}`)
      await this.#adapter.ctrlChar.writeValueWithResponse(chunk.buffer)
    } catch (err) {
      this.#adapter.emitErr(err)
      throw err
    }
  }
}

function toCanonicalUUID (uuid: any): string {
  if (_.isString(uuid) && /^[0-9a-fA-F]{1,8}$/.test(uuid)) uuid = _.parseInt(uuid, 16)
  if (_.isSafeInteger(uuid)) uuid = `${uuid.toString(16).padStart(8, '0')}-0000-1000-8000-00805f9b34fb`
  return _.toLower(uuid)
}
