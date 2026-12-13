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
        await expect(ultra.cmdJablotronWriteToT55xx(id, newKey, oldKeys)).rejects.toThrow(TypeError)
      }
      expect(adapter.recv).toEqual([])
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
  })
})
