import { Buffer } from '@taichunmin/buffer'
import {
  beforeEach,
  describe,
  expect,
  test,
} from 'vitest'
import { ChameleonUltra } from '../ChameleonUltra'
import { FreqType, Slot, TagType } from '../enums'
import BufferMockAdapter from '../plugin/BufferMockAdapter'
import { testDecodersRejectInput } from '../testHelper'
import { SlotFreqIsEnable, SlotInfo } from './Slot'

describe('ChameleonUltra with BufferMockAdapter', () => {
  let ultra: ChameleonUltra
  let adapter: BufferMockAdapter

  beforeEach(async () => {
    ultra = new ChameleonUltra()
    adapter = new BufferMockAdapter()
    ultra.readDefaultTimeout = 100 // 100ms
    await ultra.use(adapter)
  })

  test('#cmdSlotChangeTagType()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03ec 0068 0000 a9 00', 'hex'))

    // act
    await ultra.cmdSlotChangeTagType(Slot.SLOT_1, TagType.MIFARE_1024)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 03ec 0000 0003 0e 0003e9 14', 'hex')])
  })

  test('#cmdSlotDeleteFreqName()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03fd 0068 0000 98 00', 'hex'))

    // act
    const actual = await ultra.cmdSlotDeleteFreqName(Slot.SLOT_1, FreqType.HF)

    // assert
    expect(actual).toEqual(true)
    expect(adapter.recv).toEqual([Buffer.from('11ef 03fd 0000 0002 fe 0002 fe', 'hex')])
  })

  test('#cmdSlotDeleteFreqName()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03fd 0070 0000 90 00', 'hex'))

    // act
    const actual = await ultra.cmdSlotDeleteFreqName(Slot.SLOT_1, FreqType.HF)

    // assert
    expect(actual).toEqual(false)
    expect(adapter.recv).toEqual([Buffer.from('11ef 03fd 0000 0002 fe 0002 fe', 'hex')])
  })

  test('#cmdSlotDeleteFreqType()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0400 0068 0000 94 00', 'hex'))

    // act
    await ultra.cmdSlotDeleteFreqType(Slot.SLOT_1, FreqType.HF)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0400 0000 0002 fa 0002 fe', 'hex')])
  })

  test('#cmdSlotGetActive()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03fa 0068 0001 9a 00 00', 'hex'))

    // act
    const actual = await ultra.cmdSlotGetActive()

    // assert
    expect(actual).toEqual(Slot.SLOT_1)
    expect(adapter.recv).toEqual([Buffer.from('11ef 03fa 0000 0000 03 00', 'hex')])
  })

  test('#cmdSlotGetFreqName()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03f0 0068 0005 a0 4d79546167 1e', 'hex'))

    // act
    const actual = await ultra.cmdSlotGetFreqName(Slot.SLOT_1, FreqType.HF)

    // assert
    expect(actual).toEqual('MyTag')
    expect(adapter.recv).toEqual([Buffer.from('11ef 03f0 0000 0002 0b 0002 fe', 'hex')])
  })

  test('#cmdSlotGetInfo()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03fb 0068 0020 7a 03e9006403e90000000000640000000000000000000000000000000000000000 60', 'hex'))

    // act
    const actual = await ultra.cmdSlotGetInfo()

    // assert
    expect(actual).toMatchObject([
      { hfTagType: TagType.MIFARE_1024, lfTagType: TagType.EM410X },
      { hfTagType: TagType.MIFARE_1024, lfTagType: TagType.UNDEFINED },
      { hfTagType: TagType.UNDEFINED, lfTagType: TagType.EM410X },
      { hfTagType: TagType.UNDEFINED, lfTagType: TagType.UNDEFINED },
      { hfTagType: TagType.UNDEFINED, lfTagType: TagType.UNDEFINED },
      { hfTagType: TagType.UNDEFINED, lfTagType: TagType.UNDEFINED },
      { hfTagType: TagType.UNDEFINED, lfTagType: TagType.UNDEFINED },
      { hfTagType: TagType.UNDEFINED, lfTagType: TagType.UNDEFINED },
    ])
    expect(adapter.recv).toEqual([Buffer.from('11ef 03fb 0000 0000 02 00', 'hex')])
  })

  test('#cmdSlotGetIsEnable()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03ff 0068 0010 86 01010100000100000000000000000000 fc', 'hex'))

    // act
    const actual = await ultra.cmdSlotGetIsEnable()

    // assert
    expect(actual).toMatchObject([
      { hf: true, lf: true },
      { hf: true, lf: false },
      { hf: false, lf: true },
      { hf: false, lf: false },
      { hf: false, lf: false },
      { hf: false, lf: false },
      { hf: false, lf: false },
      { hf: false, lf: false },
    ])
    expect(adapter.recv).toEqual([Buffer.from('11ef 03ff 0000 0000 fe 00', 'hex')])
  })

  test('#cmdSlotResetTagType()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03ed 0068 0000 a8 00', 'hex'))

    // act
    await ultra.cmdSlotResetTagType(Slot.SLOT_1, TagType.MIFARE_1024)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 03ed 0000 0003 0d 0003e9 14', 'hex')])
  })

  test('#cmdSlotSaveSettings()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03f1 0068 0000 a4 00', 'hex'))

    // act
    await ultra.cmdSlotSaveSettings()

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 03f1 0000 0000 0c 00', 'hex')])
  })

  test('#cmdSlotSetActive()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03eb 0068 0000 aa 00', 'hex'))

    // act
    await ultra.cmdSlotSetActive(Slot.SLOT_1)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 03eb 0000 0001 11 00 00', 'hex')])
  })

  test('#cmdSlotSetEnable()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03ee 0068 0000 a7 00', 'hex'))

    // act
    await ultra.cmdSlotSetEnable(Slot.SLOT_1, FreqType.HF, true)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 03ee 0000 0003 0c 000201 fd', 'hex')])
  })

  test('#cmdSlotSetFreqName()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03ef 0068 0000 a6 00', 'hex'))

    // act
    await ultra.cmdSlotSetFreqName(Slot.SLOT_1, FreqType.HF, 'My Tag')

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 03ef 0000 0008 06 00024d7920546167 fc', 'hex')])
  })
})

describe('decoder is not buffer', () => {
  const decoders = {
    'SlotInfo.fromCmd1019': SlotInfo.fromCmd1019,
    'SlotFreqIsEnable.fromCmd1023': SlotFreqIsEnable.fromCmd1023,
  }
  testDecodersRejectInput(decoders, 'not a buffer')
  testDecodersRejectInput(decoders, new Buffer(0))
})
