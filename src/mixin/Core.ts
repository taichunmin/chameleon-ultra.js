import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import CustomEventTarget from '../CustomEventTarget'
import { EventAsyncGenerator } from '../EventAsyncGenerator'
import { type MiddlewareComposeFn, middlewareCompose, toUpperHex } from '../helper'
import {
  Cmd,
  DeviceMode,
  DfuErrMsg,
  DfuOp,
  DfuResCode,
  UltraErrMsg,
  UltraResCode,
  isSuccessUltraResCode,
} from '../enums'
import { type DisconnectOption, type UltraPlugin, type UltraSerialPort } from '../types'
import { type ChameleonUltra } from '../ChameleonUltra'

export const READ_DEFAULT_TIMEOUT = 5e3
const START_OF_FRAME = Buffer.of(0x11, 0xEF)
export const VERSION_SUPPORTED = { gte: '2.0', lt: '3.0' } as const

function wrapErr (cause: Error): never {
  throw new Error(cause.message, { cause })
}

/** @hidden */
export class Core {
  /** @hidden */
  $deviceMode: DeviceMode | null = null

  /** @hidden */
  $isDisconnecting: boolean = false

  /** @hidden */
  $rxReader: ReadableStreamDefaultReader<Buffer> | null = null

  /** @hidden */
  $supportedCmds: Set<Cmd> = new Set<Cmd>()

  /** @hidden */
  $tcl: { blockNum: number, fsc: number } | null = null

  /** @hidden DFU packet size probed when the bootloader doesn't report its MTU; cleared on disconnect. */
  $dfuProbedMtu: number | null = null

  /** @hidden */
  readonly $emitErr: (err: Error) => void

  /** @hidden */
  readonly $hooks = new Map<string, ReturnType<typeof middlewareCompose>>()

  /** @hidden */
  readonly $middlewares = new Map<string, MiddlewareComposeFn[]>()

  /** @hidden */
  $adapter?: any

  /**
   * @hidden
   */
  readDefaultTimeout: number = READ_DEFAULT_TIMEOUT

  /** @hidden Milliseconds to wait before resending a DFU object whose CRC check failed. */
  $dfuResendDelay: number = 300

  /**
   * The event emitter of `ChameleonUltra`.
   * - `disconnected`: Emitted when device is disconnected.
   * - `connected`: Emitted when device is connected.
   * - `debug`: Emitted when debug message is generated. `(logName: string, formatter: any, ...args: [] | any[]) => void`
   * @hidden
   */
  readonly emitter = new CustomEventTarget()

  /**
   * @hidden
   */
  port: UltraSerialPort | null = null

  constructor () {
    this.$emitErr = (cause: Error): void => { this.emitter.emit('error', new Error(cause.message, { cause })) }
  }

  /** @hidden */
  $emitDebug (namespace: string, formatter: any, ...args: [] | any[]): void {
    this.emitter.emit('debug', namespace, formatter, ...args)
  }

  /**
   * Register a plugin.
   * @param plugin - The plugin to register.
   * @param option - The option to pass to plugin.install().
   * @internal
   * @group Internal
   */
  async use (plugin: UltraPlugin, option?: any): Promise<this> {
    const pluginId = `$${plugin.name}`
    const installResp = await plugin.install({ Buffer, ultra: this as unknown as ChameleonUltra }, option)
    if (!_.isNil(installResp)) (this as Record<string, any>)[pluginId] = installResp
    return this
  }

  /**
   * Register a hook.
   * @param hookName - The hook name.
   * @param fn - The function to register.
   * @internal
   * @group Internal
   */
  addHook (hookName: string, fn: MiddlewareComposeFn): this {
    const middlewares = this.$middlewares.get(hookName) ?? []
    if (!this.$middlewares.has(hookName)) this.$middlewares.set(hookName, middlewares)
    middlewares.push(fn)
    this.$hooks.set(hookName, middlewareCompose(middlewares))
    return this
  }

  /**
   * Invoke a hook with context.
   * @param hookName - The hook name.
   * @param ctx - The context will be passed to every middleware.
   * @param next - The next middleware function.
   * @returns The return value depent on the middlewares
   * @internal
   * @group Internal
   */
  async invokeHook (hookName: string, ctx: any = {}, next?: MiddlewareComposeFn): Promise<unknown> {
    const hook = this.$hooks.get(hookName) ?? middlewareCompose([])
    if (!this.$hooks.has(hookName)) this.$hooks.set(hookName, hook)
    return await hook({ ...ctx, ultra: this }, next)
  }

