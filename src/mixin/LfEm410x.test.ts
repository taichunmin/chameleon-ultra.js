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
    const newKey = Buffer.from('20206666', 'hex')
    const oldKeys = [Buffer.from('51243648', 'hex')]

    test('LF write to T55xx throws on invalid id', async () => {
      for (const id of [undefined, null, {}, 'deadbeef', Buffer.alloc(0), Buffer.alloc(7)] as any[]) {
        await expect(ultra.cmdEm410xWriteToT55xx(id, newKey, oldKeys)).rejects.toThrow(TypeError)
        await expect(ultra.cmdEm410xElectraWriteToT55xx(id, newKey, oldKeys)).rejects.toThrow(TypeError)
      }
      expect(adapter.recv).toEqual([])
    })
  })

  test('#cmdEm410xScan()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 0bb8 0040 0010 ed 0067deadbeef88000000000000000000 d9', 'hex'))

    // act
    const actual = await ultra.cmdEm410xScan()

    // assert
    expect(actual.id).toEqual(Buffer.from('deadbeef88', 'hex'))
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 0bb8 0000 0000 3d 00', 'hex'),
    ])
  })

  test('#cmdEm410xScan() should throw tag not found error', async () => {
    expect.hasAssertions()
    try {
      // arrange
      adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
      adapter.send.push(Buffer.from('11ef 0bb8 0041 0000 fc 00', 'hex'))

      // act
      await ultra.cmdEm410xScan()
    } catch (err) {
      expect(err.message).toMatch(/tag not found/)
    }
  })

  test('#cmdEm410xWriteToT55xx()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 03e9 0068 0000 ac 00', 'hex')) // DeviceMode.READER
    adapter.send.push(Buffer.from('11ef 0bb9 0040 0000 fc 00', 'hex'))
    const id = Buffer.from('deadbeef88', 'hex')
    const newKey = Buffer.from('20206666', 'hex')
    const oldKeys = Buffer.from('5124364819920427', 'hex').chunk(4)

    // act
    await ultra.cmdEm410xWriteToT55xx(id, newKey, oldKeys)

    // assert
    expect(adapter.recv).toEqual([
      Buffer.from('11ef 03e9 0000 0001 13 01 ff', 'hex'), // DeviceMode.READER
      Buffer.from('11ef 0bb9 0000 0011 2b deadbeef88202066665124364819920427 6b', 'hex'),
    ])
  })

  test('#cmdEm410xGetEmuId()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 1389 0068 0005 f7 deadbeef88 40', 'hex'))

    // act
    const actual = await ultra.cmdEm410xGetEmuId()

    // assert
    expect(actual).toMatchObject(Buffer.from('deadbeef88', 'hex'))
    expect(adapter.recv).toEqual([Buffer.from('11ef 1389 0000 0000 64 00', 'hex')])
  })

  test('#cmdEm410xSetEmuId()', async () => {
    // arrange
    adapter.send.push(Buffer.from('11ef 1388 0068 0000 fd 00', 'hex'))

    // act
    await ultra.cmdEm410xSetEmuId(Buffer.from('deadbeef88', 'hex'))

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 1388 0000 0005 60 deadbeef88 40', 'hex')])
  })
})
