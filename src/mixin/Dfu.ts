import { Buffer } from '@taichunmin/buffer'
import crc32 from '@taichunmin/crc/crc32'
import * as _ from 'lodash-es'
import { sleep } from '../helper'
import {
  Cmd,
  type DfuFwId,
  type DfuFwType,
  DfuObjType,
  DfuOp,
  DfuResCode,
  isDfuFwId,
  isValidDfuObjType,
} from '../enums'
import { type DfuImage } from '../types'
import { type ChameleonUltra } from '../ChameleonUltra'

const DFU_PROBE_SIZE = 244 // bootloader ATT MTU 247 minus the 3-byte ATT header
const DFU_MIN_PACKET_SIZE = 20 // default ATT MTU 23

/** @hidden */
export class DfuMixin {
  /** @hidden */
  async $dfuConnectOrFail (this: ChameleonUltra): Promise<void> {
    if (!this.isConnected()) await this.connect()
    if (!this.isDfu()) throw new Error('Please enter DFU mode first.')
  }

  /**
   * Enter bootloader mode.
   * @group DFU
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdDfuEnter()
   * })(vm.ultra)
   * ```
   */
  async cmdDfuEnter (this: ChameleonUltra): Promise<void> {
    const cmd = Cmd.ENTER_BOOTLOADER // cmd = 1010
    await this.$sendCmd({ cmd })
    // wait 5s for device disconnected
    for (let i = 500; i >= 0; i--) {
      if (!this.isConnected()) break
      await sleep(10)
    }
    // if device is still connected, disconnect it
    if (this.isConnected()) {
      await this.disconnect(new Error('Enter bootloader mode'))
      await sleep(500)
    }
    this.$emitDebug('core', 'cmdDfuEnter: device disconnected')
  }

  /**
   * Retrieve DFU protocol version.
   *
   * Syntax and ID of this command is permanent. If protocol version changes other opcode may not be valid any more.
   * @returns Protocol version.
   * @group DFU
   * @see Please refer to {@link https://docs.nordicsemi.com/bundle/sdk_nrf5_v17.1.0/page/lib_dfu_transport.html | nRF5 SDK: DFU Protocol} for more infomation.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdDfuEnter()
   *   console.log(await ultra.cmdDfuGetProtocol()) // Print: 1
   *   await ultra.cmdDfuAbort()
   * })(vm.ultra)
   * ```
   */
  async cmdDfuGetProtocol (this: ChameleonUltra): Promise<number> {
    await this.$dfuConnectOrFail()
    const op = DfuOp.PROTOCOL_VERSION
    const readResp = await this.$createReadRespFn({ op })
    await this.$sendBuffer(Buffer.pack('<B', op))
    return (await readResp()).data[0]
  }

  /**
   * Create selected object.
   * @param type - Object type.
   * @param size - Object size in bytes.
   * @returns
   * - `crc32`: Current CRC.
   * - `offset`: Current offset.
   * @group DFU
   * @see Please refer to {@link https://docs.nordicsemi.com/bundle/sdk_nrf5_v17.1.0/page/lib_dfu_transport.html | nRF5 SDK: DFU Protocol} for more infomation.
   */
  async cmdDfuCreateObject (this: ChameleonUltra, type: DfuObjType, size: number): Promise<void> {
    await this.$dfuConnectOrFail()
    if (!isValidDfuObjType(type)) throw new TypeError('Invalid type')
    const op = DfuOp.OBJECT_CREATE
    const readResp = await this.$createReadRespFn({ op })
    await this.$sendBuffer(Buffer.pack('<BBI', op, type, size))
    await readResp()
  }

  /**
   * Set receipt notification
   *
   * This request configures the frequency of sending CRC responses after Write request commands.
   * @param prn - If set to `0`, then the CRC response is never sent after Write request. Otherwise, it is sent every `prn`'th Write request.
   * @group DFU
   * @see Please refer to {@link https://docs.nordicsemi.com/bundle/sdk_nrf5_v17.1.0/page/lib_dfu_transport.html | nRF5 SDK: DFU Protocol} for more infomation.
   */
  async cmdDfuSetPrn (this: ChameleonUltra, prn: number): Promise<void> {
    await this.$dfuConnectOrFail()
    const op = DfuOp.RECEIPT_NOTIF_SET
    const readResp = await this.$createReadRespFn({ op })
    await this.$sendBuffer(Buffer.pack('<BI', op, prn))
    await readResp()
  }

