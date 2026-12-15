import { beforeEach, describe, expect, test, vi } from 'vitest'
import { ChameleonUltra } from '../ChameleonUltra'
import SerialPortAdapter from './SerialPortAdapter'

const { FakeSerialPort, ports } = await vi.hoisted(async () => {
  const { Duplex } = await import('stream')
  const ports: Array<InstanceType<typeof FakeSerialPort>> = []

  class FakeSerialPort extends Duplex {
    isOpen = true
    drain = vi.fn((cb: (err?: Error | null) => void) => { if (this.isOpen) cb(null) }) // like serialport: waits for 'open' when closed
    close = vi.fn((cb: (err?: Error | null) => void) => { cb(this.isOpen ? null : new Error('Port is not open')); this.isOpen = false })
    static list = vi.fn(async () => [{ path: '/dev/fake', vendorId: '6868', productId: '8686' }])

    constructor (opts: unknown, cb: (err: Error | null) => void) {
      super()
      ports.push(this)
      queueMicrotask(() => { cb(null) })
    }

    _read (): void {}
    _write (chunk: unknown, enc: unknown, cb: () => void): void { cb() }
  }
  return { FakeSerialPort, ports }
})

vi.mock('serialport', () => ({ SerialPort: FakeSerialPort }))

describe('SerialPortAdapter', () => {
  let ultra: ChameleonUltra

  beforeEach(async () => {
    ports.length = 0
    ultra = new ChameleonUltra()
    await ultra.use(new SerialPortAdapter())
    await ultra.connect()
  })

  test('drains pending writes before closing the port', async () => {
    // arrange
    const port = ports[0]

    // act
    await ultra.disconnect()

    // assert
    expect(port.drain).toHaveBeenCalledTimes(1)
    expect(port.close).toHaveBeenCalledTimes(1)
    expect(port.drain.mock.invocationCallOrder[0]).toBeLessThan(port.close.mock.invocationCallOrder[0])
  })

  test('disconnects without draining a port that is already closed', async () => {
    // arrange
    const port = ports[0]
    port.isOpen = false

    // act
    await ultra.disconnect()

    // assert
    expect(port.drain).not.toHaveBeenCalled()
    expect(port.close).not.toHaveBeenCalled()
    expect(ultra.isConnected()).toBe(false)
  })

  test('clears the keep-awake timer on disconnect', async () => {
    // arrange
    const clearSpy = vi.spyOn(globalThis, 'clearInterval')

    // act
    await ultra.disconnect()

    // assert
    expect(clearSpy).toHaveBeenCalledWith(expect.objectContaining({ hasRef: expect.any(Function) }))
  })
})
