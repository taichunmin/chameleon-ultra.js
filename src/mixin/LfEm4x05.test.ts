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
  })
})
