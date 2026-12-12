import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { calcUltraMaxItemSize, ChameleonUltra } from './ChameleonUltra'
import { EmvDump, EmvTlv } from './Emv'
import {
  AnimationMode,
  BatteryCondition,
  ButtonAction,
  ButtonType,
  DarksideStatus,
  DeviceMode,
  DeviceModel,
  FreqType,
  HidProxFormat,
  Mf1EmuWriteMode,
  Mf1KeyType,
  Mf1PrngType,
  Mf1VblockOperator,
  Slot,
  TagType,
} from './enums'
import BufferMockAdapter from './plugin/BufferMockAdapter'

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

  describe('LF reader/emulator cmds', () => {
    const MODE_RESP = '11ef 03e9 0068 0000 ac 00'
    const MODE_REQ = '11ef 03e9 0000 0001 13 01 ff'
    // raw computed by a Python port of firmware ioprox_encode_params_to_data
    const ioProx = { ver: 0x00, fc: 0x01, cn: 0x0203, raw: Buffer.from('0078406010281c27', 'hex') }
    const newKey = Buffer.from('20206666', 'hex')
    const oldKeys = [Buffer.from('51243648', 'hex')]

    test('#cmdHidProxScan() sends auto format and accepts 16 bytes', async () => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bba 0040 0010 eb 01000000760000000643000000000000 40', 'hex'))
      const actual = await ultra.cmdHidProxScan()
      expect(actual).toMatchObject({ format: HidProxFormat.H10301, fc: 118, cn: 1603, il: 0, oem: 0 })
      expect(adapter.recv).toEqual([
        Buffer.from(MODE_REQ, 'hex'),
        Buffer.from('11ef 0bba 0000 0001 3a 00 00', 'hex'),
      ])
    })

    test('#cmdHidProxScan() sends the given format', async () => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bba 0040 0010 eb 02000000760000000643000000000000 3f', 'hex'))
      const actual = await ultra.cmdHidProxScan(HidProxFormat.IND26)
      expect(actual).toMatchObject({ format: HidProxFormat.IND26, fc: 118, cn: 1603 })
      expect(adapter.recv).toEqual([
        Buffer.from(MODE_REQ, 'hex'),
        Buffer.from('11ef 0bba 0000 0001 3a 02 fe', 'hex'),
      ])
    })

    test('#cmdHidProxWriteToT55xx() and #cmdHidProxSetEmu() throw on invalid tag', async () => {
      for (const tag of [undefined, null, {}, { cn: '1603' }, { cn: 1.5 }, { cn: 1, fc: 'a' }, { cn: 1, il: null }, { cn: 1, oem: 1.5 }, Buffer.alloc(13)]) {
        await expect(ultra.cmdHidProxWriteToT55xx(tag as any, newKey, oldKeys)).rejects.toThrow(TypeError)
        await expect(ultra.cmdHidProxSetEmu(tag as any)).rejects.toThrow(TypeError)
      }
      expect(adapter.recv).toEqual([])
    })

    test('#cmdHidProxSetEmu() throws on field out of range of unknown format', async () => {
      for (const tag of [{ cn: -1 }, { cn: 0x10000000000 }, { cn: 1, fc: 0x100000000 }, { cn: 1, il: 0x100 }, { cn: 1, oem: 0x10000 }]) {
        await expect(ultra.cmdHidProxSetEmu({ format: 99 as HidProxFormat, ...tag })).rejects.toThrow(RangeError)
      }
      expect(adapter.recv).toEqual([])
    })

    test('LF write to T55xx throws on invalid id', async () => {
      for (const id of [undefined, null, {}, 'deadbeef', Buffer.alloc(0), Buffer.alloc(7)] as any[]) {
        await expect(ultra.cmdEm410xWriteToT55xx(id, newKey, oldKeys)).rejects.toThrow(TypeError)
        await expect(ultra.cmdEm410xElectraWriteToT55xx(id, newKey, oldKeys)).rejects.toThrow(TypeError)
        await expect(ultra.cmdVikingWriteToT55xx(id, newKey, oldKeys)).rejects.toThrow(TypeError)
        await expect(ultra.cmdIdteckWriteToT55xx(id, newKey, oldKeys)).rejects.toThrow(TypeError)
        await expect(ultra.cmdPacWriteToT55xx(id, newKey, oldKeys)).rejects.toThrow(TypeError)
        await expect(ultra.cmdJablotronWriteToT55xx(id, newKey, oldKeys)).rejects.toThrow(TypeError)
      }
      expect(adapter.recv).toEqual([])
    })

    test('#cmdHidProxScan() rejects on LF_TAG_NO_FOUND', async () => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bba 0041 0000 fa 00', 'hex'))
      await expect(ultra.cmdHidProxScan()).rejects.toThrow('LF tag not found')
    })

    test('#cmdHidProxScan() rejects on unknown status', async () => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bba 0043 0000 f8 00', 'hex'))
      await expect(ultra.cmdHidProxScan()).rejects.toThrow('Unknown status code: 67')
    })

    test('#cmdIoProxScan()', async () => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bc2 0040 0010 e3 00010203001122334455667700000000 1e', 'hex'))
      const actual = await ultra.cmdIoProxScan()
      expect(actual).toMatchObject({ ver: 0, fc: 1, cn: 0x0203, raw: Buffer.from('0011223344556677', 'hex') })
      expect(adapter.recv).toEqual([
        Buffer.from(MODE_REQ, 'hex'),
        Buffer.from('11ef 0bc2 0000 0001 32 00 00', 'hex'),
      ])
    })

    test('#cmdIoProxWriteToT55xx() encodes ioProx Fields', async () => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bc3 0040 0000 f2 00', 'hex'))
      await ultra.cmdIoProxWriteToT55xx({ ver: 0, fc: 1, cn: 0x0203 }, newKey, oldKeys)
      expect(adapter.recv).toEqual([
        Buffer.from(MODE_REQ, 'hex'),
        Buffer.from('11ef 0bc3 0000 0018 1a 000102030078406010281c27000000002020666651243648 68', 'hex'),
      ])
    })

    test('#cmdIoProxWriteToT55xx() sends Raw Frame as is', async () => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bc3 0040 0000 f2 00', 'hex'))
      await ultra.cmdIoProxWriteToT55xx(Buffer.from('0078406010281c26', 'hex'), newKey, oldKeys) // not canonical
      expect(adapter.recv[1]).toEqual(Buffer.from('11ef 0bc3 0000 0018 1a 000102030078406010281c26000000002020666651243648 69', 'hex'))
    })

    test('#cmdIoProxWriteToT55xx() ignores raw of object', async () => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bc3 0040 0000 f2 00', 'hex'))
      const tag = { ...ioProx, raw: Buffer.from('0078406010281c26', 'hex') }
      await ultra.cmdIoProxWriteToT55xx(tag, newKey, oldKeys)
      expect(adapter.recv[1]).toEqual(Buffer.from('11ef 0bc3 0000 0018 1a 000102030078406010281c27000000002020666651243648 68', 'hex'))
    })

    test('#cmdIoProxWriteToT55xx() throws on invalid tag', async () => {
      for (const tag of [undefined, null, {}, { cn: 3 }, { raw: ioProx.raw }, Buffer.alloc(7)]) {
        await expect(ultra.cmdIoProxWriteToT55xx(tag as any, newKey, oldKeys)).rejects.toThrow(TypeError)
      }
    })

    test('#cmdIoProxDecodeRaw()', async () => {
      adapter.send.push(Buffer.from('11ef 0bc4 0068 0010 b9 00010203001122334455667700000000 1e', 'hex'))
      const actual = await ultra.cmdIoProxDecodeRaw(Buffer.from('0011223344556677', 'hex'))
      expect(actual).toMatchObject({ ver: 0, fc: 1, cn: 0x0203 })
      expect(adapter.recv).toEqual([Buffer.from('11ef 0bc4 0000 0008 29 0011223344556677 24', 'hex')])
    })

    test('#cmdIoProxDecodeRaw() rejects on CMD_ERR', async () => {
      adapter.send.push(Buffer.from('11ef 0bc4 0075 0000 bc 00', 'hex'))
      await expect(ultra.cmdIoProxDecodeRaw(Buffer.alloc(8))).rejects.toThrow('Cmd execution failed')
    })

    test('#cmdIoProxComposeId()', async () => {
      adapter.send.push(Buffer.from('11ef 0bc5 0068 0010 b8 0102030300781234567890ab00000000 30', 'hex'))
      const actual = await ultra.cmdIoProxComposeId({ ver: 1, fc: 2, cn: 3 })
      expect(actual).toMatchObject({ ver: 1, fc: 2, cn: 0x0303 })
      expect(adapter.recv).toEqual([Buffer.from('11ef 0bc5 0000 0004 2c 01020003 fa', 'hex')])
    })

    test('#cmdIoProxComposeId() throws on invalid cn', async () => {
      await expect(ultra.cmdIoProxComposeId({ ver: 1, fc: 2, cn: 0x10000 })).rejects.toThrow(RangeError)
    })

    test('#cmdPacScan()', async () => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bc6 0040 0008 e7 4341524430303031 25', 'hex'))
      const actual = await ultra.cmdPacScan()
      expect(actual).toEqual({ id: Buffer.from('CARD0001'), cn: 'CARD0001' })
      expect(adapter.recv).toEqual([
        Buffer.from(MODE_REQ, 'hex'),
        Buffer.from('11ef 0bc6 0000 0000 2f 00', 'hex'),
      ])
    })

    test('#cmdPacWriteToT55xx() with cn', async () => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bc7 0040 0000 ee 00', 'hex'))
      await ultra.cmdPacWriteToT55xx({ cn: 'CARD0001' }, newKey, oldKeys)
      expect(adapter.recv).toEqual([
        Buffer.from(MODE_REQ, 'hex'),
        Buffer.from('11ef 0bc7 0000 0010 1e 43415244303030312020666651243648 26', 'hex'),
      ])
    })

    test.each([
      ['non 7-bit ASCII Buffer', Buffer.from('80415244303030ff', 'hex')],
      ['non 7-bit ASCII cn', { cn: 'CARD000é' }],
      ['cn truncated to ASCII', { cn: 'CARD000Ł' }],
      ['short non 7-bit ASCII cn', { cn: 'CARD00é' }],
      ['short cn', { cn: 'CARD' }],
    ])('#cmdPacWriteToT55xx() throws on %s', async (_name, tag) => {
      await expect(ultra.cmdPacWriteToT55xx(tag, newKey, oldKeys)).rejects.toThrow(TypeError)
      await expect(ultra.cmdPacSetEmu(tag)).rejects.toThrow(TypeError)
      expect(adapter.recv).toEqual([])
    })

    test('#cmdLfT55xxWriteBlock() with key', async () => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bc8 0040 0000 ed 00', 'hex'))
      await ultra.cmdLfT55xxWriteBlock({ block: 1, data: Buffer.from('deadbeef', 'hex'), key: newKey })
      expect(adapter.recv).toEqual([
        Buffer.from(MODE_REQ, 'hex'),
        Buffer.from('11ef 0bc8 0000 000b 22 01deadbeef012020666600 ba', 'hex'),
      ])
    })

    test('#cmdLfT55xxWriteBlock() page1 without key', async () => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bc8 0040 0000 ed 00', 'hex'))
      await ultra.cmdLfT55xxWriteBlock({ block: 3, data: Buffer.from('deadbeef', 'hex'), page1: true })
      expect(adapter.recv).toEqual([
        Buffer.from(MODE_REQ, 'hex'),
        Buffer.from('11ef 0bc8 0000 000b 22 03deadbeef000000000001 c4', 'hex'),
      ])
    })

    test('#cmdLfT55xxWriteBlock() throws on block out of page1 range', async () => {
      await expect(ultra.cmdLfT55xxWriteBlock({ block: 4, data: Buffer.alloc(4), page1: true })).rejects.toThrow(RangeError)
    })

    test('#cmdIdteckWriteToT55xx() with cn', async () => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bca 0040 0000 eb 00', 'hex'))
      await ultra.cmdIdteckWriteToT55xx({ cn: 0x123456 }, newKey, oldKeys)
      expect(adapter.recv).toEqual([
        Buffer.from(MODE_REQ, 'hex'),
        Buffer.from('11ef 0bca 0000 0010 1b 4944544b9c5634122020666651243648 9d', 'hex'),
      ])
    })

    // 0000112233: proxmark3 traces/lf_ATA5577_jablotron.pm3, 000001b669: not BCD but still decoded by proxmark3
    const jablotronTags: Array<[string, number]> = [
      ['0000112233', 112233],
      ['0000495112', 495112],
      ['000001b669', 21669],
      ['7fffffffff', 8666666665],
    ]
    const jablotronResp = (head: string, id: string): Buffer => {
      const data = Buffer.from(id, 'hex')
      const lrc = -data.reduce((sum, b) => sum + b, 0) & 0xFF
      return Buffer.concat([Buffer.from(head, 'hex'), data, Buffer.from([lrc])])
    }

    test.each(jablotronTags)('#cmdJablotronScan() and #cmdJablotronGetEmu() decode %s', async (id, cn) => {
      const expected = { id: Buffer.from(id, 'hex'), cn }
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(jablotronResp('11ef 0bcb 0040 0005 e5', id))
      expect(await ultra.cmdJablotronScan()).toEqual(expected)
      adapter.send.push(jablotronResp('11ef 1393 0068 0005 ed', id))
      expect(await ultra.cmdJablotronGetEmu()).toEqual(expected)
      expect(adapter.recv).toEqual([
        Buffer.from(MODE_REQ, 'hex'),
        Buffer.from('11ef 0bcb 0000 0000 2a 00', 'hex'),
        Buffer.from('11ef 1393 0000 0000 5a 00', 'hex'),
      ])
    })

    test.each(jablotronTags)('#cmdJablotronWriteToT55xx() and #cmdJablotronSetEmu() send %s as is', async id => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bcc 0040 0000 e9 00', 'hex'))
      await ultra.cmdJablotronWriteToT55xx(Buffer.from(id, 'hex'), newKey, oldKeys)
      adapter.send.push(Buffer.from('11ef 1392 0068 0000 f3 00', 'hex'))
      await ultra.cmdJablotronSetEmu(Buffer.from(id, 'hex'))
      expect(adapter.recv).toEqual([
        Buffer.from(MODE_REQ, 'hex'),
        jablotronResp('11ef 0bcc 0000 000d 1c', `${id}2020666651243648`),
        jablotronResp('11ef 1392 0000 0005 56', id),
      ])
    })

    test('#cmdJablotronWriteToT55xx() throws on empty oldKeys', async () => {
      await expect(ultra.cmdJablotronWriteToT55xx(Buffer.from('0000112233', 'hex'), newKey, [])).rejects.toThrow('Invalid oldKeys.length')
    })

    test.each([
      ['cn', { cn: 112233 }, TypeError],
      ['wrong length', Buffer.from('112233', 'hex'), TypeError],
      ['the first bit set', Buffer.from('8000000000', 'hex'), RangeError],
    ])('Jablotron throws on %s', async (_name, id, err) => {
      await expect(ultra.cmdJablotronWriteToT55xx(id as Buffer, newKey, oldKeys)).rejects.toThrow(err)
      await expect(ultra.cmdJablotronSetEmu(id as Buffer)).rejects.toThrow(err)
      expect(adapter.recv).toEqual([])
    })

    // raw built and decoded by the Python CLI pyramid_decode
    test.each([
      ['26 bits', '11ef 0bcd 0040 0010 d8 ff010101010101010101014fb091d001 96', { len: 26, fc: 123, cn: 4660 }],
      ['45 bits', '11ef 0bcd 0040 0010 d8 ff010101010101011a57df576edcf101 17', { len: 42, fc: 683, cn: 3735928559 }],
      ['unknown format', '11ef 0bcd 0040 0010 d8 ff010101010101010101080104198501 4c', { len: 30, cn: 17185 }],
    ])('#cmdPyramidScan() decodes %s', async (_name, resp, expected) => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from(resp, 'hex'))
      const { raw, ...actual } = await ultra.cmdPyramidScan()
      expect(actual).toEqual(expected)
      expect(raw).toEqual(Buffer.from(resp.replaceAll(' ', ''), 'hex').subarray(9, 25))
      expect(adapter.recv).toEqual([
        Buffer.from(MODE_REQ, 'hex'),
        Buffer.from('11ef 0bcd 0000 0000 28 00', 'hex'),
      ])
    })

    test('#cmdEm4x05Scan()', async () => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bd6 0040 000d d2 00112233deadbeef0000000101 60', 'hex'))
      const actual = await ultra.cmdEm4x05Scan()
      expect(actual).toMatchObject({ config: 0x00112233, uid: 0xDEADBEEF, uidHi: 1, isEm4x69: true })
      expect(adapter.recv).toEqual([
        Buffer.from(MODE_REQ, 'hex'),
        Buffer.from('11ef 0bd6 0000 0004 1b 00000000 00', 'hex'),
      ])
    })

    test('#cmdEm4x05Scan() accepts a trailing uid_block', async () => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bd6 0040 000e d1 00112233deadbeef000000010101 5f', 'hex'))
      expect(await ultra.cmdEm4x05Scan()).toMatchObject({ config: 0x00112233, uid: 0xDEADBEEF, uidHi: 1, isEm4x69: true })
    })

    test('#cmdLfSniff()', async () => {
      adapter.send.push(Buffer.from(MODE_RESP, 'hex'))
      adapter.send.push(Buffer.from('11ef 0bd7 0040 0004 da 80808000 80', 'hex'))
      const actual = await ultra.cmdLfSniff()
      expect(actual.toString('hex')).toEqual('80808000')
      expect(adapter.recv).toEqual([
        Buffer.from(MODE_REQ, 'hex'),
        Buffer.from('11ef 0bd7 0000 0002 1c 07d0 29', 'hex'),
      ])
    })

    test('#cmdLfSniff() throws on invalid timeoutMs', async () => {
      await expect(ultra.cmdLfSniff(10001)).rejects.toThrow(RangeError)
    })

    test('#cmdPacSetEmu()', async () => {
      adapter.send.push(Buffer.from('11ef 138e 0068 0000 f7 00', 'hex'))
      await ultra.cmdPacSetEmu({ cn: 'CARD0001' })
      expect(adapter.recv).toEqual([Buffer.from('11ef 138e 0000 0008 57 4341524430303031 25', 'hex')])
    })

    test('#cmdPacGetEmu()', async () => {
      adapter.send.push(Buffer.from('11ef 138f 0068 0008 ee 4341524430303031 25', 'hex'))
      const actual = await ultra.cmdPacGetEmu()
      expect(actual.cn).toEqual('CARD0001')
      expect(adapter.recv).toEqual([Buffer.from('11ef 138f 0000 0000 5e 00', 'hex')])
    })

    test('#cmdIoProxSetEmu() with Raw Frame fills ioProx Fields', async () => {
      adapter.send.push(Buffer.from('11ef 1390 0068 0000 f5 00', 'hex'))
      await ultra.cmdIoProxSetEmu(ioProx.raw)
      expect(adapter.recv).toEqual([Buffer.from('11ef 1390 0000 0010 4d 000102030078406010281c2700000000 67', 'hex')])
    })

    test('#cmdIoProxGetEmu()', async () => {
      adapter.send.push(Buffer.from('11ef 1391 0068 0010 e4 000102030078406010281c2700000000 67', 'hex'))
      const actual = await ultra.cmdIoProxGetEmu()
      expect(actual).toMatchObject(ioProx)
      expect(adapter.recv).toEqual([Buffer.from('11ef 1391 0000 0000 5c 00', 'hex')])
    })

    test('#cmdIdteckSetEmu() with cn', async () => {
      adapter.send.push(Buffer.from('11ef 1394 0068 0000 f1 00', 'hex'))
      await ultra.cmdIdteckSetEmu({ cn: 0x123456 })
      expect(adapter.recv).toEqual([Buffer.from('11ef 1394 0000 0008 51 4944544b9c563412 9c', 'hex')])
    })

    test('#cmdIdteckGetEmu()', async () => {
      adapter.send.push(Buffer.from('11ef 1395 0068 0008 e8 4944544b9c563412 9c', 'hex'))
      const actual = await ultra.cmdIdteckGetEmu()
      expect(actual).toEqual({ raw: Buffer.from('4944544b9c563412', 'hex'), cn: 0x123456 })
      expect(adapter.recv).toEqual([Buffer.from('11ef 1395 0000 0000 58 00', 'hex')])
    })

    test('#cmdIdteckGetEmu() omits cn on bad checksum', async () => {
      adapter.send.push(Buffer.from('11ef 1395 0068 0008 e8 4944544b00563412 38', 'hex'))
      const actual = await ultra.cmdIdteckGetEmu()
      expect(actual).toEqual({ raw: Buffer.from('4944544b00563412', 'hex') })
    })
  })

  test('#cmdMf1AcquireStaticEncryptedNested()', async () => {
    // arrange: assureDeviceMode(READER) sends a change-mode cmd first, then cmd 2014.
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // change-mode resp
    // cmd 2014 resp: uid(4) + 1 sector (14 bytes): keyA[nt_first_half 1234 | par 0a | nt_enc aabbccdd], keyB[5678 | 05 | 11223344]
    adapter.send.push(Buffer.from('11ef 07de 0068 0012 a1 01020304 1234 0a aabbccdd 5678 05 11223344 1b', 'hex'))

    // act
    const actual = await ultra.cmdMf1AcquireStaticEncryptedNested({ startSector: 0, maxSectors: 1 })

    // assert
    expect(actual.uid).toEqual(0x01020304)
    expect(actual.atks).toEqual([
      { sector: 0, keyType: Mf1KeyType.KEY_A, ntFirstHalf: 0x1234, ntEnc: 0xAABBCCDD, par: 0x0A },
      { sector: 0, keyType: Mf1KeyType.KEY_B, ntFirstHalf: 0x5678, ntEnc: 0x11223344, par: 0x05 },
    ])
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // change to READER mode
      Buffer.from('11ef 07de 0000 0008 13 a396efa4e24f 01 00 02', 'hex'), // key, maxSectors=01, startSector=00
    ])
  })

  test('#cmdMf1AcquireStaticEncryptedNested() rejects on a non-FM11RF08S card', async () => {
    // arrange: real frame captured from a standard MIFARE Classic 1K (no FUDAN backdoor).
    // The backdoor auth fails, so the firmware replies with status MF_ERR_AUTH (0x06).
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // change-mode resp
    adapter.send.push(Buffer.from('11ef 07de 0006 0004 11 00000000 00', 'hex')) // status 0x06

    // act + assert
    await expect(ultra.cmdMf1AcquireStaticEncryptedNested({ startSector: 0, maxSectors: 1 }))
      .rejects.toThrow('HF tag auth failed')
  })

  test('#mf1IsStaticEncryptedNestedSupported() true when nonces are static', async () => {
    // arrange: change-mode once, then two identical acquisitions (static nonce)
    const frame = '11ef 07de 0068 0012 a1 01020304 1234 0a aabbccdd 5678 05 11223344 1b'
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // change-mode resp
    adapter.send.push(Buffer.from(frame, 'hex'))
    adapter.send.push(Buffer.from(frame, 'hex'))

    // act
    const actual = await ultra.mf1IsStaticEncryptedNestedSupported({ rounds: 2 })

    // assert: first backdoor key authenticated, nonces matched, and the acquisition is returned
    expect(actual.supported).toEqual(true)
    expect(actual.key).toEqual(Buffer.from('A396EFA4E24F', 'hex'))
    expect(actual.res?.uid).toEqual(0x01020304)
    expect(actual.res?.atks).toHaveLength(2)
  })

  test('#mf1IsStaticEncryptedNestedSupported() false when nonces vary', async () => {
    // arrange: two acquisitions whose ntFirstHalf differs (1234 vs 9999) => not static
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // change-mode resp
    adapter.send.push(Buffer.from('11ef 07de 0068 0012 a1 01020304 1234 0a aabbccdd 5678 05 11223344 1b', 'hex'))
    adapter.send.push(Buffer.from('11ef 07de 0068 0012 a1 01020304 9999 0a aabbccdd 5678 05 11223344 2f', 'hex'))

    // act
    const actual = await ultra.mf1IsStaticEncryptedNestedSupported({ rounds: 2 })

    // assert: a backdoor key worked but the card is not vulnerable
    expect(actual.supported).toEqual(false)
    expect(actual.key).toEqual(Buffer.from('A396EFA4E24F', 'hex'))
  })

  test('#mf1IsStaticEncryptedNestedSupported() false when no backdoor key authenticates', async () => {
    // arrange: change-mode once, then every backdoor key fails with MF_ERR_AUTH (0x06)
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // change-mode resp
    for (let i = 0; i < 3; i++) adapter.send.push(Buffer.from('11ef 07de 0006 0004 11 00000000 00', 'hex'))

    // act
    const actual = await ultra.mf1IsStaticEncryptedNestedSupported({ rounds: 2 })

    // assert
    expect(actual.supported).toEqual(false)
    expect(actual.key).toBeUndefined()
  })

  test('#mf1IsStaticEncryptedNestedSupported() propagates a non-auth error', async () => {
    // arrange: the probe hits a non-MF_ERR_AUTH failure (HF tag not found, 0x01)
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // change-mode resp
    adapter.send.push(Buffer.from('11ef 07de 0001 0000 1a 00', 'hex')) // status 0x01

    // act + assert: it must not be swallowed as "key rejected"
    await expect(ultra.mf1IsStaticEncryptedNestedSupported({ rounds: 2 }))
      .rejects.toThrow('HF tag not found')
  })

  test('#mf1IsStaticEncryptedNestedSupported() false when the sector range is not fully acquired', async () => {
    // arrange: a backdoor key authenticates but the device returns a uid-only payload (no sectors)
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // change-mode resp
    adapter.send.push(Buffer.from('11ef 07de 0068 0004 af 01020304 f6', 'hex')) // uid only, atks empty

    // act
    const actual = await ultra.mf1IsStaticEncryptedNestedSupported({ rounds: 2 })

    // assert: incomplete acquisition is not treated as a static nonce
    expect(actual.supported).toEqual(false)
    expect(actual.key).toEqual(Buffer.from('A396EFA4E24F', 'hex'))
  })

  test('#mf1IsStaticEncryptedNestedSupported() false when the card changes mid-probe', async () => {
    // arrange: identical nonce records but a different uid on the second acquisition
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // change-mode resp
    adapter.send.push(Buffer.from('11ef 07de 0068 0012 a1 01020304 1234 0a aabbccdd 5678 05 11223344 1b', 'hex'))
    adapter.send.push(Buffer.from('11ef 07de 0068 0012 a1 05060708 1234 0a aabbccdd 5678 05 11223344 0b', 'hex'))

    // act
    const actual = await ultra.mf1IsStaticEncryptedNestedSupported({ rounds: 2 })

    // assert: a changed uid breaks the static-nonce signature
    expect(actual.supported).toEqual(false)
    expect(actual.key).toEqual(Buffer.from('A396EFA4E24F', 'hex'))
  })

  test('#cmdDfuEnter()', async () => {
    // arrange
    vi.spyOn(ultra, 'isConnected').mockReturnValue(false).mockReturnValueOnce(false).mockReturnValueOnce(true)

    // act
    await ultra.cmdDfuEnter()

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 03f2 0000 0000 0b 00', 'hex')])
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

  test('#cmdEm410xScan()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 0bb8 0040 0010 ed 0067deadbeef88000000000000000000 d9', 'hex'))

    // act
    const actual = await ultra.cmdEm410xScan()

    // assert
    expect(actual.id).toEqual(Buffer.from('deadbeef88', 'hex'))
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 0bb8 0000 0000 3d 00', 'hex'),
    ])
  })

  test('#cmdEm410xScan() should throw tag not found error', async () => {
    expect.hasAssertions()
    try {
      // arrange
      adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
      adapter.send.push(Buffer.from('11ef 0bb8 0041 0000 fc 00', 'hex'))

      // act
      await ultra.cmdEm410xScan()
    } catch (err) {
      expect(err.message).toMatch(/tag not found/)
    }
  })

  test('#cmdEm410xWriteToT55xx()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 0bb9 0040 0000 fc 00', 'hex'))
    const id = Buffer.from('deadbeef88', 'hex')
    const newKey = Buffer.from('20206666', 'hex')
    const oldKeys = Buffer.from('5124364819920427', 'hex').chunk(4)

    // act
    await ultra.cmdEm410xWriteToT55xx(id, newKey, oldKeys)

    // assert
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 0bb9 0000 0011 2b deadbeef88202066665124364819920427 6b', 'hex'),
    ])
  })

  test('#cmdHf14aRaw()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07da 0000 0000 1f 00', 'hex'))

    // act
    const actual = await ultra.cmdHf14aRaw({ appendCrc: true, data: Buffer.pack('!H', 0x5000), waitResponse: false })

    // assert
    expect(actual).toEqual(new Buffer(0))
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07da 0000 0007 18 2003e800105000 95', 'hex'),
    ])
  })

  test('#cmdHf14aScan()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d0 0000 0009 20 0494194a3d04000800 bc', 'hex'))

    // act
    const actual = await ultra.cmdHf14aScan()

    // assert
    expect(actual).toMatchObject([{
      atqa: Buffer.from('0400', 'hex'),
      ats: Buffer.from('', 'hex'),
      sak: Buffer.of(0x08),
      uid: Buffer.from('94194a3d', 'hex'),
    }])
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d0 0000 0000 29 00', 'hex'),
    ])
  })

  test('#cmdEm410xGetEmuId()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 1389 0068 0005 f7 deadbeef88 40', 'hex'))

    // act
    const actual = await ultra.cmdEm410xGetEmuId()

    // assert
    expect(actual).toMatchObject(Buffer.from('deadbeef88', 'hex'))
    expect(adapter.recv).toEqual([Buffer.from('11ef 1389 0000 0000 64 00', 'hex')])
  })

  test('#cmdEm410xSetEmuId()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 1388 0068 0000 fd 00', 'hex'))

    // act
    await ultra.cmdEm410xSetEmuId(Buffer.from('deadbeef88', 'hex'))

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 1388 0000 0005 60 deadbeef88 40', 'hex')])
  })

  test('#cmdHf14aGetAntiCollData()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fb2 0068 0009 ce 04deadbeef04000800 b8', 'hex'))

    // act
    const actual = await ultra.cmdHf14aGetAntiCollData()

    // assert
    expect(actual).toMatchObject({
      atqa: Buffer.from('0400', 'hex'),
      ats: Buffer.from('', 'hex'),
      sak: Buffer.of(0x08),
      uid: Buffer.from('deadbeef', 'hex'),
    })
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fb2 0000 0000 3f 00', 'hex')])
  })

  test('#cmdHf14aSetAntiCollData()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fa1 0068 0000 e8 00', 'hex'))

    // act
    await ultra.cmdHf14aSetAntiCollData({
      atqa: Buffer.from('0400', 'hex'),
      sak: Buffer.of(0x08),
      uid: Buffer.from('01020304', 'hex'),
    })

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fa1 0000 0009 47 040102030404000800 e6', 'hex')])
  })

  test('#cmdMf1AcquireDarkside()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d4 0000 0021 04 00d3efed0c5499e1c00000000000000000070b0d0a060e0f090000000000000000 62', 'hex'))

    // act
    const actual = await ultra.cmdMf1AcquireDarkside(0, Mf1KeyType.KEY_A, true)

    // assert
    expect(actual).toMatchObject({
      ar: Buffer.from('00000000', 'hex'),
      ks: Buffer.from('070b0d0a060e0f09', 'hex'),
      nr: Buffer.from('00000000', 'hex'),
      nt: Buffer.from('5499e1c0', 'hex'),
      par: Buffer.from('0000000000000000', 'hex'),
      status: DarksideStatus.OK,
      uid: Buffer.from('d3efed0c', 'hex'),
    })
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d4 0000 0004 21 6000011e 81', 'hex'),
    ])
  })

  test('#cmdMf1AcquireNested()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d6 0000 0012 11 502e7c41d1b90dab0561d34ecbcd6cef0207 00', 'hex'))

    // act
    const actual = await ultra.cmdMf1AcquireNested(
      { block: 0, keyType: Mf1KeyType.KEY_A, key: Buffer.from('FFFFFFFFFFFF', 'hex') },
      { block: 4, keyType: Mf1KeyType.KEY_A },
    )

    // assert
    expect(actual).toMatchObject([
      { nt1: 0x502E7C41, nt2: 0xD1B90DAB, par: 5 },
      { nt1: 0x61D34ECB, nt2: 0xCD6CEF02, par: 7 },
    ])
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d6 0000 000a 19 6000ffffffffffff6004 42', 'hex'),
    ])
  })

  test('#cmdMf1AcquireStaticNested()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d3 0000 0014 12 b908a16d012001458190197501200145cdd400f3 30', 'hex'))

    // act
    const actual = await ultra.cmdMf1AcquireStaticNested(
      { block: 0, keyType: Mf1KeyType.KEY_A, key: Buffer.from('FFFFFFFFFFFF', 'hex') },
      { block: 4, keyType: Mf1KeyType.KEY_A },
    )

    // assert
    expect(actual).toMatchObject({
      uid: Buffer.from('b908a16d', 'hex'),
      atks: [
        { nt1: Buffer.from('01200145', 'hex'), nt2: Buffer.from('81901975', 'hex') },
        { nt1: Buffer.from('01200145', 'hex'), nt2: Buffer.from('cdd400f3', 'hex') },
      ],
    })
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d3 0000 000a 1c 6000ffffffffffff6004 42', 'hex'),
    ])
  })

  test('#cmdMf1CheckBlockKey()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d7 0000 0000 22 00', 'hex'))

    // act
    const actual = await ultra.cmdMf1CheckBlockKey({
      block: 0,
      key: Buffer.from('FFFFFFFFFFFF', 'hex'),
      keyType: Mf1KeyType.KEY_A,
    })

    // assert
    expect(actual).toEqual(true)
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d7 0000 0008 1a 6000ffffffffffff a6', 'hex'),
    ])
  })

  test('#cmdMf1EmuReadBlock()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fa8 0068 0010 d1 deadbeef220804000177a2cc35afa51d 0e', 'hex'))

    // act
    const actual = await ultra.cmdMf1EmuReadBlock(0)

    // assert
    expect(actual).toEqual(Buffer.from('deadbeef220804000177a2cc35afa51d', 'hex'))
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fa8 0000 0002 47 0001 ff', 'hex')])
  })

  test('#cmdMf1EmuWriteBlock()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fa0 0068 0000 e9 00', 'hex'))

    // act
    await ultra.cmdMf1EmuWriteBlock(1, Buffer.from('000102030405060708090a0b0c0d0e0f', 'hex'))

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fa0 0000 0011 40 01000102030405060708090a0b0c0d0e0f 87', 'hex')])
  })

  test('#cmdMf1GetAntiCollMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fae 0068 0001 da 00 00', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetAntiCollMode()

    // assert
    expect(actual).toEqual(false)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fae 0000 0000 43 00', 'hex')])
  })

  test('#cmdMf1GetDetectionCount()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fa5 0068 0004 e0 00000003 fd', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetDetectionCount()

    // assert
    expect(actual).toEqual(3)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fa5 0000 0000 4c 00', 'hex')])
  })

  test('#cmdMf1GetDetectionEnable()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fa7 0068 0001 e1 01 ff', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetDetectionEnable()

    // assert
    expect(actual).toEqual(true)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fa7 0000 0000 4a 00', 'hex')])
  })

  test('#cmdMf1GetDetectionLogs()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fa6 0068 0036 ad 03fcb908a16d6bc182304954057b639985b903fcb908a16d47129bc3a78799187711be4e03fcb908a16d5ffb408aac7fd168fd7eb758 25', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetDetectionLogs(0)

    // assert
    expect(actual).toEqual([
      {
        block: 3,
        isKeyB: false,
        isNested: false,
        ar: Buffer.from('639985b9', 'hex'),
        nr: Buffer.from('4954057b', 'hex'),
        nt: Buffer.from('6bc18230', 'hex'),
        uid: Buffer.from('b908a16d', 'hex'),
      },
      {
        block: 3,
        isKeyB: false,
        isNested: false,
        ar: Buffer.from('7711be4e', 'hex'),
        nr: Buffer.from('a7879918', 'hex'),
        nt: Buffer.from('47129bc3', 'hex'),
        uid: Buffer.from('b908a16d', 'hex'),
      },
      {
        block: 3,
        isKeyB: false,
        isNested: false,
        ar: Buffer.from('fd7eb758', 'hex'),
        nr: Buffer.from('ac7fd168', 'hex'),
        nt: Buffer.from('5ffb408a', 'hex'),
        uid: Buffer.from('b908a16d', 'hex'),
      },
    ])
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fa6 0000 0004 47 00000000 00', 'hex')])
  })

  test('#cmdMf1GetEmuSettings()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fa9 0068 0005 db 0100000000 ff', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetEmuSettings()

    // assert
    expect(actual).toMatchObject({
      antiColl: false,
      detection: true,
      gen1a: false,
      gen2: false,
      write: 0,
    })
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fa9 0000 0000 48 00', 'hex')])
  })

  test('#cmdMf1GetGen1aMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0faa 0068 0001 de 00 00', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetGen1aMode()

    // assert
    expect(actual).toEqual(false)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0faa 0000 0000 47 00', 'hex')])
  })

  test('#cmdMf1GetGen2Mode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fac 0068 0001 dc 00 00', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetGen2Mode()

    // assert
    expect(actual).toEqual(false)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fac 0000 0000 45 00', 'hex')])
  })

  test('#cmdMf1GetFieldOffDoReset()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fc7 0068 0001 c1 01 ff', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetFieldOffDoReset()

    // assert
    expect(actual).toEqual(true)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fc7 0000 0000 2a 00', 'hex')])
  })

  test('#cmdMf1GetPrngType()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fc8 0068 0001 c0 01 ff', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetPrngType()

    // assert
    expect(actual).toEqual(Mf1PrngType.WEAK)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fc8 0000 0000 29 00', 'hex')])
  })

  test('#cmdMf1GetWriteMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fb0 0068 0001 d8 00 00', 'hex'))

    // act
    const actual = await ultra.cmdMf1GetWriteMode()

    // assert
    expect(actual).toEqual(0)
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fb0 0000 0000 41 00', 'hex')])
  })

  test('#cmdMf1IsSupport()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d1 0000 0000 28 00', 'hex'))

    // act
    const actual = await ultra.cmdMf1IsSupport()

    // assert
    expect(actual).toEqual(true)
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d1 0000 0000 28 00', 'hex'),
    ])
  })

  test('#cmdMf1ReadBlock()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d8 0000 0010 11 877209e11d0804000392abdef258ec90 10', 'hex'))

    // act
    const actual = await ultra.cmdMf1ReadBlock({
      block: 0,
      key: Buffer.from('FFFFFFFFFFFF', 'hex'),
      keyType: Mf1KeyType.KEY_A,
    })

    // assert
    expect(actual).toEqual(Buffer.from('877209e11d0804000392abdef258ec90', 'hex'))
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d8 0000 0008 19 6000ffffffffffff a6', 'hex'),
    ])
  })

  test('#cmdMf1SetAntiCollMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0faf 0068 0000 da 00', 'hex'))

    // act
    await ultra.cmdMf1SetAntiCollMode(false)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0faf 0000 0001 41 00 00', 'hex')])
  })

  test('#cmdMf1SetDetectionEnable()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fa4 0068 0000 e5 00', 'hex'))

    // act
    await ultra.cmdMf1SetDetectionEnable(true)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fa4 0000 0001 4c 01 ff', 'hex')])
  })

  test('#cmdMf1SetGen1aMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fab 0068 0000 de 00', 'hex'))

    // act
    await ultra.cmdMf1SetGen1aMode(false)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fab 0000 0001 45 00 00', 'hex')])
  })

  test('#cmdMf1SetGen2Mode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fad 0068 0000 dc 00', 'hex'))

    // act
    await ultra.cmdMf1SetGen2Mode(false)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fad 0000 0001 43 00 00', 'hex')])
  })

  test('#cmdMf1SetFieldOffDoReset()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fc6 0068 0000 c3 00', 'hex'))

    // act
    await ultra.cmdMf1SetFieldOffDoReset(true)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fc6 0000 0001 2a 01 ff', 'hex')])
  })

  test('#cmdMf1SetPrngType()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fc9 0068 0001 bf 02 fe', 'hex'))

    // act
    await ultra.cmdMf1SetPrngType(Mf1PrngType.HARD)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fc9 0000 0001 27 02 fe', 'hex')])
  })

  test('#cmdMf1SetPrngType() with invalid value', async () => {
    await expect(ultra.cmdMf1SetPrngType(3 as any)).rejects.toThrow(TypeError)
    expect(adapter.recv).toEqual([])
  })

  test('#cmdMf1SetWriteMode()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0fb1 0068 0000 d8 00', 'hex'))

    // act
    await ultra.cmdMf1SetWriteMode(Mf1EmuWriteMode.NORMAL)

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0fb1 0000 0001 3f 00 00', 'hex')])
  })

  test('#cmdMf1TestNtDistance()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d5 0000 0008 1c 877209e100000080 9d', 'hex'))

    // act
    const actual = await ultra.cmdMf1TestNtDistance({
      block: 0,
      key: Buffer.from('FFFFFFFFFFFF', 'hex'),
      keyType: Mf1KeyType.KEY_A,
    })

    // assert
    expect(actual).toMatchObject({
      dist: Buffer.from('00000080', 'hex'),
      uid: Buffer.from('877209e1', 'hex'),
    })
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d5 0000 0008 1c 6000ffffffffffff a6', 'hex'),
    ])
  })

  test('#cmdMf1TestPrngType()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d2 0000 0001 26 01 ff', 'hex'))

    // act
    const actual = await ultra.cmdMf1TestPrngType()

    // assert
    expect(actual).toEqual(Mf1PrngType.WEAK)
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d2 0000 0000 27 00', 'hex'),
    ])
  })

  test('#cmdMf1VblockManipulate()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07db 0000 0000 1e 00', 'hex'))
    const key = Buffer.from('FFFFFFFFFFFF', 'hex')

    // act
    await ultra.cmdMf1VblockManipulate(
      { block: 4, keyType: Mf1KeyType.KEY_A, key },
      Mf1VblockOperator.DECREMENT, 1,
      { block: 4, keyType: Mf1KeyType.KEY_A, key },
    )

    // assert
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07db 0000 0015 09 6004ffffffffffffc0000000016004ffffffffffff 83', 'hex'),
    ])
  })

  test('#cmdMf1WriteBlock()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d9 0000 0000 20 00', 'hex'))

    // act
    await ultra.cmdMf1WriteBlock({
      block: 4,
      keyType: Mf1KeyType.KEY_A,
      key: Buffer.from('FFFFFFFFFFFF', 'hex'),
      data: Buffer.from('00000000000000000000000000000000', 'hex'),
    })

    // assert
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d9 0000 0018 08 6004ffffffffffff00000000000000000000000000000000 a2', 'hex'),
    ])
  })

  test('#hf14aInfo()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d0 0000 0009 20 0494194a3d04000800 bc', 'hex')) // cmdHf14aScan
    adapter.send.push(Buffer.from('11ef 07d1 0000 0000 28 00', 'hex')) // cmdMf1IsSupport
    adapter.send.push(Buffer.from('11ef 07d2 0000 0001 26 01 ff', 'hex')) // cmdMf1TestPrngType

    // act
    const actual = await ultra.hf14aInfo()

    // assert
    expect(actual).toMatchObject([{
      antiColl: {
        atqa: Buffer.from('0400', 'hex'),
        ats: Buffer.from('', 'hex'),
        sak: Buffer.of(0x08),
        uid: Buffer.from('94194a3d', 'hex'),
      },
      nxpTypeBySak: 'MIFARE Classic 1K | Plus SE 1K | Plug S 2K | Plus X 2K',
      prngType: Mf1PrngType.WEAK,
    }])
  })

  test('#mf1VblockGetValue()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d8 0000 0010 11 01000000feffffff0100000001fe01fe 05', 'hex'))

    // act
    const actual = await ultra.mf1VblockGetValue({
      block: 1,
      key: Buffer.from('FFFFFFFFFFFF', 'hex'),
      keyType: Mf1KeyType.KEY_A,
    })

    // assert
    expect(actual).toMatchObject({ adr: 1, value: 1 })
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d8 0000 0008 19 6001ffffffffffff a5', 'hex'),
    ])
  })

  test('#mf1VblockSetValue()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07d9 0000 0000 20 00', 'hex'))

    // act
    await ultra.mf1VblockSetValue({
      block: 4,
      keyType: Mf1KeyType.KEY_A,
      key: Buffer.from('FFFFFFFFFFFF', 'hex'),
    }, { adr: 1, value: 1 })

    // assert
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07d9 0000 0018 08 6004ffffffffffff01000000feffffff0100000001fe01fe a7', 'hex'),
    ])
  })

  test('#mfuReadPages()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07da 0000 0010 0f 040dc445420d2981e7480000e1100600 c7', 'hex'))

    // act
    const actual = await ultra.mfuReadPages({ start: 0 })

    // assert
    expect(actual).toEqual(Buffer.from('040dc445420d2981e7480000e1100600', 'hex'))
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07da 0000 0007 18 7403e800103000 61', 'hex'),
    ])
  })

  test('#mfuWritePage()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07da 0000 0000 1f 00', 'hex'))

    // act
    await ultra.mfuWritePage({ start: 9, data: Buffer.from('00000000', 'hex') })

    // assert
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07da 0000 000b 14 7403e80030a20900000000 c6', 'hex'),
    ])
  })

  test('#mf1Halt()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07da 0000 0000 1f 00', 'hex'))

    // act
    await ultra.mf1Halt()

    // assert
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07da 0000 0007 18 2003e800105000 95', 'hex'),
    ])
  })

  test('#mf1Gen1aReadBlocks()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07da 0000 0000 1f 00', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0001 1e 0a f6', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0001 1e 0a f6', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0010 0f 877209e11d0804000392abdef258ec90 10', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0000 1f 00', 'hex'))

    // act
    const actual = await ultra.mf1Gen1aReadBlocks(0, 1)

    // assert
    expect(actual).toEqual(Buffer.from('877209e11d0804000392abdef258ec90', 'hex'))
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07da 0000 0007 18 2003e800105000 95', 'hex'),
      Buffer.from('11ef 07da 0000 0006 19 4803e8000740 86', 'hex'),
      Buffer.from('11ef 07da 0000 0006 19 4803e8000843 82', 'hex'),
      Buffer.from('11ef 07da 0000 0007 18 6c03e800103000 69', 'hex'),
      Buffer.from('11ef 07da 0000 0007 18 2003e800105000 95', 'hex'),
    ])
  })

  test('#mf1Gen1aWriteBlocks()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07da 0000 0000 1f 00', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0001 1e 0a f6', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0001 1e 0a f6', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0001 1e 0a f6', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0001 1e 0a f6', 'hex'))
    adapter.send.push(Buffer.from('11ef 07da 0000 0000 1f 00', 'hex'))

    // act
    await ultra.mf1Gen1aWriteBlocks(1, new Buffer(16))

    // assert
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07da 0000 0007 18 2003e800105000 95', 'hex'),
      Buffer.from('11ef 07da 0000 0006 19 4803e8000740 86', 'hex'),
      Buffer.from('11ef 07da 0000 0006 19 4803e8000843 82', 'hex'),
      Buffer.from('11ef 07da 0000 0007 18 6803e80010a001 fc', 'hex'),
      Buffer.from('11ef 07da 0000 0015 0a 6803e8008000000000000000000000000000000000 2d', 'hex'),
      Buffer.from('11ef 07da 0000 0007 18 2003e800105000 95', 'hex'),
    ])
  })

  test('#mf1CheckSectorKeys()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07dc 0000 01ea 32 c0000000000000000000ffffffffffffffffffffffff000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000 4c', 'hex'))

    // act
    const keys = Buffer.from('FFFFFFFFFFFF\n000000000000\nA0A1A2A3A4A5\nD3F7D3F7D3F7', 'hex').chunk(6)
    const actual = await ultra.mf1CheckSectorKeys(0, keys)

    // assert
    expect(actual).toMatchObject({
      [Mf1KeyType.KEY_A]: Buffer.from('FFFFFFFFFFFF', 'hex'),
      [Mf1KeyType.KEY_B]: Buffer.from('FFFFFFFFFFFF', 'hex'),
    })
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07dc 0000 0022 fb 3fffffffffffffffffffffffffffffff000000000000a0a1a2a3a4a5d3f7d3f7d3f7 a3', 'hex'),
    ])
  })

  test('#mf1ReadSectorByKeys()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07dc 0000 01ea 32 c0000000000000000000ffffffffffffffffffffffff000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000 4c', 'hex'))
    adapter.send.push(Buffer.from('11ef 07d8 0000 0010 11 877209e11d0804000392abdef258ec90 10', 'hex'))
    adapter.send.push(Buffer.from('11ef 07d8 0000 0010 11 00000000000000000000000000000000 00', 'hex'))
    adapter.send.push(Buffer.from('11ef 07d8 0000 0010 11 00000000000000000000000000000000 00', 'hex'))
    adapter.send.push(Buffer.from('11ef 07d8 0000 0010 11 000000000000ff078069ffffffffffff 17', 'hex'))

    // act
    const keys = Buffer.from('FFFFFFFFFFFF\n000000000000\nA0A1A2A3A4A5\nD3F7D3F7D3F7', 'hex').chunk(6)
    const actual = await ultra.mf1ReadSectorByKeys(0, keys)

    // assert
    expect(actual).toEqual({
      data: Buffer.concat([
        Buffer.from('877209e11d0804000392abdef258ec90', 'hex'),
        Buffer.from('00000000000000000000000000000000', 'hex'),
        Buffer.from('00000000000000000000000000000000', 'hex'),
        Buffer.from('ffffffffffffff078069ffffffffffff', 'hex'),
      ]),
      success: [true, true, true, true],
    })
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07dc 0000 0022 fb 3fffffffffffffffffffffffffffffff000000000000a0a1a2a3a4a5d3f7d3f7d3f7 a3', 'hex'),
      Buffer.from('11ef 07d8 0000 0008 19 6100ffffffffffff a5', 'hex'),
      Buffer.from('11ef 07d8 0000 0008 19 6101ffffffffffff a4', 'hex'),
      Buffer.from('11ef 07d8 0000 0008 19 6102ffffffffffff a3', 'hex'),
      Buffer.from('11ef 07d8 0000 0008 19 6103ffffffffffff a2', 'hex'),
    ])
  })

  test('#mf1WriteSectorByKeys()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 07dc 0000 01ea 32 30000000000000000000000000000000000000000000ffffffffffffffffffffffff000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000 dc', 'hex'))
    adapter.send.push(Buffer.from('11ef 07d9 0000 0000 20 00', 'hex'))
    adapter.send.push(Buffer.from('11ef 07d9 0000 0000 20 00', 'hex'))
    adapter.send.push(Buffer.from('11ef 07d9 0000 0000 20 00', 'hex'))
    adapter.send.push(Buffer.from('11ef 07d9 0000 0000 20 00', 'hex'))

    // act
    const keys = Buffer.from('FFFFFFFFFFFF\n000000000000\nA0A1A2A3A4A5\nD3F7D3F7D3F7', 'hex').chunk(6)
    const data = Buffer.concat([
      Buffer.from('00000000000000000000000000000000', 'hex'),
      Buffer.from('00000000000000000000000000000000', 'hex'),
      Buffer.from('00000000000000000000000000000000', 'hex'),
      Buffer.from('ffffffffffffff078069ffffffffffff', 'hex'),
    ])
    const actual = await ultra.mf1WriteSectorByKeys(1, keys, data)

    // assert
    expect(actual).toEqual({ success: [true, true, true, true] })
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 07dc 0000 0022 fb cfffffffffffffffffffffffffffffff000000000000a0a1a2a3a4a5d3f7d3f7d3f7 13', 'hex'),
      Buffer.from('11ef 07d9 0000 0018 08 6104ffffffffffff00000000000000000000000000000000 a1', 'hex'),
      Buffer.from('11ef 07d9 0000 0018 08 6105ffffffffffff00000000000000000000000000000000 a0', 'hex'),
      Buffer.from('11ef 07d9 0000 0018 08 6106ffffffffffff00000000000000000000000000000000 9f', 'hex'),
      Buffer.from('11ef 07d9 0000 0018 08 6107ffffffffffffffffffffffffff078069ffffffffffff bb', 'hex'),
    ])
  })

  test.each([
    { acl: 'ff078069', expected: true },
    { acl: 'ffffff69', expected: false },
    { acl: '78778869', expected: true },
    { acl: 'BBF8D48E031978778869C19085AF2635', expected: true },
    { acl: '45687B3167880400C810002000000016 0E140001070208030904081000000000 00000000000000000000000000000000 BBF8D48E031978778869C19085AF2635', expected: true },
  ])('.mf1IsValidAcl($acl) = $expected', async ({ acl, expected }) => {
    // act
    const actual = ChameleonUltra.mf1IsValidAcl(Buffer.from(acl, 'hex'))

    // assert
    expect(actual).toBe(expected)
  })
})