  /**
   * Request CRC of selected object.
   * @returns
   * - `crc32`: Current CRC.
   * - `offset`: Current offset.
   * @group DFU
   * @see Please refer to {@link https://docs.nordicsemi.com/bundle/sdk_nrf5_v17.1.0/page/lib_dfu_transport.html | nRF5 SDK: DFU Protocol} for more infomation.
   */
  async cmdDfuGetObjectCrc (this: ChameleonUltra): Promise<{ offset: number, crc32: number }> {
    await this.$dfuConnectOrFail()
    const op = DfuOp.CRC_GET
    const readResp = await this.$createReadRespFn({ op })
    await this.$sendBuffer(Buffer.pack('<B', op))
    const [offset, crc32] = (await readResp()).data.unpack('<II')
    return { offset, crc32 }
  }

  /**
   * Execute selected object.
   * @group DFU
   * @see Please refer to {@link https://docs.nordicsemi.com/bundle/sdk_nrf5_v17.1.0/page/lib_dfu_transport.html | nRF5 SDK: DFU Protocol} for more infomation.
   */
  async cmdDfuExecuteObject (this: ChameleonUltra): Promise<void> {
    await this.$dfuConnectOrFail()
    const op = DfuOp.OBJECT_EXECUTE
    const readResp = await this.$createReadRespFn({ op })
    await this.$sendBuffer(Buffer.pack('<B', op))
    await readResp()
  }

  /**
   * Select object.
   * @param type - Object type.
   * @returns
   * - `crc32`: Current CRC.
   * - `maxSize`: Maximum size of selected object.
   * - `offset`: Current offset.
   * @group DFU
   * @see Please refer to {@link https://docs.nordicsemi.com/bundle/sdk_nrf5_v17.1.0/page/lib_dfu_transport.html | nRF5 SDK: DFU Protocol} for more infomation.
   */
  async cmdDfuSelectObject (this: ChameleonUltra, type: DfuObjType): Promise<{ offset: number, crc32: number, maxSize: number }> {
    await this.$dfuConnectOrFail()
    if (!isValidDfuObjType(type)) throw new TypeError('Invalid type')
    const op = DfuOp.OBJECT_SELECT
    const readResp = await this.$createReadRespFn({ op })
    await this.$sendBuffer(Buffer.pack('<BB', op, type))
    const [maxSize, offset, crc32] = (await readResp()).data.unpack('<III')
    return { crc32, maxSize, offset }
  }

  /**
   * Retrieve MTU size.
   * @returns The preferred MTU size on this request.
   * @group DFU
   * @see Please refer to {@link https://docs.nordicsemi.com/bundle/sdk_nrf5_v17.1.0/page/lib_dfu_transport.html | nRF5 SDK: DFU Protocol} for more infomation.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdDfuEnter()
   *   console.log(await ultra.cmdDfuGetMtu()) // Print: 1025
   *   await ultra.cmdDfuAbort()
   * })(vm.ultra)
   * ```
   */
  async cmdDfuGetMtu (this: ChameleonUltra): Promise<number | undefined> {
    await this.$dfuConnectOrFail()
    const op = DfuOp.MTU_GET
    const readResp = await this.$createReadRespFn({ op })
    await this.$sendBuffer(Buffer.pack('<B', op))
    const respData = (await readResp()).data
    return respData.length < 2 ? undefined : respData.readUInt16LE(0)
  }

