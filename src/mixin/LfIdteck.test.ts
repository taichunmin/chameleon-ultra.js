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
    const newKey = Buffer.from('20206666', 'hex')
    const oldKeys = [Buffer.from('51243648', 'hex')]

    test('LF write to T55xx throws on invalid id', async () => {
      for (const id of [undefined, null, {}, 'deadbeef', Buffer.alloc(0), Buffer.alloc(7)] as any[]) {
        await expect(ultra.cmdIdteckWriteToT55xx(id, newKey, oldKeys)).rejects.toThrow(TypeError)
      }
      expect(adapter.recv).toEqual([])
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
})
