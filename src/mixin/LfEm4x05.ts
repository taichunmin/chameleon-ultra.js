import { Buffer } from '@taichunmin/buffer'
import { bufIsLenOrFail, bufUnpackToClass } from '../helper'
import { Cmd, DeviceMode } from '../enums'
import { type Em4x05Tag } from '../types'
import { type ChameleonUltra } from '../ChameleonUltra'

/** Helpers of EM4x05/EM4x69 tag. */
export class LfEm4x05 implements Em4x05Tag {
  config: number
  uid: number
  uidHi: number
  isEm4x69: boolean

  constructor (config: number, uid: number, uidHi: number, isEm4x69: boolean) {
    ;[this.config, this.uid, this.uidHi, this.isEm4x69] = [config, uid, uidHi, isEm4x69]
  }

  static fromCmd3030 (buf: Buffer): LfEm4x05 {
    // the official CLI expects a trailing uid_block, which firmware does not send yet
    if (!Buffer.isBuffer(buf) || buf.length < 13) throw new TypeError('buf must be a Buffer with length of at least 13.')
    return bufUnpackToClass(buf.subarray(0, 13), '!III?', LfEm4x05)
  }
}

/** @hidden */
export class LfEm4x05Mixin {
  /**
   * Scan EM4x05 or EM4x69 tag.
   * @param pwd - The 4 bytes password for login, default is `00000000`. The current firmware ignores it.
   * @returns
   * - `config`: The configuration word in block 0.
   * - `uid`: The UID of EM4x05 tag.
   * - `uidHi`: The high 32 bits of EM4x69 UID, `0` for EM4x05.
   * - `isEm4x69`: Whether the tag is EM4x69 with 64 bits UID.
   * @group LF
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const tag = await ultra.cmdEm4x05Scan()
   *   console.log(tag)
   * })(vm.ultra)
   * ```
   */
  async cmdEm4x05Scan (this: ChameleonUltra, pwd: Buffer = Buffer.alloc(4)): Promise<Em4x05Tag> {
    bufIsLenOrFail(pwd, 4, 'pwd')
    await this.assureDeviceMode(DeviceMode.READER)
    const cmd = Cmd.EM4X05_SCAN // cmd = 3030
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: pwd })
    return LfEm4x05.fromCmd3030((await readResp()).data)
  }
}