test('.mf1TrailerBlockNoOfSector()', async () => {
  const actual = _.times(40, ChameleonUltra.mf1TrailerBlockNoOfSector)
  expect(actual).toEqual([
    // mifare classic 1k
    3, 7, 11, 15, 19, 23, 27, 31,
    35, 39, 43, 47, 51, 55, 59, 63,
    // mifare classic 2k
    67, 71, 75, 79, 83, 87, 91, 95,
    99, 103, 107, 111, 115, 119, 123, 127,
    // mifare classic 4k
    143, 159, 175, 191, 207, 223, 239, 255,
  ])
})

test('calcUltraMaxItemSize()', async () => {
  expect(calcUltraMaxItemSize()).toBe(512)
  expect(calcUltraMaxItemSize(6)).toBe(85)
  expect(calcUltraMaxItemSize(6, 10)).toBe(83)
  expect(calcUltraMaxItemSize(6, 1024)).toBe(0)
  expect(calcUltraMaxItemSize(undefined, 10)).toBe(502)
})

test.each([
  {
    input: {
      tagType: TagType.MIFARE_1024,
      atqa: Buffer.of(0x04, 0x00),
      sak: Buffer.of(0x08),
      uid: Buffer.from('ABCDEF00', 'hex'),
      buf: Buffer.from('00000000000000006263646566676869', 'hex'),
    },
    expected: Buffer.from('ABCDEF00890804006263646566676869', 'hex'),
  },
  {
    input: {
      uid: Buffer.from('ABCDEF00', 'hex'),
    },
    expected: Buffer.from('ABCDEF00890804000000000000000000', 'hex'),
  },
  {
    input: {
      tagType: TagType.MIFARE_1024,
      uid: Buffer.from('04010203040506', 'hex'),
    },
    expected: Buffer.from('04010203040506884400c82000000000', 'hex'),
  },
  {
    input: {
      tagType: TagType.MIFARE_4096,
      uid: Buffer.from('DEADBEEF', 'hex'),
    },
    expected: Buffer.from('deadbeef221802000000000000000000', 'hex'),
  },
  {
    input: {
      tagType: TagType.MIFARE_4096,
      uid: Buffer.from('04010203040506', 'hex'),
    },
    expected: Buffer.from('04010203040506984200c82000000000', 'hex'),
  },
])('.mf1GenMagicBlock0({ uid: $input.uid })', ({ input, expected }) => {
  const actual = ChameleonUltra.mf1GenMagicBlock0(input)
  expect(actual.toString('hex')).toEqual(expected.toString('hex'))
})

