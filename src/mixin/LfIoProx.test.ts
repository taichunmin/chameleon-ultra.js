import { Buffer } from '@taichunmin/buffer'
import {
  beforeEach,
  describe,
  expect,
  test,
} from 'vitest'
import { ChameleonUltra } from '../ChameleonUltra'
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

    // raw computed by a Python port of firmware ioprox_encode_params_to_data
    const ioProx = { ver: 0x00, fc: 0x01, cn: 0x0203, raw: Buffer.from('0078406010281c27', 'hex') }

    const newKey = Buffer.from('20206666', 'hex')
    const oldKeys = [Buffer.from('51243648', 'hex')]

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
  })
})