  /**
   * Ping.
   * @param id - Ping ID that will be returned in response.
   * @returns The received ID which is echoed back.
   * @group DFU
   * @see Please refer to {@link https://docs.nordicsemi.com/bundle/sdk_nrf5_v17.1.0/page/lib_dfu_transport.html | nRF5 SDK: DFU Protocol} for more infomation.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdDfuEnter()
   *   console.log(await ultra.cmdDfuPing(1)) // Print: 1
   *   await ultra.cmdDfuAbort()
   * })(vm.ultra)
   * ```
   */
  async cmdDfuPing (this: ChameleonUltra, id: number): Promise<number> {
    await this.$dfuConnectOrFail()
    const op = DfuOp.PING
    const readResp = await this.$createReadRespFn({ op })
    await this.$sendBuffer(Buffer.pack('<BB', op, id))
    return (await readResp()).data[0]
  }

  /**
   * Retrieve hardware version.
   * @returns
   * - `part`: Hardware part, from FICR register.
   * - `ramSize`: RAM size, in bytes.
   * - `romPageSize`: ROM flash page size, in bytes.
   * - `romSize`: ROM size, in bytes.
   * - `variant`: Hardware variant, from FICR register.
   * @group DFU
   * @see Please refer to {@link https://docs.nordicsemi.com/bundle/sdk_nrf5_v17.1.0/page/lib_dfu_transport.html | nRF5 SDK: DFU Protocol} for more infomation.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdDfuEnter()
   *   console.log(await ultra.cmdDfuGetHardwareVersion())
   *   await ultra.cmdDfuAbort()
   *   // {
   *   //   "part": "nRF52840",
   *   //   "variant": "AAD0",
   *   //   "romSize": 1048576,
   *   //   "ramSize": 262144,
   *   //   "romPageSize": 4096
   *   // }
   * })(vm.ultra)
   * ```
   */
  async cmdDfuGetHardwareVersion (this: ChameleonUltra): Promise<{
    part: string
    variant: string
    romSize: number
    ramSize: number
    romPageSize: number
  }> {
    await this.$dfuConnectOrFail()
    const op = DfuOp.HARDWARE_VERSION
    const readResp = await this.$createReadRespFn({ op })
    await this.$sendBuffer(Buffer.pack('<B', op))
    const [part, variant, romSize, ramSize, romPageSize] = (await readResp()).data.unpack('<I4sIII')
    return { part: `nRF${part.toString(16)}`, variant: variant.toReversed().toString(), romSize, ramSize, romPageSize }
  }

  /**
   * Retrieve firmware version.
   * @returns
   * - `addr`: Firmware address in flash.
   * - `len`: Firmware length in bytes.
   * - `type`: Firmware type.
   * - `version`: Firmware version.
   * @group DFU
   * @see Please refer to {@link https://docs.nordicsemi.com/bundle/sdk_nrf5_v17.1.0/page/lib_dfu_transport.html | nRF5 SDK: DFU Protocol} for more infomation.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { DfuFwId, DfuFwType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdDfuEnter()
   *   for (const fwId of [DfuFwId.BOOTLOADER, DfuFwId.APPLICATION, DfuFwId.SOFTDEVICE]) {
   *     const { type, version, addr, len } = await ultra.cmdDfuGetFirmwareVersion(fwId)
   *     console.log(`type = ${DfuFwType[type]}, version = ${version}, addr = 0x${addr.toString(16)}, len = ${len}`)
   *   }
   *   await ultra.cmdDfuAbort()
   *   // type = BOOTLOADER, version = 1, addr = 0xf3000, len = 45056
   *   // type = SOFTDEVICE, version = 7002000, addr = 0x1000, len = 159744
   *   // type = APPLICATION, version = 1, addr = 0x27000, len = 222844
   * })(vm.ultra)
   * ```
   */
  async cmdDfuGetFirmwareVersion (this: ChameleonUltra, id: DfuFwId): Promise<{
    type: DfuFwType
    version: number
    addr: number
    len: number
  }> {
    await this.$dfuConnectOrFail()
    if (!isDfuFwId(id)) throw new TypeError('Invalid id')
    const op = DfuOp.FIRMWARE_VERSION
    const readResp = await this.$createReadRespFn({ op })
    await this.$sendBuffer(Buffer.pack('<BB', op, id))
    const [type, version, addr, len] = (await readResp()).data.unpack('<BIII')
    return { type, version, addr, len }
  }