describe('ChameleonUltra ISO14443-4 and EMV', () => {
  let ultra: ChameleonUltra
  let adapter: BufferMockAdapter

  function frame (cmd: number, status: number, dataHex: string = ''): Buffer {
    const data = Buffer.from(dataHex.replace(/\s+/g, ''), 'hex')
    const buf = Buffer.pack(`!2sHHHx${data.length}sx`, Buffer.from('11ef', 'hex'), cmd, status, data.length, data)
    const lrc = (b: Buffer): number => 0x100 - _.sum([...b]) & 0xFF
    buf[8] = lrc(buf.subarray(2, 8))
    buf[buf.length - 1] = lrc(buf.subarray(9, -1))
    return buf
  }

  function rawReq (dataHex: string): Buffer {
    const data = Buffer.from(dataHex, 'hex')
    return frame(2010, 0, Buffer.pack(`!BHH${data.length}s`, 0x6C, 1000, data.length * 8, data).toString('hex'))
  }

  beforeEach(async () => {
    ultra = new ChameleonUltra()
    adapter = new BufferMockAdapter()
    ultra.readDefaultTimeout = 100 // 100ms
    await ultra.use(adapter)
  })

  test('#cmdHf14a4EmvScan()', async () => {
    // arrange
    adapter.send.push(frame(1001, 0x68, '01')) // DeviceMode.READER
    adapter.send.push(frame(6005, 0x00, '04 01020304 0400 20 05 0578807002 01 03 AABBCC 0200 9000'))

    // act
    const actual = await ultra.cmdHf14a4EmvScan()

    // assert
    expect(actual.antiColl.uid.toString('hex')).toBe('01020304')
    expect(actual.antiColl.ats.toString('hex')).toBe('0578807002')
    expect(actual.pairs).toEqual([{ cmd: Buffer.from('AABBCC', 'hex'), resp: Buffer.from('9000', 'hex') }])
    expect(adapter.recv).toEqual([
      frame(1001, 0, '01'),
      frame(6005, 0),
    ])
  })

  test('#cmdHf14a4ApduRecv() returns null if no APDU pending', async () => {
    // arrange
    adapter.send.push(frame(6000, 0x01))

    // act
    const actual = await ultra.cmdHf14a4ApduRecv()

    // assert
    expect(actual).toBeNull()
    expect(adapter.recv).toEqual([frame(6000, 0)])
  })

  test('#cmdHf14a4AddStaticResponse()', async () => {
    // arrange
    adapter.send.push(frame(6003, 0x68))

    // act
    await ultra.cmdHf14a4AddStaticResponse(Buffer.from('80A80000', 'hex'), Buffer.from('77009000', 'hex'))

    // assert
    expect(adapter.recv).toEqual([frame(6003, 0, '04 80A80000 0004 77009000')])
  })

  test('#cmdHf14a4SetAntiColl()', async () => {
    // arrange
    adapter.send.push(frame(6002, 0x68))

    // act
    await ultra.cmdHf14a4SetAntiColl({
      uid: Buffer.from('01020304', 'hex'),
      atqa: Buffer.from('0400', 'hex'),
      sak: Buffer.of(0x20),
      ats: Buffer.from('0578807002', 'hex'),
    })

    // assert
    expect(adapter.recv).toEqual([frame(6002, 0, '04 01020304 0400 20 05 0578807002')])
  })

  test('#hf14a4Apdu() handles WTX and PICC chaining', async () => {
    // arrange
    adapter.send.push(frame(1001, 0x68, '01')) // DeviceMode.READER
    adapter.send.push(frame(2016, 0x00, '04 01020304 0400 20 05 0578807002'))
    adapter.send.push(frame(2010, 0x00, 'F201')) // S(WTX)
    adapter.send.push(frame(2010, 0x00, '12AABB')) // I-block, block 0, chaining
    adapter.send.push(frame(2010, 0x00, '039000')) // I-block, block 1

    // act
    await ultra.cmdHf14aScanKeep()
    const actual = await ultra.hf14a4Apdu(Buffer.from('00B2010C00', 'hex'))

    // assert
    expect(actual.toString('hex')).toBe('aabb9000')
    expect(adapter.recv).toEqual([
      frame(1001, 0, '01'),
      frame(2016, 0),
      rawReq('0200B2010C00'),
      rawReq('F201'),
      rawReq('A3'),
    ])
  })

  test('#hf14a4Apdu() uses FSCI without TA1', async () => {
    // arrange
    adapter.send.push(frame(1001, 0x68, '01')) // DeviceMode.READER
    adapter.send.push(frame(2016, 0x00, '04 01020304 0400 20 02 0200')) // T0 = 00, FSC = 16
    adapter.send.push(frame(2010, 0x00, 'A2')) // R(ACK), block 0
    adapter.send.push(frame(2010, 0x00, '039000')) // I-block, block 1

    // act
    await ultra.cmdHf14aScanKeep()
    const actual = await ultra.hf14a4Apdu(Buffer.from('00A404000E325041592E5359532E444446303100', 'hex'))

    // assert
    expect(actual.toString('hex')).toBe('9000')
    expect(adapter.recv).toEqual([
      frame(1001, 0, '01'),
      frame(2016, 0),
      rawReq('1200A404000E325041592E535953'),
      rawReq('032E444446303100'),
    ])
  })

  test('#emvScanByHost() sends GET RESPONSE on 61xx', async () => {
    // arrange
    adapter.send.push(frame(1001, 0x68, '01')) // DeviceMode.READER
    adapter.send.push(frame(2016, 0x00, '04 01020304 0400 20 05 0578807002'))
    adapter.send.push(frame(2010, 0x00, '02 6F20840E325041592E5359532E4444463031 6110'))
    adapter.send.push(frame(2010, 0x00, '03 A50EBF0C0B61094F07A0000000031010 9000'))
    adapter.send.push(frame(2010, 0x00, '02 6A82'))
    adapter.send.push(frame(2010, 0x00)) // RF field off

    // act
    await ultra.emvScanByHost()

    // assert
    expect(adapter.recv.slice(2, 5)).toEqual([
      rawReq('0200A404000E325041592E5359532E444446303100'),
      rawReq('0300C0000010'),
      rawReq('0200A4040007A000000003101000'),
    ])
  })

  test('#emvScanByHost() retries with the corrected Le on 6Cxx', async () => {
    // arrange
    adapter.send.push(frame(1001, 0x68, '01')) // DeviceMode.READER
    adapter.send.push(frame(2016, 0x00, '04 01020304 0400 20 05 0578807002'))
    adapter.send.push(frame(2010, 0x00, '02 6C22'))
    adapter.send.push(frame(2010, 0x00, '03 6F20840E325041592E5359532E4444463031 6111'))
    adapter.send.push(frame(2010, 0x00, '02 6C10')) // GET RESPONSE with wrong Le
    adapter.send.push(frame(2010, 0x00, '03 A50EBF0C0B61094F07A0000000031010 9000'))
    adapter.send.push(frame(2010, 0x00, '02 6A82'))
    adapter.send.push(frame(2010, 0x00)) // RF field off

    // act
    await ultra.emvScanByHost()

    // assert
    expect(adapter.recv.slice(2, 7)).toEqual([
      rawReq('0200A404000E325041592E5359532E444446303100'),
      rawReq('0300A404000E325041592E5359532E444446303122'),
      rawReq('0200C0000011'),
      rawReq('0300C0000010'),
      rawReq('0200A4040007A000000003101000'),
    ])
  })

  test('#hf14a4Apdu() echoes WTX with CID', async () => {
    // arrange
    adapter.send.push(frame(1001, 0x68, '01')) // DeviceMode.READER
    adapter.send.push(frame(2016, 0x00, '04 01020304 0400 20 05 0578807002'))
    adapter.send.push(frame(2010, 0x00, 'FA00C1')) // S(WTX), CID 0, WTXM 1 with power level
    adapter.send.push(frame(2010, 0x00, '029000'))

    // act
    await ultra.cmdHf14aScanKeep()
    await ultra.hf14a4Apdu(Buffer.from('00B2010C00', 'hex'))

    // assert
    expect(adapter.recv[3]).toEqual(rawReq('FA0001'))
  })

  test('#hf14a4Apdu() stops after too many WTX', async () => {
    // arrange
    adapter.send.push(frame(1001, 0x68, '01')) // DeviceMode.READER
    adapter.send.push(frame(2016, 0x00, '04 01020304 0400 20 05 0578807002'))
    for (let i = 0; i <= 64; i++) adapter.send.push(frame(2010, 0x00, 'F201'))

    // act
    await ultra.cmdHf14aScanKeep()
    await expect(ultra.hf14a4Apdu(Buffer.from('00B2010C00', 'hex'))).rejects.toThrow('WTX')

    // assert
    expect(adapter.recv).toHaveLength(2 + 65)
  })

  test('#hf14a4Apdu() requires a new scan after the scan fails', async () => {
    // arrange
    adapter.send.push(frame(1001, 0x68, '01')) // DeviceMode.READER
    adapter.send.push(frame(2016, 0x00, '04 01020304 0400 20 05 0578807002'))
    adapter.send.push(frame(1001, 0x68, '01')) // DeviceMode.READER
    adapter.send.push(frame(2016, 0x01)) // HF_TAG_NOT_FOUND

    // act
    await ultra.cmdHf14aScanKeep()
    await expect(ultra.cmdHf14aScanKeep()).rejects.toThrow()

    // assert
    await expect(ultra.hf14a4Apdu(Buffer.from('00', 'hex'))).rejects.toThrow('cmdHf14aScanKeep')
  })

  test('#hf14a4Apdu() requires a new scan after disconnect()', async () => {
    // arrange
    adapter.send.push(frame(1001, 0x68, '01')) // DeviceMode.READER
    adapter.send.push(frame(2016, 0x00, '04 01020304 0400 20 05 0578807002'))

    // act
    await ultra.cmdHf14aScanKeep()
    await ultra.disconnect()

    // assert
    await expect(ultra.hf14a4Apdu(Buffer.from('00', 'hex'))).rejects.toThrow('cmdHf14aScanKeep')
  })

  test('#emvScanByHost() turns off RF field when no tag is found', async () => {
    // arrange
    adapter.send.push(frame(1001, 0x68, '01')) // DeviceMode.READER
    adapter.send.push(frame(2016, 0x01)) // HF_TAG_NOT_FOUND
    adapter.send.push(frame(2010, 0x00)) // RF field off

    // act
    await expect(ultra.emvScanByHost()).rejects.toThrow()

    // assert
    expect(adapter.recv).toHaveLength(3)
    expect(adapter.recv[2].readUInt16BE(2)).toBe(2010)
  })

  test('#emvLoadToSlot() validates the anti-collision data before changing the slot', async () => {
    // arrange
    const dump = new EmvDump({
      uid: Buffer.from('0102030405', 'hex'),
      atqa: Buffer.from('0400', 'hex'),
      sak: Buffer.of(0x20),
      ats: new Buffer(),
      aid: Buffer.from('A0000000031010', 'hex'),
    })

    // act
    await expect(ultra.emvLoadToSlot(0, dump)).rejects.toThrow('uid')

    // assert
    expect(adapter.recv).toEqual([])
  })

  test('#cmdHf14a4ReaderApdu()', async () => {
    // arrange
    adapter.send.push(frame(1001, 0x68, '01')) // DeviceMode.READER
    adapter.send.push(frame(6004, 0x00, '6A82'))

    // act
    const actual = await ultra.cmdHf14a4ReaderApdu(Buffer.from('00A4040000', 'hex'))

    // assert
    expect(actual.toString('hex')).toBe('6a82')
    expect(adapter.recv).toEqual([
      frame(1001, 0, '01'),
      frame(6004, 0, '00A4040000'),
    ])
  })

  test('#cmdHf14a4ApduSend()', async () => {
    // arrange
    adapter.send.push(frame(6001, 0x68))

    // act
    await ultra.cmdHf14a4ApduSend(Buffer.from('6A82', 'hex'))

    // assert
    expect(adapter.recv).toEqual([frame(6001, 0, '0002 6A82')])
  })

  test('#cmdHf14a4ClearStaticResponses()', async () => {
    // arrange
    adapter.send.push(frame(6003, 0x68))

    // act
    await ultra.cmdHf14a4ClearStaticResponses()

    // assert
    expect(adapter.recv).toEqual([frame(6003, 0, '00')])
  })

  test('#emvScanByFirmware()', async () => {
    // arrange
    const pair = (cmdHex: string, respHex: string): string => {
      const [cmd, resp] = [Buffer.from(cmdHex, 'hex'), Buffer.from(respHex, 'hex')]
      return Buffer.pack(`<${cmd.length + 1}pH${resp.length}s`, cmd, resp.length, resp).toString('hex')
    }
    adapter.send.push(frame(1001, 0x68, '01')) // DeviceMode.READER
    adapter.send.push(frame(6005, 0x00, [
      '04 01020304 0400 20 05 0578807002 03',
      pair('00A4040007A000000003101000', '6F09 8407A0000000031010 9000'),
      pair('80A8000002830000', '8006 0000 08010100 9000'),
      pair('00B2010C00', '7004 5F240125 9000'),
    ].join('')))

    // act
    const [dump, ...rest] = await ultra.emvScanByFirmware()

    // assert
    expect(rest).toHaveLength(0)
    expect(dump.aid.toString('hex')).toBe('a0000000031010')
    expect(dump.gpo?.tag).toBe(0x80)
    expect(dump.records).toHaveLength(1)
    expect(dump.records[0]).toMatchObject({ sfi: 1, recordNum: 1, offline: 0 })
  })

  test('#emvLoadToSlot() loads 12 responses plus 4 RAM-only ones', async () => {
    // arrange
    const records = [
      ..._.times(11, () => 2), // + FCI and GPO = 13 small
      ..._.times(5, () => 249), // 254 bytes with SW
      251, // 256 bytes with SW
    ]
    const dump = new EmvDump({
      uid: Buffer.from('01020304', 'hex'),
      atqa: Buffer.from('0400', 'hex'),
      sak: Buffer.of(0x20),
      ats: new Buffer(),
      aid: Buffer.from('A0000000031010', 'hex'),
      fci: new EmvTlv(0x6F, Buffer.from('8407A0000000031010', 'hex')),
      gpo: new EmvTlv(0x80, Buffer.from('0000', 'hex')),
      records: _.map(records, (len, i) => ({ sfi: 1, recordNum: i + 1, offline: 0, data: new EmvTlv(0x70, Buffer.alloc(len)) })),
    })
    vi.spyOn(ultra, 'slotChangeTagTypeAndActive').mockResolvedValue()
    vi.spyOn(ultra, 'cmdHf14a4SetAntiColl').mockResolvedValue()
    vi.spyOn(ultra, 'cmdHf14a4ClearStaticResponses').mockResolvedValue()
    vi.spyOn(ultra, 'cmdSlotSaveSettings').mockResolvedValue()
    const add = vi.spyOn(ultra, 'cmdHf14a4AddStaticResponse').mockResolvedValue()

    // act
    const actual = await ultra.emvLoadToSlot(Slot.SLOT_1, dump)

    // assert
    expect(ultra.slotChangeTagTypeAndActive).toHaveBeenCalledWith(Slot.SLOT_1, TagType.HF14A_4)
    expect(add).toHaveBeenCalledTimes(16)
    expect(actual.loaded).toHaveLength(16)
    expect(actual.ramOnly).toHaveLength(4)
    expect(_.map(actual.skipped, 'reason')).toEqual(['full', 'full', 'tooLong'])
    expect(_.map(actual.skipped, 'label')).toEqual(['READ RECORD SFI=1 REC=11', 'READ RECORD SFI=1 REC=16', 'READ RECORD SFI=1 REC=17'])
  })

  test('#hf14a4Apdu() requires cmdHf14aScanKeep()', async () => {
    await expect(ultra.hf14a4Apdu(Buffer.from('00', 'hex'))).rejects.toThrow('cmdHf14aScanKeep')
  })
})