  /**
   * Connect to ChameleonUltra. This method will be called automatically when you call any command.
   * @group Connection
   */
  async connect (): Promise<void> {
    try {
      await this.invokeHook('connect', {}, async (ctx, next) => {
        if (_.isNil(this.port)) throw new Error('this.port is undefined. Did you remember to use adapter plugin?')

        // serial.readable pipeTo this.rxSink
        const promiseConnected = new Promise<Date>(resolve => this.emitter.once('connected', resolve))
        if (_.isNil(this.port.readable)) throw new Error('this.port.readable is nil')
        this.$rxReader = this.port.readable.getReader()
        if (this.isDfu()) void this.$dfuStartReading()
        else void this.$ultraStartReading()

        const connectedAt = await promiseConnected
        this.$emitDebug('core', `connected at ${connectedAt.toISOString()}`)
      })
    } catch (err) {
      const err1 = new Error(`Failed to connect: ${err.message}`, { cause: err })
      this.$emitErr(err1)
      await this.disconnect(err1)
      throw err1
    }
  }

  /** @hidden */
  async $ultraStartReading (): Promise<void> {
    const reader = this.$rxReader
    if (_.isNil(reader)) throw new Error('this.$rxReader is nil')

    try {
      const bufs: Buffer[] = []
      this.emitter.emit('connected', new Date())
      while (true) {
        const { done, value: chunk } = await reader.read().catch(wrapErr)
        if (_.isNil(chunk)) break
        bufs.push(Buffer.isBuffer(chunk) ? chunk : Buffer.fromView(chunk))
        let concated = Buffer.concat(bufs.splice(0, bufs.length))
        try {
          while (concated.length > 0) {
            const sofIdx = concated.indexOf(START_OF_FRAME)
            if (sofIdx < 0) break // end, SOF not found
            else if (sofIdx > 0) concated = concated.subarray(sofIdx) // ignore bytes before SOF
            // sof + sof lrc + cmd (2) + status (2) + data len (2) + head lrc + data + data lrc
            if (concated.length < 10) break // end, buf.length < 10
            if (bufLrc(concated.subarray(2, 8)) !== concated[8]) {
              concated = concated.subarray(1) // skip 1 byte, head lrc mismatch
              continue
            }
            const lenFrame = concated.readUInt16BE(6) + 10
            if (concated.length < lenFrame) break // end, wait for more data
            if (bufLrc(concated.subarray(9, lenFrame - 1)) !== concated[lenFrame - 1]) {
              concated = concated.subarray(1) // skip 1 byte, data lrc mismatch
              continue
            }
            this.emitter.emit('resp', new UltraFrame(concated.slice(0, lenFrame)))
            concated = concated.subarray(lenFrame)
          }
        } finally {
          if (concated.length > 0) bufs.push(concated)
        }
        if (done) break
      }
      this.emitter.emit('disconnected', new Date())
    } catch (err) {
      if (this.$isDisconnecting) this.$emitDebug('core', `ignored while disconnecting: ${err.message}`)
      else this.$emitErr(err)
      this.emitter.emit('disconnected', new Date(), err.message)
    }
  }

  /** @hidden */
  async $dfuStartReading (): Promise<void> {
    const reader = this.$rxReader
    if (_.isNil(reader)) throw new Error('this.$rxReader is nil')

    try {
      this.emitter.emit('connected', new Date())
      while (true) {
        const { done, value: chunk } = await reader.read().catch(wrapErr)
        if (_.isNil(chunk)) break
        this.emitter.emit('resp', new DfuFrame(Buffer.isBuffer(chunk) ? chunk : Buffer.fromView(chunk)))
        if (done) break
      }
      this.emitter.emit('disconnected', new Date())
    } catch (err) {
      if (this.$isDisconnecting) this.$emitDebug('core', `ignored while disconnecting: ${err.message}`)
      else this.$emitErr(err)
      this.emitter.emit('disconnected', new Date(), err.message)
    }
  }

