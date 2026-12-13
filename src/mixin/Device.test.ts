import { Buffer } from '@taichunmin/buffer'
import {
  beforeEach,
  describe,
  expect,
  test,
} from 'vitest'
import { ChameleonUltra } from '../ChameleonUltra'
import {
  AnimationMode,
  BatteryCondition,
  ButtonAction,
  ButtonType,
  DeviceMode,
  DeviceModel,
} from '../enums'
import BufferMockAdapter from '../plugin/BufferMockAdapter'
import { testDecodersRejectInput } from '../testHelper'
import { BatteryInfo, DeviceSettings } from './Device'

describe('ChameleonUltra with BufferMockAdapter', () => {
  let ultra: ChameleonUltra
  let adapter: BufferMockAdapter

  beforeEach(async () => {
    ultra = new ChameleonUltra()
    adapter = new BufferMockAdapter()
    ultra.readDefaultTimeout = 100 // 100ms
    await ultra.use(adapter)
  })

  test('#cmdBleDeleteAllBonds()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0408 0068 0000 8c 00', 'hex'))

    // act
    await ultra.cmdBleDeleteAllBonds()

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0408 0000 0000 f4 00', 'hex')])
  })

  test('#cmdBleGetAddress()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03f4 0068 0006 9b d9cbc1d2b25f b8', 'hex'))

    // act
    const actual = await ultra.cmdBleGetAddress()

    // assert
    expect(actual).toEqual('D9:CB:C1:D2:B2:5F')
    expect(adapter.recv).toEqual([Buffer.from('11ef 03f4 0000 0000 09 00', 'hex')])
  })

  test('#cmdBleGetPairingKey()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0407 0068 0006 87 313233343536 cb', 'hex'))

    // act
    const actual = await ultra.cmdBleGetPairingKey()

    // assert
    expect(actual).toEqual('123456')
    expect(adapter.recv).toEqual([Buffer.from('11ef 0407 0000 0000 f5 00', 'hex')])
  })

  test('#cmdBleGetPairingMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 040c 0068 0001 87 00 00', 'hex'))

    // act
    const actual = await ultra.cmdBleGetPairingMode()

    // assert
    expect(actual).toEqual(false)
    expect(adapter.recv).toEqual([Buffer.from('11ef 040c 0000 0000 f0 00', 'hex')])
  })

  test('#cmdBleSetPairingKey()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0406 0068 0000 8e 00', 'hex'))

    // act
    await ultra.cmdBleSetPairingKey('123456')

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0406 0000 0006 f0 313233343536 cb', 'hex')])
  })

  test('#cmdBleSetPairingMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 040d 0068 0000 87 00', 'hex'))

    // act
    await ultra.cmdBleSetPairingMode(false)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 040d 0000 0001 ee 00 00', 'hex')])
  })

  test('#cmdChangeDeviceMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex'))

    // act
    await ultra.cmdChangeDeviceMode(DeviceMode.TAG)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 03e9 0000 0001 13 00 00', 'hex')])
  })

  test('#cmdGetAnimationMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03f8 0068 0001 9c 00 00', 'hex'))

    // act
    const actual = await ultra.cmdGetAnimationMode()

    // assert
    expect(actual).toEqual(AnimationMode.FULL)
    expect(adapter.recv).toEqual([Buffer.from('11ef 03f8 0000 0000 05 00', 'hex')])
  })

  test('#cmdGetAppVersion()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e8 0068 0002 ab 0200 fe', 'hex'))

    // act
    const actual = await ultra.cmdGetAppVersion()

    // assert
    expect(actual).toEqual('2.0')
    expect(adapter.recv).toEqual([Buffer.from('11ef 03e8 0000 0000 15 00', 'hex')])
  })

  test('#isSupportedAppVersion()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e8 0068 0002 ab 0200 fe', 'hex'))

    // act
    const actual = await ultra.isSupportedAppVersion()

    // assert
    expect(actual).toEqual(true)
    expect(adapter.recv).toEqual([Buffer.from('11ef 03e8 0000 0000 15 00', 'hex')])
  })

  test('#cmdGetBatteryInfo()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0401 0068 0003 90 105461 3b', 'hex'))

    // act
    const actual = await ultra.cmdGetBatteryInfo()

    // assert
    expect(actual).toEqual({ level: 97, voltage: 4180 })
    expect(adapter.recv).toEqual([Buffer.from('11ef 0401 0000 0000 fb 00', 'hex')])
  })

  test('#cmdGetBatteryInfoEx()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0413 0068 0004 7d 10546104 37', 'hex'))

    // act
    const actual = await ultra.cmdGetBatteryInfoEx()

    // assert
    expect(actual).toEqual({ level: 97, voltage: 4180, condition: BatteryCondition.EXCELLENT })
    expect(adapter.recv).toEqual([Buffer.from('11ef 0413 0000 0000 e9 00', 'hex')])
  })

  test('#cmdGetButtonLongPressAction()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0404 0068 0001 8f 03 fd', 'hex'))

    // act
    const actual = await ultra.cmdGetButtonLongPressAction(ButtonType.BUTTON_A)

    // assert
    expect(actual).toEqual(ButtonAction.CLONE_IC_UID)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0404 0000 0001 f7 41 bf', 'hex')])
  })

  test('#cmdGetButtonLongPressThreshold()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0411 0068 0002 81 03e8 15', 'hex'))

    // act
    const actual = await ultra.cmdGetButtonLongPressThreshold()

    // assert
    expect(actual).toEqual(1000)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0411 0000 0000 eb 00', 'hex')])
  })

  test('#cmdGetButtonPressAction()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0402 0068 0001 91 01 ff', 'hex'))

    // act
    const actual = await ultra.cmdGetButtonPressAction(ButtonType.BUTTON_A)

    // assert
    expect(actual).toEqual(ButtonAction.CYCLE_SLOT_INC)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0402 0000 0001 f9 41 bf', 'hex')])
  })

  test('#cmdGetDeviceChipId()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03f3 0068 0008 9a bbef76355a6a2068 5f', 'hex'))

    // act
    const actual = await ultra.cmdGetDeviceChipId()

    // assert
    expect(actual).toEqual('bbef76355a6a2068')
    expect(adapter.recv).toEqual([Buffer.from('11ef 03f3 0000 0000 0a 00', 'hex')])
  })

  test('#cmdGetDeviceMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03ea 0068 0001 aa 00 00', 'hex'))

    // act
    const actual = await ultra.cmdGetDeviceMode()

    // assert
    expect(actual).toEqual(DeviceMode.TAG)
    expect(adapter.recv).toEqual([Buffer.from('11ef 03ea 0000 0000 13 00', 'hex')])
  })

  test('#cmdGetDeviceModel()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0409 0068 0001 8a 00 00', 'hex'))

    // act
    const actual = await ultra.cmdGetDeviceModel()

    // assert
    expect(actual).toEqual(DeviceModel.ULTRA)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0409 0000 0000 f3 00', 'hex')])
  })

  test('#cmdGetDeviceSettings()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 040a 0068 000d 7d 05000102030400313233343536 bc', 'hex'))

    // act
    const actual = await ultra.cmdGetDeviceSettings()

    // assert
    expect(actual).toEqual({
      animation: AnimationMode.FULL,
      blePairingKey: '123456',
      blePairingMode: false,
      buttonLongPressAction: [ButtonAction.CLONE_IC_UID, ButtonAction.BATTERY],
      buttonPressAction: [ButtonAction.CYCLE_SLOT_INC, ButtonAction.CYCLE_SLOT_DEC],
      version: 5,
    })
    expect(adapter.recv).toEqual([Buffer.from('11ef 040a 0000 0000 f2 00', 'hex')])
  })

  test('#cmdGetGitVersion()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03f9 0068 0013 89 76322e302e302d3132322d6737666462333538 43', 'hex'))

    // act
    const actual = await ultra.cmdGetGitVersion()

    // assert
    expect(actual).toEqual('v2.0.0-122-g7fdb358')
    expect(adapter.recv).toEqual([Buffer.from('11ef 03f9 0000 0000 04 00', 'hex')])
  })

  test('#cmdGetSleepTimeout()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 040f 0068 0001 84 08 f8', 'hex'))

    // act
    const actual = await ultra.cmdGetSleepTimeout()

    // assert
    expect(actual).toEqual(8)
    expect(adapter.recv).toEqual([Buffer.from('11ef 040f 0000 0000 ed 00', 'hex')])
  })

  test('#cmdGetSupportedCmds()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 040b 0068 008c fd 03e803e903ea03eb03ec03ed03ee03ef03f003f103f203f303f403f503f603f703f803f903fa03fb03fc03fd03ff0400040104020403040404050407040604080409040a040b040c040d07d007d107d207d307d407d507d607d707d807d907da07db0bb80bb90fa00fa10fa40fa50fa60fa70fa80fa90faa0fab0fac0fad0fae0faf0fb00fb10fb213881389 f9', 'hex'))

    // act
    const actual = await ultra.cmdGetSupportedCmds()

    // assert
    expect(actual).toEqual(new Set([1000, 1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008, 1009, 1010, 1011, 1012, 1013, 1014, 1015, 1016, 1017, 1018, 1019, 1020, 1021, 1023, 1024, 1025, 1026, 1027, 1028, 1029, 1031, 1030, 1032, 1033, 1034, 1035, 1036, 1037, 2000, 2001, 2002, 2003, 2004, 2005, 2006, 2007, 2008, 2009, 2010, 2011, 3000, 3001, 4000, 4001, 4004, 4005, 4006, 4007, 4008, 4009, 4010, 4011, 4012, 4013, 4014, 4015, 4016, 4017, 4018, 5000, 5001]))
    expect(adapter.recv).toEqual([Buffer.from('11ef 040b 0000 0000 f1 00', 'hex')])
  })

  test('#cmdResetSettings()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03f6 0068 0000 9f 00', 'hex'))

    // act
    await ultra.cmdResetSettings()

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 03f6 0000 0000 07 00', 'hex')])
  })

  test('#cmdSaveSettings()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03f5 0068 0000 a0 00', 'hex'))

    // act
    await ultra.cmdSaveSettings()

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 03f5 0000 0000 08 00', 'hex')])
  })

  test('#cmdSetAnimationMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03f7 0068 0000 9e 00', 'hex'))

    // act
    await ultra.cmdSetAnimationMode(AnimationMode.FULL)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 03f7 0000 0001 05 00 00', 'hex')])
  })

  test('#cmdSetButtonLongPressAction()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0405 0068 0000 8f 00', 'hex'))

    // act
    await ultra.cmdSetButtonLongPressAction(ButtonType.BUTTON_A, ButtonAction.CLONE_IC_UID)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0405 0000 0002 f5 4103 bc', 'hex')])
  })

  test('#cmdSetButtonLongPressThreshold()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0412 0068 0000 82 00', 'hex'))

    // act
    await ultra.cmdSetButtonLongPressThreshold(1000)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0412 0000 0002 e8 03e8 15', 'hex')])
  })

  test('#cmdSetButtonLongPressThreshold() should throw on invalid value', async () => {
    await expect(ultra.cmdSetButtonLongPressThreshold(-1)).rejects.toThrow(TypeError)
    await expect(ultra.cmdSetButtonLongPressThreshold(0x10000)).rejects.toThrow(TypeError)
    await expect(ultra.cmdSetButtonLongPressThreshold(1.5)).rejects.toThrow(TypeError)
    expect(adapter.recv).toEqual([])
  })

  test('#cmdSetButtonPressAction()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0403 0068 0000 91 00', 'hex'))

    // act
    await ultra.cmdSetButtonPressAction(ButtonType.BUTTON_A, ButtonAction.CYCLE_SLOT_INC)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0403 0000 0002 f7 4101 be', 'hex')])
  })

  test('#cmdSetSleepTimeout()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0410 0068 0000 84 00', 'hex'))

    // act
    await ultra.cmdSetSleepTimeout(8)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0410 0000 0001 eb 08 f8', 'hex')])
  })

  test('#cmdSetSleepTimeout() should throw on invalid value', async () => {
    await expect(ultra.cmdSetSleepTimeout(-1)).rejects.toThrow(TypeError)
    await expect(ultra.cmdSetSleepTimeout(0x100)).rejects.toThrow(TypeError)
    await expect(ultra.cmdSetSleepTimeout(1.5)).rejects.toThrow(TypeError)
    expect(adapter.recv).toEqual([])
  })

  test('#cmdWipeFds()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03fc 0068 0000 99 00', 'hex'))

    // act
    await ultra.cmdWipeFds()

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 03fc 0000 0000 01 00', 'hex')])
  })
})

describe('decoder is not buffer', () => {
  const decoders = {
    'BatteryInfo.fromCmd1025': BatteryInfo.fromCmd1025,
    'DeviceSettings.fromCmd1034': DeviceSettings.fromCmd1034,
  }
  testDecodersRejectInput(decoders, 'not a buffer')
  testDecodersRejectInput(decoders, new Buffer(0))
})
