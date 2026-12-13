import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import {
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vitest'
import { ChameleonUltra } from '../ChameleonUltra'
import { EmvDump, EmvTlv } from '../Emv'
import { Slot, TagType } from '../enums'
import BufferMockAdapter from '../plugin/BufferMockAdapter'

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
})