  /**
   * Disconnect ChameleonUltra.
   * @param err - The reason of the disconnect.
   * @param opts - Set `unexpected` when the transport dropped on its own (cable pulled, link lost); only then `err` is emitted as an `'error'` event.
   * @group Connection
   */
  async disconnect (err: Error = new Error('disconnect()'), opts: DisconnectOption = {}): Promise<void> {
    try {
      if (this.$isDisconnecting) return
      this.$isDisconnecting = true // 避免重複執行
      if (opts.unexpected === true) this.emitter.emit('error', err)
      this.$emitDebug('core', `disconnecting, reason = ${err.message}`)
      const teardownErr = (err1: Error): void => { this.$emitDebug('core', `ignored while disconnecting: ${err1.message}`) }
      await this.invokeHook('disconnect', { err }, async (ctx, next) => {
        try {
          // clean up
          this.$deviceMode = null
          this.$supportedCmds.clear()
          this.$tcl = null
          this.$dfuProbedMtu = null

          const promiseDisconnected: Promise<[Date, string | undefined]> = this.isConnected() ? new Promise(resolve => {
            this.emitter.once('disconnected', (disconnected: Date, reason?: string) => { resolve([disconnected, reason]) })
          }) : Promise.resolve([new Date(), err.message])
          await this.$rxReader?.cancel(err).catch(teardownErr)
          if (this.port?.readable?.locked) this.$rxReader?.releaseLock() // if cancel() not implemented
          await this.port?.writable?.close().catch(teardownErr)
          this.$emitDebug('core', `locked: readable = ${this.port?.readable?.locked ?? '?'}, writable = ${this.port?.writable?.locked ?? '?'}`)
          this.port = null

          const [disconnectedAt, reason] = await promiseDisconnected
          this.$emitDebug('core', `disconnected at ${disconnectedAt.toISOString()}, reason = ${reason ?? err.message}`)
        } catch (err) {
          throw new Error(err.message ?? 'Failed to disconnect', { cause: err })
        }
      })
    } finally {
      this.$isDisconnecting = false
    }
  }

  /**
   * Return true if ChameleonUltra is connected.
   * @group Connection
   */
  isConnected (): boolean {
    return this?.port?.isOpen?.() ?? false
  }

  /**
   * Return true if ChameleonUltra is in DFU mode.
   * @group DFU
   */
  isDfu (): boolean {
    return this?.port?.isDfu?.() ?? false
  }

  /**
   * Send a buffer to device.
   * @param buf - The buffer to be sent to device.
   * @hidden
   */
  async $sendBuffer (buf: Buffer): Promise<void> {
    if (!Buffer.isBuffer(buf)) throw new TypeError('buf must be a Buffer')
    if (!this.isConnected()) await this.connect()
    const frame = this.isDfu() ? new DfuFrame(buf) : new UltraFrame(buf)
    if (!(frame instanceof DfuFrame) || frame.op !== DfuOp.OBJECT_WRITE) this.$emitDebug('send', frame.inspect)
    const writer = this.port?.writable?.getWriter()
    if (_.isNil(writer)) throw new Error('Failed to getWriter(). Did you remember to use adapter plugin?')
    await writer.write(buf)
    writer.releaseLock()
  }

  /**
   * Send a command to device.
   * @param opts.cmd - The command to be sent to device.
   * @param opts.status - The status is always `0x0000`.
   * @param opts.data - `<= 512 bytes`, the data to be sent. This payload depends on the exact command being used. See [Packet payloads](https://github.com/RfidResearchGroup/ChameleonUltra/blob/main/docs/protocol.md#packet-payloads) for more infomation.
   * @hidden
   */
  async $sendCmd (opts: {
    cmd: Cmd
    status?: UltraResCode
    data?: Buffer
  }): Promise<void> {
    const { cmd, status = 0, data = Buffer.allocUnsafe(0) } = opts
    const buf = Buffer.pack(`!2sHHHx${data.length}sx`, START_OF_FRAME, cmd, status, data.length, data)
    buf[8] = bufLrc(buf.subarray(2, 8)) // head lrc byte
    buf[buf.length - 1] = bufLrc(buf.subarray(9, -1)) // lrc of buf
    await this.$sendBuffer(buf)
  }

