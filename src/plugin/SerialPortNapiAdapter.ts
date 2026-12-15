import { type Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { type ChameleonUltra } from '../ChameleonUltra'
import { setObject } from '../iifeExportHelper'
import {
  type AdapterInstallResp,
  type PluginInstallContext,
  type SerialPortInfo,
  type SerialPortOption,
  type UltraPlugin,
} from '../types'
import { createDfuPort, normalizeUltraPorts, isDfuPort, pickUltraPort } from './SerialPortHelper'

/**
 * A Node.js adapter built on [`@koenkk/serialport-napi-rs`](https://github.com/Koenkk/serialport-napi-rs), a Rust serial port binding.
 *
 * `@koenkk/serialport-napi-rs` is an optional peer dependency licensed under GPL-3.0; install it yourself to use this adapter. It needs Node.js 24 or later.
 * @example
 * ```js
 * // npm install chameleon-ultra.js @koenkk/serialport-napi-rs
 * import { ChameleonUltra } from 'chameleon-ultra.js'
 * import SerialPortNapiAdapter from 'chameleon-ultra.js/plugin/SerialPortNapiAdapter'
 *
 * const ultra = new ChameleonUltra()
 * await ultra.use(new SerialPortNapiAdapter())
 * console.log(await ultra.cmdGetAppVersion())
 * await ultra.disconnect()
 * ```
 */
export default class SerialPortNapiAdapter implements UltraPlugin {
  #isOpen = false
  #lib: NapiLib | null = null
  #native: NapiPort | null = null
  name = 'adapter'
  portInfo: SerialPortInfo | null = null
  readonly #teardownErr: (err: Error) => void
  ultra?: ChameleonUltra

  constructor () {
    this.#teardownErr = (err: Error): void => { this.#debug(`ignored while disconnecting: ${err.message}`) }
  }

  #debug (formatter: any, ...args: [] | any[]): void {
    this.ultra?.emitter.emit('debug', 'serialNapi', formatter, ...args)
  }

  async install (context: AdapterInstallContext, pluginOption: SerialPortOption = {}): Promise<AdapterInstallResp> {
    const ultra = this.ultra = context.ultra
    const Buffer1 = context.Buffer

    if (!_.isNil(ultra.$adapter)) await ultra.disconnect(new Error('adapter replaced'))
    this.#lib = await loadLib()
    const adapter: AdapterInstallResp = {
      isSupported: () => !_.isNil(this.#lib),
    }

    ultra.addHook('connect', async (ctx: any, next: () => Promise<unknown>) => {
      if (ultra.$adapter !== adapter) return await next() // 代表已經被其他 adapter 接管

      try {
        const lib = this.#lib
        if (_.isNil(lib)) throw new Error('@koenkk/serialport-napi-rs not installed')

        const baudRate = pluginOption?.baudRate ?? 115200
        const portInfo = this.portInfo = await pickUltraPort(listDevicesFrom(lib), pluginOption)
        const { path } = portInfo
        this.#debug(`port selected, path = ${path}, baudRate = ${baudRate}, vendorId = 0x${portInfo.vendorId}, productId = 0x${portInfo.productId}`)

        let rxCtrl: ReadableStreamDefaultController<Buffer> | null = null
        const readable = new globalThis.ReadableStream<Buffer>({
          start: ctrl => { rxCtrl = ctrl },
          cancel: () => { rxCtrl = null },
        })
        const native = this.#native = await lib.NativeSerialPort.open(path, { baudRate }, (err, data) => {
          if (_.isNil(err)) {
            rxCtrl?.enqueue(Buffer1.fromView(data))
            return
          }
          rxCtrl?.close() // the error is reported once, by disconnect()
          rxCtrl = null
          if (!this.#isOpen) return
          this.#isOpen = false
          void ultra.disconnect(new Error(err.message, { cause: err }), { unexpected: true }).catch(() => {})
        })
        this.#isOpen = true

        const writable = new globalThis.WritableStream<Buffer>({
          write: async chunk => { await native.write(toNodeBuffer(chunk)) }, // resolves after write + flush
        })
        const isOpen = (): boolean => this.#isOpen
        ultra.port = isDfuPort(portInfo)
          ? createDfuPort({ Buffer: Buffer1, isOpen, readable, writable })
          : { isOpen, isDfu: () => false, readable, writable }
        return await next()
      } catch (err) {
        this.#debug(err)
        throw err
      }
    })

    ultra.addHook('disconnect', async (ctx: any, next: () => Promise<unknown>) => {
      if (ultra.$adapter !== adapter || _.isNil(this.#native)) return await next() // 代表已經被其他 adapter 接管

      await next().catch(this.#teardownErr)
      const native = this.#native
      this.#isOpen = false
      this.#native = null
      this.portInfo = null
      await native.close().catch(this.#teardownErr)
    })

    return adapter
  }

  /**
   * List the connected ChameleonUltra serial ports, including devices in DFU mode.
   * @returns The serial port info of the found devices; empty if `@koenkk/serialport-napi-rs` is not installed.
   * @example
   * ```js
   * import SerialPortNapiAdapter from 'chameleon-ultra.js/plugin/SerialPortNapiAdapter'
   *
   * const devices = await SerialPortNapiAdapter.listDevices()
   * console.log(devices)
   * ```
   */
  static async listDevices (): Promise<SerialPortInfo[]> {
    const lib = await loadLib()
    return _.isNil(lib) ? [] : listDevicesFrom(lib)
  }
}

function listDevicesFrom (lib: NapiLib): SerialPortInfo[] {
  const ports = lib.availablePorts()
  const paths = new Set(_.map(ports, 'portName'))
  // macOS lists each device as /dev/tty.* and /dev/cu.*; keep cu.*, tty.* may block on open waiting for DCD
  const deduped = _.reject(ports, port => port.portName.startsWith('/dev/tty.') && paths.has(port.portName.replace('/dev/tty.', '/dev/cu.')))
  return normalizeUltraPorts(_.map(deduped, port => ({
    path: port.portName,
    manufacturer: port.manufacturer,
    serialNumber: port.serialNumber,
    pnpId: undefined,
    locationId: undefined,
    vendorId: u16ToHex(port.usbVid),
    productId: u16ToHex(port.usbPid),
    product: port.product,
    portType: port.portType,
  })))
}

// napi-rs needs a Node.js Buffer, not just a Uint8Array
function toNodeBuffer (buf: Uint8Array): Uint8Array {
  return globalThis.Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength)
}

function u16ToHex (num?: number): string | undefined {
  return _.isNil(num) ? undefined : num.toString(16).padStart(4, '0')
}

async function loadLib (): Promise<NapiLib | null> {
  try {
    return await import('@koenkk/serialport-napi-rs') as unknown as NapiLib
  } catch {
    return null
  }
}

setObject(globalThis, ['ChameleonUltraJS', 'SerialPortNapiAdapter'], SerialPortNapiAdapter)

// local shapes, so our .d.ts never references the optional peer dependency
interface NapiPort {
  write: (data: Uint8Array) => Promise<void>
  close: () => Promise<void>
}

interface NapiLib {
  availablePorts: () => Array<{
    portName: string
    portType: string
    usbVid?: number
    usbPid?: number
    serialNumber?: string
    manufacturer?: string
    product?: string
  }>
  NativeSerialPort: {
    open: (path: string, options: { baudRate?: number }, callback: (err: Error | null, data: Uint8Array) => void) => Promise<NapiPort>
  }
}

/** @inline */
type AdapterInstallContext = PluginInstallContext & {
  ultra: PluginInstallContext['ultra'] & { $adapter?: any }
}
