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
  })
})