  /**
   * Abort the DFU procedure.
   * @group DFU
   * @see Please refer to {@link https://docs.nordicsemi.com/bundle/sdk_nrf5_v17.1.0/page/lib_dfu_transport.html | nRF5 SDK: DFU Protocol} for more infomation.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdDfuEnter()
   *   await ultra.cmdDfuAbort()
   * })(vm.ultra)
   * ```
   */
  async cmdDfuAbort (this: ChameleonUltra): Promise<void> {
    await this.$dfuConnectOrFail()
    const op = DfuOp.ABORT
    await this.$sendBuffer(Buffer.pack('<B', op))
  }

  /**
   * Probe the DFU packet size over BLE by writing one dummy packet.
   * @param type - Object type.
   * @param offset - Offset of the object to create.
   * @param maxSize - Max object size from {@link ChameleonUltra.cmdDfuSelectObject}.
   * @param remaining - Bytes of the image from `offset` to the end.
   * @returns The packet size in bytes.
   * @hidden
   */
  async $dfuProbeMtu (this: ChameleonUltra, type: DfuObjType, offset: number, maxSize: number, remaining: number): Promise<number> {
    if (_.isNil(this.port?.dfuWriteObject)) throw new Error('this.port.dfuWriteObject is not implemented')
    const size = Math.min(DFU_PROBE_SIZE, maxSize)
    // When an update resumes, the probe may have to use a data object.
    // The bootloader rejects a data object under 4096 bytes unless it's the last one, so make it full size.
    const objSize = type === DfuObjType.DATA ? Math.min(maxSize, remaining) : size
    await this.cmdDfuCreateObject(type, objSize)
    try {
      await this.port.dfuWriteObject(Buffer.alloc(Math.min(size, objSize)), size)
    } catch (err) {
      if (!this.isConnected()) throw err
      this.$emitDebug('core', `dfu probe write of ${size} bytes failed: ${err.message}`)
      return DFU_MIN_PACKET_SIZE
    }
    const received = (await this.cmdDfuGetObjectCrc()).offset - offset
    const mtu = received >= DFU_MIN_PACKET_SIZE ? received : DFU_MIN_PACKET_SIZE
    this.$emitDebug('core', `dfu probe: ${received} of ${size} bytes received, mtu = ${mtu}`)
    return mtu
  }

  /**
   * DFU: Upload object of image.
   * @param type - Object type.
   * @param buf - Data.
   * @group DFU
   * @see Please refer to {@link https://docs.nordicsemi.com/bundle/sdk_nrf5_v17.1.0/page/lib_dfu_transport.html | nRF5 SDK: DFU Protocol} for more infomation.
   */
  async dfuUpdateObject (this: ChameleonUltra, type: DfuObjType, buf: Buffer): Promise<void> {
    if (!isValidDfuObjType(type)) throw new TypeError('Invalid type')
    if (_.isNil(this.port?.dfuWriteObject)) throw new Error('this.port.dfuWriteObject is not implemented')
    const emitProgress = (offset: number): void => {
      this.emitter.emit('progress', {
        func: 'dfuUpdateObject',
        offset,
        size: buf.length,
        type,
      })
    }
    const selected = await this.cmdDfuSelectObject(type)
    this.$emitDebug('core', `selected = ${JSON.stringify(selected)}`)
    const resume = planDfuResume(selected, buf)
    if (resume.execute) {
      await this.cmdDfuExecuteObject().catch(err => {
        // a data object created but never written has nothing to execute
        if (type !== DfuObjType.DATA || err?.status !== DfuResCode.OPERATION_NOT_PERMITTED) throw err
      })
    }
    let { offset } = resume
    let crc = crc32(buf.subarray(0, offset))
    emitProgress(offset)
    if (offset >= buf.length) return
    const mtu = (await this.cmdDfuGetMtu()) ?? (this.$dfuProbedMtu ??= await this.$dfuProbeMtu(type, offset, selected.maxSize, buf.length - offset))
    let crcFailCnt = 0
    while (offset < buf.length) {
      const chunk = buf.subarray(offset, offset + selected.maxSize)
      await this.cmdDfuCreateObject(type, chunk.length)
      await this.port.dfuWriteObject(chunk, mtu)
      const expected = { offset: offset + chunk.length, crc32: crc32(chunk, crc) }
      const actual = await this.cmdDfuGetObjectCrc()
      if (!_.isMatch(actual, expected)) {
        crcFailCnt++
        if (crcFailCnt > 10) throw new Error('crc32 check failed 10 times')
        await sleep(this.$dfuResendDelay) // an immediate resend over BLE can get INVALID_OBJECT
        continue
      }
      await this.cmdDfuExecuteObject()
      ;({ offset, crc32: crc } = actual)
      crcFailCnt = 0
      emitProgress(offset)
    }
  }

