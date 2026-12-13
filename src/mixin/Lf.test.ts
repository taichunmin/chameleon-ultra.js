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
  })
})
