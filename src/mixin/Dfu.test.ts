import { Buffer } from '@taichunmin/buffer'
import crc32 from '@taichunmin/crc/crc32'
import {
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vitest'
import { ChameleonUltra } from '../ChameleonUltra'
import { DfuObjType, DfuResCode } from '../enums'
import { planDfuResume } from './Dfu'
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

  test('#cmdDfuEnter()', async () => {
    // arrange
    vi.spyOn(ultra, 'isConnected').mockReturnValue(false).mockReturnValueOnce(false).mockReturnValueOnce(true)

    // act
    await ultra.cmdDfuEnter()

    // assert
    expect(adapter.recv).toEqual([Buffer.from('11ef 03f2 0000 0000 0b 00', 'hex')])
  })

  describe('#dfuUpdateObject()', () => {
    const buf = Buffer.from('00010203040506070809', 'hex')
    let calls: string[]

    beforeEach(() => { calls = [] })

    // device mock: `offset` bytes written, `executed` bytes executed, written data matches buf
    function mockDevice ({ offset, executed, crc, maxSize }: { offset: number, executed: number, crc?: number, maxSize: number }): void {
      let end = offset
      ultra.port = { dfuWriteObject: vi.fn(async (chunk: Buffer) => { calls.push(`write ${chunk.toString('hex')}`); end += chunk.length }) } as any
      vi.spyOn(ultra, 'cmdDfuSelectObject').mockResolvedValue({ offset, crc32: crc ?? crc32(buf.subarray(0, offset)), maxSize })
      vi.spyOn(ultra, 'cmdDfuGetMtu').mockImplementation(async () => { calls.push('mtu'); return 1025 })
      vi.spyOn(ultra, 'cmdDfuCreateObject').mockImplementation(async (type, size) => { calls.push(`create ${size}`); end = executed })
      vi.spyOn(ultra, 'cmdDfuGetObjectCrc').mockImplementation(async () => ({ offset: end, crc32: crc32(buf.subarray(0, end)) }))
      vi.spyOn(ultra, 'cmdDfuExecuteObject').mockImplementation(async () => { calls.push('execute'); executed = end })
    }

    test('uploads every object from the start', async () => {
      // arrange
      mockDevice({ offset: 0, executed: 0, maxSize: 4 })

      // act
      await ultra.dfuUpdateObject(2, buf)

      // assert
      expect(calls).toEqual(['mtu', 'create 4', 'write 00010203', 'execute', 'create 4', 'write 04050607', 'execute', 'create 2', 'write 0809', 'execute'])
    })

    test('executes a fully uploaded command object on resume', async () => {
      // arrange
      mockDevice({ offset: buf.length, executed: 0, maxSize: 4096 })

      // act
      await ultra.dfuUpdateObject(1, buf)

      // assert
      expect(calls).toEqual(['execute'])
    })

    test('sends nothing after the final execute of a fully uploaded data object', async () => {
      // arrange
      mockDevice({ offset: buf.length, executed: 8, maxSize: 4 })

      // act
      await ultra.dfuUpdateObject(2, buf)

      // assert
      expect(calls).toEqual(['execute'])
    })

    test('re-uploads a full-length object whose crc mismatches', async () => {
      // arrange
      mockDevice({ offset: buf.length, executed: 0, crc: 0, maxSize: 4096 })

      // act
      await ultra.dfuUpdateObject(1, buf)

      // assert
      expect(calls).toEqual(['mtu', 'create 10', 'write 00010203040506070809', 'execute'])
    })

    test('resends a partially written data object from its start', async () => {
      // arrange
      mockDevice({ offset: 6, executed: 4, maxSize: 4 })

      // act
      await ultra.dfuUpdateObject(2, buf)

      // assert
      expect(calls).toEqual(['mtu', 'create 4', 'write 04050607', 'execute', 'create 2', 'write 0809', 'execute'])
    })

    test('executes a full data object before uploading the rest', async () => {
      // arrange
      mockDevice({ offset: 8, executed: 4, maxSize: 4 })

      // act
      await ultra.dfuUpdateObject(2, buf)

      // assert
      expect(calls).toEqual(['execute', 'mtu', 'create 2', 'write 0809', 'execute'])
    })

    test('continues when a created but unwritten data object cannot be executed', async () => {
      // arrange
      mockDevice({ offset: 4, executed: 4, maxSize: 4 })
      vi.mocked(ultra.cmdDfuExecuteObject).mockRejectedValueOnce(Object.assign(new Error('not permitted'), { status: DfuResCode.OPERATION_NOT_PERMITTED }))

      // act
      await ultra.dfuUpdateObject(2, buf)

      // assert
      expect(calls).toEqual(['mtu', 'create 4', 'write 04050607', 'execute', 'create 2', 'write 0809', 'execute'])
    })

    test('throws other execute errors on resume', async () => {
      // arrange
      mockDevice({ offset: buf.length, executed: 0, maxSize: 4096 })
      vi.mocked(ultra.cmdDfuExecuteObject).mockRejectedValueOnce(Object.assign(new Error('not permitted'), { status: DfuResCode.OPERATION_NOT_PERMITTED }))

      // act
      const actual = ultra.dfuUpdateObject(1, buf)

      // assert
      await expect(actual).rejects.toThrow('not permitted')
    })

    test('drops a full data object whose crc mismatches', async () => {
      // arrange
      mockDevice({ offset: 8, executed: 4, crc: 0, maxSize: 4 })

      // act
      await ultra.dfuUpdateObject(2, buf)

      // assert
      expect(calls).toEqual(['mtu', 'create 4', 'write 04050607', 'execute', 'create 2', 'write 0809', 'execute'])
    })

    test('waits $dfuResendDelay before resending an object whose crc mismatches', async () => {
      // arrange
      mockDevice({ offset: 0, executed: 0, maxSize: 4096 })
      vi.mocked(ultra.cmdDfuGetObjectCrc).mockResolvedValueOnce({ offset: 0, crc32: 0 })
      ultra.$dfuResendDelay = 50
      const start = Date.now()

      // act
      await ultra.dfuUpdateObject(2, buf)

      // assert
      expect(Date.now() - start).toBeGreaterThanOrEqual(45)
      expect(calls).toEqual(['mtu', 'create 10', 'write 00010203040506070809', 'create 10', 'write 00010203040506070809', 'execute'])
    })

    describe('when the bootloader does not report its mtu', () => {
      // a BLE link that cuts every packet to `payload` bytes, or refuses packets longer than `refuseAbove` (512 in Web Bluetooth)
      function mockBle ({ image = buf, executed = 0, written = executed, payload = 244, refuseAbove = 512 }: { image?: Buffer, executed?: number, written?: number, payload?: number, refuseAbove?: number } = {}): any {
        let [base, end] = [0, 0]
        vi.spyOn(ultra, 'cmdDfuGetMtu').mockImplementation(async () => { calls.push('mtu'); return undefined })
        vi.spyOn(ultra, 'cmdDfuSelectObject').mockImplementation(async type => {
          ;[base, end] = [executed, written]
          return { offset: end, crc32: crc32(image.subarray(0, end)), maxSize: type === DfuObjType.COMMAND ? 512 : 4096 }
        })
        vi.spyOn(ultra, 'cmdDfuCreateObject').mockImplementation(async (type, size) => {
          calls.push(`create ${size}`)
          // same check as on_data_obj_create_request() in the bootloader
          if (type === DfuObjType.DATA && size % 4096 !== 0 && base + size !== image.length) throw new Error('INVALID_PARAMETER')
          end = base
        })
        vi.spyOn(ultra, 'cmdDfuGetObjectCrc').mockImplementation(async () => ({ offset: end, crc32: crc32(image.subarray(0, end)) }))
        vi.spyOn(ultra, 'cmdDfuExecuteObject').mockImplementation(async () => { calls.push('execute'); base = end })
        const write = vi.fn(async (chunk: Buffer, mtu?: number) => {
          for (const pkt of chunk.chunk(mtu ?? 20)) {
            if (pkt.length > refuseAbove) throw new Error('GATT write refused')
            end += Math.min(pkt.length, payload)
          }
          calls.push(`write ${chunk.length}`)
        })
        ultra.port = { dfuWriteObject: write } as any
        return write
      }

      test('probes with a 244-byte packet and uses the full size', async () => {
        // arrange
        const write = mockBle()

        // act
        await ultra.dfuUpdateObject(1, buf)

        // assert
        expect(calls).toEqual(['mtu', 'create 244', 'write 244', 'create 10', 'write 10', 'execute'])
        expect(write).toHaveBeenLastCalledWith(buf, 244)
        expect(ultra.$dfuProbedMtu).toBe(244)
      })

      test('uses the payload size the bootloader received when packets are cut short', async () => {
        // arrange
        const write = mockBle({ payload: 182 })

        // act
        await ultra.dfuUpdateObject(1, buf)

        // assert
        expect(write).toHaveBeenLastCalledWith(buf, 182)
        expect(ultra.$dfuProbedMtu).toBe(182)
      })

      test('falls back to 20 bytes when the probe write is refused', async () => {
        // arrange
        const write = mockBle({ refuseAbove: 20 })
        vi.spyOn(ultra, 'isConnected').mockReturnValue(true)

        // act
        await ultra.dfuUpdateObject(1, buf)

        // assert
        expect(write).toHaveBeenLastCalledWith(buf, 20)
        expect(ultra.$dfuProbedMtu).toBe(20)
      })

      test('rethrows a probe write error when the link is lost', async () => {
        // arrange
        mockBle({ refuseAbove: 20 })
        vi.spyOn(ultra, 'isConnected').mockReturnValue(false)

        // act
        const actual = ultra.dfuUpdateObject(1, buf)

        // assert
        await expect(actual).rejects.toThrow('GATT write refused')
        expect(ultra.$dfuProbedMtu).toBeNull()
      })

      test('probes with a full packet when the init packet is shorter', async () => {
        // arrange
        const image = Buffer.alloc(141, 1)
        mockBle({ image })

        // act
        await ultra.dfuUpdateObject(1, image)

        // assert
        expect(ultra.$dfuProbedMtu).toBe(244)
      })

      test('probes inside a whole data object when the init packet is already done', async () => {
        // arrange
        const image = Buffer.alloc(5000, 1)
        const write = mockBle({ image })

        // act
        await ultra.dfuUpdateObject(2, image)

        // assert
        expect(calls).toEqual(['mtu', 'create 4096', 'write 244', 'create 4096', 'write 4096', 'execute', 'create 904', 'write 904', 'execute'])
        expect(write).toHaveBeenLastCalledWith(image.subarray(4096), 244)
      })

      test('probes from the start of a partially written data object', async () => {
        // arrange
        const image = Buffer.alloc(9000, 1)
        const write = mockBle({ image, executed: 4096, written: 5000 })

        // act
        await ultra.dfuUpdateObject(2, image)

        // assert
        expect(calls).toEqual(['mtu', 'create 4096', 'write 244', 'create 4096', 'write 4096', 'execute', 'create 808', 'write 808', 'execute'])
        expect(write).toHaveBeenNthCalledWith(2, image.subarray(4096, 8192), 244)
      })

      test('probes inside the last data object when it is shorter than a packet', async () => {
        // arrange
        const image = Buffer.alloc(4196, 1)
        mockBle({ image, executed: 4096 })

        // act
        await ultra.dfuUpdateObject(2, image)

        // assert
        expect(calls).toEqual(['execute', 'mtu', 'create 100', 'write 100', 'create 100', 'write 100', 'execute'])
      })

      test('falls back to 20 bytes when the probe write to a data object is refused', async () => {
        // arrange
        const image = Buffer.alloc(5000, 1)
        const write = mockBle({ image, refuseAbove: 20 })
        vi.spyOn(ultra, 'isConnected').mockReturnValue(true)

        // act
        await ultra.dfuUpdateObject(2, image)

        // assert
        expect(calls).toEqual(['mtu', 'create 4096', 'create 4096', 'write 4096', 'execute', 'create 904', 'write 904', 'execute'])
        expect(write).toHaveBeenLastCalledWith(image.subarray(4096), 20)
      })

      test('probes only once per connection', async () => {
        // arrange
        mockBle({ payload: 182 })
        await ultra.dfuUpdateObject(1, buf)
        calls.length = 0

        // act
        await ultra.dfuUpdateObject(2, buf)

        // assert
        expect(calls).toEqual(['mtu', 'create 10', 'write 10', 'execute'])
      })

      test('clears the probed mtu on disconnect', async () => {
        // arrange
        ultra.$dfuProbedMtu = 182

        // act
        await ultra.disconnect()

        // assert
        expect(ultra.$dfuProbedMtu).toBeNull()
      })
    })
  })
})

describe('planDfuResume()', () => {
  const buf = Buffer.from('00010203040506070809', 'hex')
  const sel = (offset: number, crc = crc32(buf.subarray(0, offset))): { offset: number, crc32: number, maxSize: number } => ({ offset, crc32: crc, maxSize: 4 })

  test.each([
    ['fresh start', sel(0), { offset: 0, execute: false }],
    ['mid-object', sel(6), { offset: 4, execute: false }],
    ['object boundary', sel(8), { offset: 8, execute: true }],
    ['full length', sel(10), { offset: 10, execute: true }],
    ['crc mismatch mid-object', sel(6, 0), { offset: 4, execute: false }],
    ['crc mismatch at boundary', sel(8, 0), { offset: 4, execute: false }],
    ['crc mismatch in the first object', sel(4, 0), { offset: 0, execute: false }],
    ['offset beyond buf', sel(12, 0), { offset: 0, execute: false }],
  ])('%s', (name, selected, expected) => {
    // act
    const actual = planDfuResume(selected, buf)

    // assert
    expect(actual).toEqual(expected)
  })
})
