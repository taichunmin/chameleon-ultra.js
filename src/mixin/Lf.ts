import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { bufIsLenOrFail } from '../helper'
import { Cmd, DeviceMode } from '../enums'
import { type T55xxWriteBlockArgs } from '../types'
import { type ChameleonUltra } from '../ChameleonUltra'
import { READ_DEFAULT_TIMEOUT, calcUltraMaxItemSize } from './Core'

/** @hidden */
export class LfMixin {
  /**
   * Read the raw ADC value of LF antenna. The raw ADC value is the direct value read from ADC without any processing, which may be helpful to debug some non working readers.
   * @returns The raw ADC value of LF antenna.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const rawAdc = await ultra.cmdLfReadRawAdc()
   *   console.log(rawAdc.toString('hex'))
   * })(vm.ultra)
   * ```
   */
  async cmdLfReadRawAdc (this: ChameleonUltra): Promise<Buffer> {
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.ADC_GENERIC_READ // cmd = 3009
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data
  }

  /**
   * Write a block of t55xx tag.
   * @param args - The block to be written.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Buffer } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdLfT55xxWriteBlock({
   *     block: 1,
   *     data: Buffer.from('deadbeef', 'hex'),
   *     key: Buffer.from('20206666', 'hex'),
   *   })
   * })(vm.ultra)
   * ```
   */
  async cmdLfT55xxWriteBlock (this: ChameleonUltra, args: T55xxWriteBlockArgs): Promise<void> {
    const { block, data, key, page1 = false } = args
    const maxBlock = page1 ? 3 : 7
    if (!_.isSafeInteger(block) || block < 0 || block > maxBlock) throw new RangeError(`block must between 0 and ${maxBlock}`)
    bufIsLenOrFail(data, 4, 'data')
    if (!_.isNil(key)) bufIsLenOrFail(key, 4, 'key')
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.LF_T55XX_WRITE // cmd = 3016
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({
      cmd,
      data: Buffer.pack('!B4s?4s?', block, data, !_.isNil(key), key ?? Buffer.alloc(4), page1),
    })
    await readResp()
  }

  /**
   * Capture the raw ADC samples of LF field at 125 kHz (8 µs per sample). Each byte is an 8-bit ADC value.
   * @param timeoutMs - The capture duration in ms, between `1` and `10000`, default is `2000`.
   * @returns The raw ADC samples, up to 4000 bytes.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const samples = await ultra.cmdLfSniff(2000)
   *   console.log(samples.toString('hex'))
   * })(vm.ultra)
   * ```
   */
  async cmdLfSniff (this: ChameleonUltra, timeoutMs: number = 2000): Promise<Buffer> {
    if (!_.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10000) throw new RangeError('timeoutMs must between 1 and 10000')
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.LF_SNIFF // cmd = 3031
    const readResp = await this.$createReadRespFn({ cmd, timeout: READ_DEFAULT_TIMEOUT + timeoutMs })
    await this.$sendCmd({ cmd, data: Buffer.pack('!H', timeoutMs) })
    return (await readResp()).data
  }

  /** @hidden */
  async $lfWriteToT55xx (this: ChameleonUltra, cmd: Cmd, id: Buffer, newKey: Buffer, oldKeys: Buffer[]): Promise<void> {
    bufIsLenOrFail(newKey, 4, 'newKey')
    const bytesUsed = id.length + 4 // id + newKey
    if (oldKeys.length < 1 || oldKeys.length > calcUltraMaxItemSize(4, bytesUsed)) throw new TypeError(`Invalid oldKeys.length = ${oldKeys.length}`)
    for (let i = 0; i < oldKeys.length; i++) bufIsLenOrFail(oldKeys[i], 4, `oldKeys[${i}]`)
    await this.assureDeviceMode(DeviceMode.READER)
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.concat([id, newKey, ...oldKeys]) })
    await readResp()
  }
}
