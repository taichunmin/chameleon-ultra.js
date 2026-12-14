import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import {
  beforeEach,
  describe,
  expect,
  test,
} from 'vitest'
import { ChameleonUltra } from '../ChameleonUltra'
import { Hf14aBccMode, Hf14aCascadeLevelMode, Hf14aRatsMode, Mf1PrngType } from '../enums'
import BufferMockAdapter from '../plugin/BufferMockAdapter'
import { testDecodersRejectInput } from '../testHelper'
import { Hf14aAntiColl } from './Hf14a'

describe('ChameleonUltra with BufferMockAdapter', () => {
  let ultra: ChameleonUltra
  let adapter: BufferMockAdapter

  beforeEach(async () => {
    ultra = new ChameleonUltra()
    adapter = new BufferMockAdapter()
    ultra.readDefaultTimeout = 100 // 100ms
    await ultra.use(adapter)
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
  test('#cmdHf14aGetSettings()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0898 0068 0004 f4 02010002 fb', 'hex'))

    // act
    const actual = await ultra.cmdHf14aGetSettings()

    // assert
    expect(actual).toEqual({
      bcc: Hf14aBccMode.BLOCK0,
      cl2: Hf14aCascadeLevelMode.FORCE,
      cl3: Hf14aCascadeLevelMode.STANDARD,
      rats: Hf14aRatsMode.SKIP,
    })
    expect(adapter.recv).toEqual([Buffer.from('11ef 0898 0000 0000 60 00', 'hex')])
  })

  test('#cmdHf14aSetSettings()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0899 0068 0000 f7 00', 'hex'))

    // act
    await ultra.cmdHf14aSetSettings({
      bcc: Hf14aBccMode.BLOCK0,
      cl2: Hf14aCascadeLevelMode.FORCE,
      cl3: Hf14aCascadeLevelMode.STANDARD,
      rats: Hf14aRatsMode.SKIP,
    })

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0899 0000 0004 5b 02010002 fb', 'hex')])
  })

  test('#hf14aSettings() changes the field it is given and reads back all four', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0898 0068 0004 f4 00000000 00', 'hex')) // get: all STANDARD
    adapter.send.push(Buffer.from('11ef 0899 0068 0000 f7 00', 'hex')) // set: rats = SKIP
    adapter.send.push(Buffer.from('11ef 0898 0068 0004 f4 00000002 fe', 'hex')) // get: rats = SKIP

    // act
    const actual = await ultra.hf14aSettings({ rats: Hf14aRatsMode.SKIP })

    // assert
    expect(actual).toEqual({
      bcc: Hf14aBccMode.STANDARD,
      cl2: Hf14aCascadeLevelMode.STANDARD,
      cl3: Hf14aCascadeLevelMode.STANDARD,
      rats: Hf14aRatsMode.SKIP,
    })
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 0898 0000 0000 60 00', 'hex'),
      Buffer.from('11ef 0899 0000 0004 5b 00000002 fe', 'hex'),
      Buffer.from('11ef 0898 0000 0000 60 00', 'hex'),
    ])
  })

  test('#hf14aSettings() sets nothing when the reader already reads that way', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0898 0068 0004 f4 00000000 00', 'hex')) // get: all STANDARD
    adapter.send.push(Buffer.from('11ef 0898 0068 0004 f4 00000000 00', 'hex')) // get: all STANDARD

    // act
    await ultra.hf14aSettings({ rats: Hf14aRatsMode.STANDARD })

    // assert
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 0898 0000 0000 60 00', 'hex'),
      Buffer.from('11ef 0898 0000 0000 60 00', 'hex'),
    ])
  })

  test('#hf14aWithSettings() puts back the settings it found', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0898 0068 0004 f4 00000000 00', 'hex')) // get: all STANDARD
    adapter.send.push(Buffer.from('11ef 0899 0068 0000 f7 00', 'hex')) // set: bcc = BLOCK0
    adapter.send.push(Buffer.from('11ef 0899 0068 0000 f7 00', 'hex')) // set: back to all STANDARD

    // act
    const actual = await ultra.hf14aWithSettings({ bcc: Hf14aBccMode.BLOCK0 }, async () => 'wrote')

    // assert
    expect(actual).toEqual('wrote')
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 0898 0000 0000 60 00', 'hex'),
      Buffer.from('11ef 0899 0000 0004 5b 02000000 fe', 'hex'),
      Buffer.from('11ef 0899 0000 0004 5b 00000000 00', 'hex'),
    ])
  })

  test('#hf14aWithSettings() puts back the settings it found when the operation throws', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0898 0068 0004 f4 00000000 00', 'hex')) // get: all STANDARD
    adapter.send.push(Buffer.from('11ef 0899 0068 0000 f7 00', 'hex')) // set: bcc = BLOCK0
    adapter.send.push(Buffer.from('11ef 0899 0068 0000 f7 00', 'hex')) // set: back to all STANDARD

    // act
    const actual = ultra.hf14aWithSettings({ bcc: Hf14aBccMode.BLOCK0 }, async () => { throw new Error('tag refused page 02') })

    // assert
    await expect(actual).rejects.toThrow('tag refused page 02')
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 0898 0000 0000 60 00', 'hex'),
      Buffer.from('11ef 0899 0000 0004 5b 02000000 fe', 'hex'),
      Buffer.from('11ef 0899 0000 0004 5b 00000000 00', 'hex'),
    ])
  })

  test('#hf14aWithSettings() sets nothing when the reader already reads that way', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 0898 0068 0004 f4 02000000 fe', 'hex')) // get: bcc is already BLOCK0

    // act
    await ultra.hf14aWithSettings({ bcc: Hf14aBccMode.BLOCK0 }, async () => {})

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 0898 0000 0000 60 00', 'hex')])
  })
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

  test('#hf14a4Apdu() requires cmdHf14aScanKeep()', async () => {
    await expect(ultra.hf14a4Apdu(Buffer.from('00', 'hex'))).rejects.toThrow('cmdHf14aScanKeep')
  })
})

describe('decoder is not buffer', () => {
  testDecodersRejectInput({ 'Hf14aAntiColl.fromCmd2000': Hf14aAntiColl.fromCmd2000 }, 'not a buffer')
})

describe('Hf14aAntiColl', () => {
  test('fromBuffer should throw invalid length error', () => {
    expect.hasAssertions()
    try {
      Hf14aAntiColl.fromBuffer(Buffer.from('01', 'hex'))
    } catch (err) {
      expect(err).toBeInstanceOf(Error)
      expect(err.message).toMatch(/invalid length of/)
    }
  })

  test('fromBuffer should throw invalid length error', () => {
    expect.hasAssertions()
    try {
      Hf14aAntiColl.fromBuffer(Buffer.from('040102030404000801', 'hex'))
    } catch (err) {
      expect(err).toBeInstanceOf(Error)
      expect(err.message).toMatch(/invalid length of/)
    }
  })
})
