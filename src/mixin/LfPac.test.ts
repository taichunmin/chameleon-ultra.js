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
        await expect(ultra.cmdPacWriteToT55xx(id, newKey, oldKeys)).rejects.toThrow(TypeError)
      }
      expect(adapter.recv).toEqual([])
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
  })
})
