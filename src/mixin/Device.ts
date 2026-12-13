import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { bufIsLenOrFail, bufUnpackToClass, toUpperHex, versionCompare } from '../helper'
import {
  type AnimationMode,
  type BatteryCondition,
  type ButtonAction,
  type ButtonType,
  Cmd,
  DeviceMode,
  type DeviceModel,
  UltraResCode,
  isAnimationMode,
  isButtonAction,
  isButtonType,
  isDeviceMode,
} from '../enums'
import { type ChameleonUltra } from '../ChameleonUltra'
import { VERSION_SUPPORTED, UltraFrame } from './Core'

export class BatteryInfo {
  voltage: number
  level: number

  constructor (voltage: number, level: number) {
    ;[this.voltage, this.level] = [voltage, level]
  }

  static fromCmd1025 (buf: Buffer): BatteryInfo {
    bufIsLenOrFail(buf, 3, 'buf')
    return bufUnpackToClass(buf, '!HB', BatteryInfo)
  }
}

export class BatteryInfoEx {
  voltage: number
  level: number
  condition: BatteryCondition

  constructor (voltage: number, level: number, condition: BatteryCondition) {
    ;[this.voltage, this.level, this.condition] = [voltage, level, condition]
  }

  static fromCmd1043 (buf: Buffer): BatteryInfoEx {
    bufIsLenOrFail(buf, 4, 'buf')
    return bufUnpackToClass(buf, '!HBB', BatteryInfoEx)
  }
}

export class DeviceSettings {
  version: number // version of setting
  animation: AnimationMode
  buttonPressAction: ButtonAction[]
  buttonLongPressAction: ButtonAction[]
  blePairingMode: boolean
  blePairingKey: string

  constructor (
    version: number,
    animation: AnimationMode,
    btnPressA: ButtonAction,
    btnPressB: ButtonAction,
    btnLongPressA: ButtonAction,
    btnLongPressB: ButtonAction,
    blePairingMode: boolean,
    blePairingKey: Buffer | string,
  ) {
    this.version = version
    this.animation = animation
    this.buttonPressAction = [btnPressA, btnPressB]
    this.buttonLongPressAction = [btnLongPressA, btnLongPressB]
    this.blePairingMode = Boolean(blePairingMode)
    this.blePairingKey = blePairingKey.toString()
  }

  static fromCmd1034 (buf: Buffer): DeviceSettings {
    bufIsLenOrFail(buf, 13, 'buf')
    return bufUnpackToClass(buf, '!6B?6s', DeviceSettings)
  }
}

/** @hidden */
export class DeviceMixin {
  /**
   * Get current firmware version of device.
   * @returns Current firmware version of device.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdGetAppVersion()) // '1.0'
   * })(vm.ultra)
   * ```
   */
  async cmdGetAppVersion (this: ChameleonUltra): Promise<`${number}.${number}`> {
    const cmd = Cmd.GET_APP_VERSION // cmd = 1000
    const readResp = await this.$createReadRespFn<UltraFrame>({ cmd })
    await this.$sendCmd({ cmd })
    const { status, data } = await readResp()
    if (status === UltraResCode.HF_TAG_OK && data.readUInt16BE(0) === 0x0001) throw new Error('Unsupported protocol. Firmware update is required.')
    return `${data[0]}.${data[1]}`
  }

  /**
   * Change device mode to tag reader or tag emulator.
   * @param mode - The mode to be changed.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { DeviceMode } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdChangeDeviceMode(DeviceMode.TAG)
   * })(vm.ultra)
   * ```
   */
  async cmdChangeDeviceMode (this: ChameleonUltra, mode: DeviceMode): Promise<void> {
    if (!isDeviceMode(mode)) throw new TypeError('Invalid device mode')
    const cmd = Cmd.CHANGE_DEVICE_MODE // cmd = 1001
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!B', mode) })
    await readResp()
    this.$deviceMode = mode
  }

  /**
   * Get current mode of device.
   * @returns Current mode of device.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { DeviceMode } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const deviceMode = await ultra.cmdGetDeviceMode()
   *   console.log(DeviceMode[deviceMode]) // 'TAG'
   * })(vm.ultra)
   * ```
   */
  async cmdGetDeviceMode (this: ChameleonUltra): Promise<DeviceMode> {
    const cmd = Cmd.GET_DEVICE_MODE // cmd = 1002
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    const data = (await readResp()).data
    this.$deviceMode = data[0]
    return this.$deviceMode
  }