  /**
   * Upload DFU image.
   * @param image - The DFU image.
   * @group DFU
   * @see Please refer to {@link https://docs.nordicsemi.com/bundle/sdk_nrf5_v17.1.0/page/lib_dfu_transport.html | nRF5 SDK: DFU Protocol} for more infomation.
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { DeviceModel } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const { default: DfuZip } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/plugin/DfuZip/+esm')
   *   const model = (await ultra.cmdGetDeviceModel()) === DeviceModel.ULTRA ? 'ultra' : 'lite'
   *   const dfuZipUrl = `https://taichunmin.idv.tw/ChameleonUltra-releases/dev/${model}-dfu-app.zip`
   *   const dfuZip = new DfuZip(new Buffer((await axios.get(dfuZipUrl, { responseType: 'arraybuffer' }))?.data))
   *   const image = await dfuZip.getAppImage()
   *   const imageGitVersion = await dfuZip.getGitVersion()
   *   console.log({ type: image.type, headerSize: image.header.length, bodySize: image.body.length, gitVersion: imageGitVersion })
   *   // {
   *   //   "type": "application",
   *   //   "headerSize": 141,
   *   //   "bodySize": 222844,
   *   //   "gitVersion": "v2.0.0-135-g3cadd47"
   *   // }
   *   const gitVersion = await ultra.cmdGetGitVersion()
   *   console.log(`gitVersion = ${gitVersion}`) // Print: gitVersion = v2.0.0-135-g3cadd47
   *   await ultra.cmdDfuEnter()
   *   ultra.emitter.on('progress', console.log)
   *   // {
   *   //   "func": "dfuUpdateObject",
   *   //   "offset": 0,
   *   //   "size": 222844,
   *   //   "type": 2
   *   // }
   *   await ultra.dfuUpdateImage(image)
   *   ultra.emitter.removeListener('progress', console.log)
   * })(vm.ultra)
   * ```
   */
  async dfuUpdateImage (this: ChameleonUltra, image: DfuImage): Promise<void> {
    await this.dfuUpdateObject(DfuObjType.COMMAND, image.header)
    await this.dfuUpdateObject(DfuObjType.DATA, image.body)
    // wait 5s for device disconnected
    for (let i = 500; i >= 0; i--) {
      if (!this.isConnected()) break
      await sleep(10)
    }
    // if device is still connected, disconnect it
    if (this.isConnected()) {
      await this.disconnect(new Error('Reboot after DFU'))
      await sleep(500)
    }
    this.$emitDebug('core', 'rebooted')
  }
}

/**
 * Where to resume uploading `buf`, given the device state from SELECT. Objects are `maxSize` aligned.
 * @hidden
 */
export function planDfuResume ({ offset, crc32: crc, maxSize }: { offset: number, crc32: number, maxSize: number }, buf: Buffer): { offset: number, execute: boolean } {
  if (offset > buf.length) return { offset: 0, execute: false }
  const objStart = offset - offset % maxSize
  if (crc !== crc32(buf.subarray(0, offset))) { // drop the unexecuted object
    return { offset: Math.max(0, objStart === offset ? offset - maxSize : objStart), execute: false }
  }
  if (offset > 0 && (objStart === offset || offset === buf.length)) return { offset, execute: true } // may not be executed yet
  return { offset: objStart, execute: false } // resend the partially written object
}
