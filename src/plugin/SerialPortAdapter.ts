import { type Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { SerialPort } from 'serialport'
import { Duplex } from 'stream'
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

const KEEP_AWAKE_INTERVAL_MS = 5 // max delay before received data is delivered

export default class SerialPortAdapter implements UltraPlugin {
  #isDfu = false
  #keepAwake: ReturnType<typeof setInterval> | null = null
  duplex: SerialPort | null = null
  name = 'adapter'
  portInfo: SerialPortInfo | null = null
  readonly #onClose = (): void => { void this.ultra?.disconnect(new Error('SerialPort closed'), { unexpected: true }).catch(() => {}) }
  readonly #teardownErr: (err: Error) => void
  ultra?: ChameleonUltra

  constructor () {
    this.#teardownErr = (err: Error): void => { this.#debug(`ignored while disconnecting: ${err.message}`) }
  }

  #debug (formatter: any, ...args: [] | any[]): void {
    this.ultra?.emitter.emit('debug', 'serial', formatter, ...args)
  }

  async install (context: AdapterInstallContext, pluginOption: SerialPortOption = {}): Promise<AdapterInstallResp> {
    const ultra = this.ultra = context.ultra
    const Buffer1 = context.Buffer

    if (!_.isNil(ultra.$adapter)) {
      await ultra.disconnect(new Error('adapter replaced'))
    }

    const adapter: AdapterInstallResp = {
      isSupported: () => !_.isNil(SerialPort),
    }

    ultra.addHook('connect', async (ctx: any, next: () => Promise<unknown>) => {
      if (ultra.$adapter !== adapter) return await next() // 代表已經被其他 adapter 接管

      try {
        if (!adapter.isSupported()) throw new Error('SerialPort not supported')

        const baudRate = pluginOption?.baudRate ?? 115200
        const portInfo = this.portInfo = await pickUltraPort(await SerialPortAdapter.listDevices(), pluginOption)
        const { path } = portInfo
        this.#debug(`port selected, path = ${path}, baudRate = ${baudRate}, vendorId = 0x${portInfo.vendorId}, productId = 0x${portInfo.productId}`)
        this.#isDfu = isDfuPort(portInfo)

        const duplex = this.duplex = await new Promise<SerialPort>((resolve, reject) => {
          const tmp = new SerialPort({ baudRate, path }, err => { _.isNil(err) ? resolve(tmp) : reject(err) })
        })
        duplex.once('close', this.#onClose)
        // keep the event loop polling serial data
        this.#keepAwake ??= setInterval(() => {}, KEEP_AWAKE_INTERVAL_MS)
        this.#keepAwake.unref?.()

        const { readable, writable } = Duplex.toWeb(duplex) as unknown as { readable: ReadableStream<Buffer>, writable: WritableStream<Buffer> }
        const isOpen = (): boolean => this.duplex?.isOpen ?? false
        ultra.port = this.#isDfu
          ? createDfuPort({ Buffer: Buffer1, isOpen, readable, writable })
          : { isOpen, isDfu: () => false, readable, writable }
        return await next()
      } catch (err) {
        this.#debug(err)
        throw err
      }
    })

    ultra.addHook('disconnect', async (ctx: any, next: () => Promise<unknown>) => {
      if (ultra.$adapter !== adapter || _.isNil(this.duplex)) return await next() // 代表已經被其他 adapter 接管

      await next().catch(this.#teardownErr)
      const duplex = this.duplex
      duplex.off('close', this.#onClose) // closed by us, not unexpected
      // close() drops unsent bytes; drain() on a closed port never calls back
      if (duplex.isOpen) {
        await promisifyCb(cb => { duplex.drain(cb) }).catch(this.#teardownErr)
        await promisifyCb(cb => { duplex.close(cb) }).catch(this.#teardownErr)
      }
      clearInterval(this.#keepAwake ?? undefined)
      this.#keepAwake = null
      this.#isDfu = false
      this.duplex = null
      this.portInfo = null
    })

    return adapter
  }

  /**
   * List the connected ChameleonUltra serial ports, including devices in DFU mode.
   * @returns The serial port info of the found devices.
   * @example
   * CommonJS (`.cjs`):
   *
   * ```js
   * const SerialPortAdapter = require('chameleon-ultra.js/plugin/SerialPortAdapter')
   *
   * async function main () {
   *   const devices = await SerialPortAdapter.listDevices()
   *   console.log(devices)
   * }
   *
   * main().catch(console.error)
   * ```
   * @example
   * ES module (`.mjs`):
   *
   * ```js
   * import SerialPortAdapter from 'chameleon-ultra.js/plugin/SerialPortAdapter'
   *
   * const devices = await SerialPortAdapter.listDevices()
   * console.log(devices)
   * ```
   */
  static async listDevices (): Promise<SerialPortInfo[]> {
    return normalizeUltraPorts(await SerialPort.list() as SerialPortInfo[])
  }
}

async function promisifyCb (fn: (cb: (err?: Error | null) => void) => void): Promise<void> {
  await new Promise<void>((resolve, reject) => { fn(err => { _.isNil(err) ? resolve() : reject(err) }) })
}

setObject(globalThis, ['ChameleonUltraJS', 'SerialPortAdapter'], SerialPortAdapter)

/** @inline */
type AdapterInstallContext = PluginInstallContext & {
  ultra: PluginInstallContext['ultra'] & { $adapter?: any }
}