  /**
   * Automatically change the device mode to `mode` if the current device mode is not equal to `mode`.
   * @group Device
   */
  async assureDeviceMode (this: ChameleonUltra, mode: DeviceMode): Promise<void> {
    if (this.$deviceMode === mode) return
    await this.cmdChangeDeviceMode(mode)
  }

  /**
   * Get chipset id of device in hex format.
   * @returns Chipset id of device in hex format.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdGetDeviceChipId()) // 'db1c624228d9634c'
   * })(vm.ultra)
   * ```
   */
  async cmdGetDeviceChipId (this: ChameleonUltra): Promise<string> {
    const cmd = Cmd.GET_DEVICE_CHIP_ID // cmd = 1011
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    const data = (await readResp()).data
    return data.toString('hex')
  }

  /**
   * Get the ble address of device.
   * @returns The ble address of device.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdBleGetAddress()) // 'E8:B6:3D:04:B6:FE'
   * })(vm.ultra)
   * ```
   */
  async cmdBleGetAddress (this: ChameleonUltra): Promise<string> {
    const cmd = Cmd.GET_DEVICE_ADDRESS // cmd = 1012
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    const data = (await readResp()).data
    return (toUpperHex(data).match(/.{2}/g) ?? []).join(':')
  }

  /**
   * Save the settings of device to persistent storage.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdSaveSettings()
   * })(vm.ultra)
   * ```
   */
  async cmdSaveSettings (this: ChameleonUltra): Promise<void> {
    const cmd = Cmd.SAVE_SETTINGS // cmd = 1013
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    await readResp()
  }

  /**
   * Reset the settings of device to default values.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdResetSettings()
   * })(vm.ultra)
   * ```
   */
  async cmdResetSettings (this: ChameleonUltra): Promise<void> {
    const cmd = Cmd.RESET_SETTINGS // cmd = 1014
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    await readResp()
  }

  /**
   * Set the animation mode of device while wake-up and sleep.
   * @param mode - The animation mode to be set.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { AnimationMode } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdSetAnimationMode(AnimationMode.SHORT)
   * })(vm.ultra)
   * ```
   */
  async cmdSetAnimationMode (this: ChameleonUltra, mode: AnimationMode): Promise<void> {
    if (!isAnimationMode(mode)) throw new TypeError('Invalid mode')
    const cmd = Cmd.SET_ANIMATION_MODE // cmd = 1015
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!B', mode) })
    await readResp()
  }