  /**
   * Read a response from device.
   * @param args.timeout - The timeout in milliseconds.
   * @hidden
   */
  async $createReadRespFn <T extends UltraFrame | DfuFrame> (args: {
    cmd?: Cmd
    op?: DfuOp
    filter?: (resp: T) => boolean
    timeout?: number
  }): Promise<() => Promise<T>> {
    try {
      if (!this.isConnected()) await this.connect()
      if (_.isNil(this.$rxReader)) throw new Error('$rxReader is undefined')
      if (_.isNil(args.timeout)) args.timeout = this.readDefaultTimeout
      const respGenerator = new EventAsyncGenerator<T>()
      this.emitter.on('resp', respGenerator.onData)
      this.emitter.once('disconnected', respGenerator.onClose)
      let timeout: NodeJS.Timeout | undefined
      respGenerator.removeCallback = () => {
        this.emitter.removeListener('resp', respGenerator.onData)
        this.emitter.removeListener('disconnected', respGenerator.onClose)
        if (!_.isNil(timeout)) {
          clearTimeout(timeout)
          timeout = undefined // prevent memory leak: https://lucumr.pocoo.org/2024/6/5/node-timeout/
        }
      }
      return async () => {
        timeout = setTimeout(() => {
          respGenerator.onError(new Error(`read resp timeout (${args.timeout}ms)`))
        }, args.timeout)
        let resp: T | null = null
        for await (const resp1 of respGenerator) {
          if (!_.isNil(args.cmd) && (resp1 as UltraFrame).cmd !== args.cmd) continue
          if (!_.isNil(args.op) && (resp1 as DfuFrame).op !== args.op) continue
          if (!(args.filter?.(resp1) ?? true)) continue
          if (resp1.errMsg) {
            this.$emitDebug('respError', resp1.inspect)
            throw _.merge(new Error(resp1.errMsg), {
              data: { resp1 },
              ...(resp1 instanceof UltraFrame ? { status: resp1.status } : { status: resp1.result }),
            })
          }
          this.$emitDebug('resp', resp1.inspect)
          resp = resp1
          break
        }
        if (_.isNil(resp)) throw new Error('device disconnected')
        return resp
      }
    } catch (err) {
      this.emitter.emit('error', err)
      throw err
    }
  }
}

export class UltraFrame {
  static MAX_DATA_LEN = 512
  buf: Buffer

  constructor (buf: Buffer | Uint8Array) {
    this.buf = Buffer.isBuffer(buf) ? buf : Buffer.fromView(buf)
  }

  static inspect (resp: UltraFrame): string {
    // sof + sof lrc + cmd (2) + status (2) + data len (2) + head lrc + data + data lrc
    const { buf } = resp
    return [
      toUpperHex(buf.subarray(0, 2)), // sof + sof lrc
      toUpperHex(buf.subarray(2, 4)), // cmd
      toUpperHex(buf.subarray(4, 6)), // status
      toUpperHex(buf.subarray(6, 8)), // data len
      toUpperHex(buf.subarray(8, 9)), // head lrc
      buf.readUInt16BE(6) > 0 ? toUpperHex(buf.subarray(9, -1)) : '(no data)', // data
      toUpperHex(buf.subarray(-1)), // data lrc
    ].join(' ')
  }

  get cmd (): Cmd { return this.buf.readUInt16BE(2) }
  get data (): Buffer { return this.buf.subarray(9, -1) }
  get inspect (): string { return UltraFrame.inspect(this) }
  get status (): UltraResCode { return this.buf.readUInt16BE(4) }
  get errMsg (): string | undefined {
    const status = this.status
    if (isSuccessUltraResCode(status)) return
    return UltraErrMsg.get(status) ?? `Unknown status code: ${status}`
  }
}

export class DfuFrame {
  buf: Buffer

  constructor (buf: Buffer) {
    this.buf = buf // 60000101
  }

  static inspect (frame: DfuFrame): string {
    if (frame.isResp === 1) return `op = ${DfuOp[frame.op]}, resCode = ${DfuResCode[frame.result]}, data = ${toUpperHex(frame.data)}`
    if (frame.op === DfuOp.OBJECT_WRITE) return `op = ${DfuOp[frame.op]}, data.length = ${frame.data.length}`
    return `op = ${DfuOp[frame.op]}, data = ${toUpperHex(frame.data)}`
  }

  get isResp (): number { return +(this.buf[0] === DfuOp.RESPONSE) }
  get data (): Buffer { return this.buf.subarray(this.isResp === 1 ? 3 : 1) }
  get inspect (): string { return DfuFrame.inspect(this) }
  get op (): number { return this.buf[this.isResp] }
  get result (): DfuResCode {
    if (this.isResp === 0) return DfuResCode.SUCCESS
    return this.buf[2] === DfuResCode.EXT_ERROR ? this.buf.readUInt16BE(2) : this.buf[2]
  }

  get errMsg (): string | undefined {
    const result = this.result
    if (result === DfuResCode.SUCCESS) return
    return DfuErrMsg.get(result) ?? `Unknown DfuResCode: ${result}`
  }
}

function bufLrc (buf: Buffer): number {
  let sum = 0
  for (const u8 of buf) sum += u8
  return 0x100 - sum & 0xFF
}

export function calcUltraMaxItemSize (bytesPerItem = 1, bytesUsed: number = 0): number {
  const remain = Math.trunc((UltraFrame.MAX_DATA_LEN - bytesUsed) / bytesPerItem)
  return Math.max(0, remain)
}
