import { Buffer } from '@taichunmin/buffer'
import {
  beforeEach,
  describe,
  expect,
  test,
} from 'vitest'
import { ChameleonUltra } from '../ChameleonUltra'
import { HidProxFormat } from '../enums'
import BufferMockAdapter from '../plugin/BufferMockAdapter'

describe('ChameleonUltra with BufferMockAdapter', () => {
  let ultra: ChameleonUltra
  let adapter: BufferMockAdapter

  beforeEach(async () => {
    ultra = new ChameleonUltra()
    adapter = new BufferMockAdapter()
    ultra.readDefaultTimeout = 100 // 100ms
    await ultra.use(adapter)
  })

  describe('LF reader/emulator cmds', () => {
    const MODE_RESP = '11ef 03e9 0068 0000 ac 00'
    const MODE_REQ = '11ef 03e9 0000 0001 13 01 ff'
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
  })
})