  /**
   * Get the animation mode of device while wake-up and sleep.
   * @returns The animation mode of device.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { AnimationMode } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const mode = await ultra.cmdGetAnimationMode()
   *   console.log(AnimationMode[mode]) // 'FULL'
   * })(vm.ultra)
   * ```
   */
  async cmdGetAnimationMode (this: ChameleonUltra): Promise<AnimationMode> {
    const cmd = Cmd.GET_ANIMATION_MODE // cmd = 1016
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0]
  }

  /**
   * Get the git version of firmware. The returned string is the output of `git describe --abbrev=7 --dirty --always --tags --match "v*.*"`. Depending on the status of repo, the string can be:
   * - a short tag, e.g. `v2.0.0` if the firmware is built from the tagged commit
   * - a longer tag indicating how many commits far from the latest tag and 7 nibbles of its commit hash, prepended with g, e.g. 5 commits away from v2.0.0: `v2.0.0-5-g617d6d0`
   * - a long tag finishing with `-dirty` if the local repo contains changes not yet committed, e.g. `v2.0.0-5-g617d6d0-dirty`
   * @returns The git version of firmware.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdGetGitVersion()) // 'v2.0.0-209-gc68ea99'
   * })(vm.ultra)
   * ```
   */
  async cmdGetGitVersion (this: ChameleonUltra): Promise<string> {
    const cmd = Cmd.GET_GIT_VERSION // cmd = 1017
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data.toString('utf8')
  }

  /**
   * Permanently wipes Chameleon to factory settings. This will delete all your slot data and custom settings. There's no going back.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdWipeFds()
   * })(vm.ultra)
   * ```
   */
  async cmdWipeFds (this: ChameleonUltra): Promise<void> {
    const cmd = Cmd.WIPE_FDS // cmd = 1020
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    await readResp()
  }

  /**
   * Get the battery info of device.
   * @returns The battery info of device.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const battery = await ultra.cmdGetBatteryInfo()
   *   console.log(JSON.stringify(battery)) // { "voltage": 4192, "level": 99 }
   * })(vm.ultra)
   * ```
   */
  async cmdGetBatteryInfo (this: ChameleonUltra): Promise<{
    voltage: number
    level: number
  }> {
    const cmd = Cmd.GET_BATTERY_INFO // cmd = 1025
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return BatteryInfo.fromCmd1025((await readResp()).data)
  }

  /**
   * Get the button press action of specified button.
   * @param btn - The button to be get.
   * @returns The button press action of specified button.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { ButtonAction, ButtonType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const btnAction = await ultra.cmdGetButtonPressAction(ButtonType.BUTTON_A)
   *   console.log(ButtonAction[btnAction]) // 'CYCLE_SLOT_INC'
   * })(vm.ultra)
   * ```
   */
  async cmdGetButtonPressAction (this: ChameleonUltra, btn: ButtonType): Promise<ButtonAction> {
    if (!isButtonType(btn)) throw new TypeError('Invalid btn')
    const cmd = Cmd.GET_BUTTON_PRESS_CONFIG // cmd = 1026
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!B', btn) })
    return (await readResp()).data[0]
  }

  /**
   * Set the button press action of specified button.
   * @param btn - The button to be set.
   * @param action - The button press action to be set.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { ButtonAction, ButtonType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdSetButtonPressAction(ButtonType.BUTTON_A, ButtonAction.CYCLE_SLOT_INC)
   * })(vm.ultra)
   * ```
   */
  async cmdSetButtonPressAction (this: ChameleonUltra, btn: ButtonType, action: ButtonAction): Promise<void> {
    if (!isButtonType(btn)) throw new TypeError('Invalid btn')
    if (!isButtonAction(action)) throw new TypeError('Invalid action')
    const cmd = Cmd.SET_BUTTON_PRESS_CONFIG // cmd = 1027
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!BB', btn, action) })
    await readResp()
  }

  /**
   * Get the button long press action of specified button.
   * @param btn - The button to be get.
   * @returns The button long press action of specified button.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { ButtonAction, ButtonType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const btnAction = await ultra.cmdGetButtonLongPressAction(ButtonType.BUTTON_A)
   *   console.log(ButtonAction[btnAction]) // 'CLONE_IC_UID'
   * })(vm.ultra)
   * ```
   */
  async cmdGetButtonLongPressAction (this: ChameleonUltra, btn: ButtonType): Promise<ButtonAction> {
    if (!isButtonType(btn)) throw new TypeError('Invalid btn')
    const cmd = Cmd.GET_LONG_BUTTON_PRESS_CONFIG // cmd = 1028
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!B', btn) })
    return (await readResp()).data[0]
  }

  /**
   * Set the button long press action of specified button.
   * @param btn - The button to be set.
   * @param action - The button long press action to be set.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { ButtonAction, ButtonType } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   await ultra.cmdSetButtonLongPressAction(ButtonType.BUTTON_A, ButtonAction.CYCLE_SLOT_INC)
   * })(vm.ultra)
   * ```
   */
  async cmdSetButtonLongPressAction (this: ChameleonUltra, btn: ButtonType, action: ButtonAction): Promise<void> {
    if (!isButtonType(btn)) throw new TypeError('Invalid btn')
    if (!isButtonAction(action)) throw new TypeError('Invalid action')
    const cmd = Cmd.SET_LONG_BUTTON_PRESS_CONFIG // cmd = 1029
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!BB', btn, action) })
    await readResp()
  }

  /**
   * Set the ble pairing key of device.
   * @param key - The new ble pairing key.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdBleSetPairingKey('123456')
   * })(vm.ultra)
   * ```
   */
  async cmdBleSetPairingKey (this: ChameleonUltra, key: string): Promise<void> {
    if (!_.isString(key) || !/^\d{6}$/.test(key)) throw new TypeError('Invalid key, must be 6 digits')
    const cmd = Cmd.SET_BLE_PAIRING_KEY // cmd = 1030
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.from(key) })
    await readResp()
  }

  /**
   * Get current ble pairing key of device.
   * @returns The ble pairing key.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdBleGetPairingKey()) // '123456'
   * })(vm.ultra)
   * ```
   */
  async cmdBleGetPairingKey (this: ChameleonUltra): Promise<string> {
    const cmd = Cmd.GET_BLE_PAIRING_KEY // cmd = 1031
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data.toString('utf8')
  }

  /**
   * Delete all ble bindings.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdBleDeleteAllBonds()
   * })(vm.ultra)
   * ```
   */
  async cmdBleDeleteAllBonds (this: ChameleonUltra): Promise<void> {
    const cmd = Cmd.DELETE_ALL_BLE_BONDS // cmd = 1032
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    await readResp()
  }

  /**
   * Get the device is ChameleonUltra or ChameleonLite.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { DeviceModel } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const model = await ultra.cmdGetDeviceModel()
   *   console.log(DeviceModel[model]) // 'ULTRA'
   * })(vm.ultra)
   * ```
   */
  async cmdGetDeviceModel (this: ChameleonUltra): Promise<DeviceModel> {
    const cmd = Cmd.GET_DEVICE_MODEL // cmd = 1033
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0]
  }

  /**
   * Get the settings of device.
   * @returns The settings of device.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const settings = await ultra.cmdGetDeviceSettings()
   *   console.log(JSON.stringify(settings))
   *   /**
   *    * {
   *    *   "version": 5,
   *    *   "animation": 0,
   *    *   "buttonPressAction": [1, 2],
   *    *   "buttonLongPressAction": [3, 3],
   *    *   "blePairingMode": false,
   *    *   "blePairingKey": "123456"
   *    * }
   *    *\/
   * })(vm.ultra)
   * ```
   */
  async cmdGetDeviceSettings (this: ChameleonUltra): Promise<{
    version: number
    animation: AnimationMode
    buttonPressAction: ButtonAction[]
    buttonLongPressAction: ButtonAction[]
    blePairingMode: boolean
    blePairingKey: string
  }> {
    const cmd = Cmd.GET_DEVICE_SETTINGS // cmd = 1034
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return DeviceSettings.fromCmd1034((await readResp()).data)
  }

  /**
   * Get the cmds supported by device.
   * @returns The cmds supported by device.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const cmds = await ultra.cmdGetSupportedCmds()
   *   console.log(cmds.size) // 67
   * })(vm.ultra)
   * ```
   */
  async cmdGetSupportedCmds (this: ChameleonUltra): Promise<Set<Cmd>> {
    const cmd = Cmd.GET_DEVICE_CAPABILITIES // cmd = 1035
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    const data = (await readResp()).data
    const cmds = new Set<Cmd>()
    for (let i = 0; i < data.length; i += 2) cmds.add(data.readUInt16BE(i))
    return cmds
  }

  /**
   * To check if the specified cmd is supported by device.
   * @returns `true` if the specified cmd is supported by device, otherwise return `false`.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { Cmd } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   console.log(await ultra.isCmdSupported(Cmd.GET_APP_VERSION)) // true
   * })(vm.ultra)
   * ```
   */
  async isCmdSupported (this: ChameleonUltra, cmd: Cmd): Promise<boolean> {
    if (this.$supportedCmds.size === 0) this.$supportedCmds = await this.cmdGetSupportedCmds()
    return this.$supportedCmds.has(cmd)
  }

  /**
   * Get the ble pairing mode of device.
   * @returns `true` if pairing is required to connect to device, otherwise return `false`.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdBleGetPairingMode()) // false
   * })(vm.ultra)
   * ```
   */
  async cmdBleGetPairingMode (this: ChameleonUltra): Promise<boolean> {
    const cmd = Cmd.GET_BLE_PAIRING_ENABLE // cmd = 1036
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0] === 1
  }

  /**
   * Set if the ble pairing is required when connecting to device.
   * @param enable - `true` to enable pairing mode, `false` to disable pairing mode.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdBleSetPairingMode(false)
   * })(vm.ultra)
   * ```
   */
  async cmdBleSetPairingMode (this: ChameleonUltra, enable: boolean | number): Promise<void> {
    if (_.isNil(enable)) throw new TypeError('enable is required')
    const cmd = Cmd.SET_BLE_PAIRING_ENABLE // cmd = 1037
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!?', enable) })
    await readResp()
  }

  /**
   * Get the sleep timeout of device, which is how long the device stays awake after being woken by a button press.
   * @returns The sleep timeout in seconds.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdGetSleepTimeout()) // 8
   * })(vm.ultra)
   * ```
   */
  async cmdGetSleepTimeout (this: ChameleonUltra): Promise<number> {
    const cmd = Cmd.GET_SLEEP_TIMEOUT // cmd = 1039
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data[0]
  }

  /**
   * Set the sleep timeout of device, which is how long the device stays awake after being woken by a button press. The valid range is decided by firmware, an out-of-range value will be rejected by firmware.
   * @param seconds - The sleep timeout in seconds.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdSetSleepTimeout(8)
   * })(vm.ultra)
   * ```
   */
  async cmdSetSleepTimeout (this: ChameleonUltra, seconds: number): Promise<void> {
    if (!_.isSafeInteger(seconds) || seconds < 0 || seconds > 0xFF) throw new TypeError('Invalid seconds')
    const cmd = Cmd.SET_SLEEP_TIMEOUT // cmd = 1040
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!B', seconds) })
    await readResp()
  }

  /**
   * Get the long press threshold of device buttons, which is how long a button must be held to count as a long press.
   * @returns The long press threshold in milliseconds.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   console.log(await ultra.cmdGetButtonLongPressThreshold()) // 1000
   * })(vm.ultra)
   * ```
   */
  async cmdGetButtonLongPressThreshold (this: ChameleonUltra): Promise<number> {
    const cmd = Cmd.GET_LONG_PRESS_THRESHOLD // cmd = 1041
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return (await readResp()).data.readUInt16BE(0)
  }

  /**
   * Set the long press threshold of device buttons, which is how long a button must be held to count as a long press. The valid range is decided by firmware, an out-of-range value may be adjusted by firmware.
   * @param ms - The long press threshold in milliseconds.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   await ultra.cmdSetButtonLongPressThreshold(1000)
   * })(vm.ultra)
   * ```
   */
  async cmdSetButtonLongPressThreshold (this: ChameleonUltra, ms: number): Promise<void> {
    if (!_.isSafeInteger(ms) || ms < 0 || ms > 0xFFFF) throw new TypeError('Invalid ms')
    const cmd = Cmd.SET_LONG_PRESS_THRESHOLD // cmd = 1042
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd, data: Buffer.pack('!H', ms) })
    await readResp()
  }

  /**
   * Get the battery info of device, including the battery condition.
   * @returns The battery info of device.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   const { BatteryCondition } = await import('https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0/+esm')
   *   const battery = await ultra.cmdGetBatteryInfoEx()
   *   console.log(JSON.stringify(battery)) // { "voltage": 4180, "level": 97, "condition": 4 }
   *   console.log(BatteryCondition[battery.condition]) // 'EXCELLENT'
   * })(vm.ultra)
   * ```
   */
  async cmdGetBatteryInfoEx (this: ChameleonUltra): Promise<{
    voltage: number
    level: number
    condition: BatteryCondition
  }> {
    const cmd = Cmd.GET_BATTERY_INFO_EX // cmd = 1043
    const readResp = await this.$createReadRespFn({ cmd })
    await this.$sendCmd({ cmd })
    return BatteryInfoEx.fromCmd1043((await readResp()).data)
  }

  /**
   * Check if the firmware version is supported by SDK.
   * @returns `true` if the firmware version is supported, `false` otherwise.
   * @group Device
   * @example
   * ```js
   * // you can run in DevTools of https://taichunmin.idv.tw/chameleon-ultra.js/test.html
   * await (async ultra => {
   *   if (await ultra.isSupportedAppVersion()) throw new Error('Firmware version is not supported. Please update the firmware.')
   * })(vm.ultra)
   * ```
   */
  async isSupportedAppVersion (this: ChameleonUltra): Promise<boolean> {
    const { gte, lt } = VERSION_SUPPORTED
    const version = await this.cmdGetAppVersion()
    return versionCompare(version, gte) >= 0 && versionCompare(version, lt) < 0
  }
}
