import { beforeEach, describe, expect, test, vi } from 'vitest'
import { Buffer } from '@taichunmin/buffer'
import { ChameleonUltra } from '../ChameleonUltra'
import SerialPortNapiAdapter from './SerialPortNapiAdapter'

const { lib, natives } = vi.hoisted(() => {
  const natives: Array<{ path: string, onData: (err: Error | null, data: Uint8Array) => void, write: any, close: any }> = []
  const lib = {
    availablePorts: vi.fn(() => [
      { portName: '/dev/other', portType: 'usb', usbVid: 0x1234, usbPid: 0x5678 },
      { portName: '/dev/ultra', portType: 'usb', usbVid: 0x6868, usbPid: 0x8686, serialNumber: 'EBCB', manufacturer: 'Proxgrind', product: 'ChameleonUltra' },
      { portName: '/dev/tty.usbmodem1', portType: 'usb', usbVid: 0x6868, usbPid: 0x8686 },
      { portName: '/dev/cu.usbmodem1', portType: 'usb', usbVid: 0x6868, usbPid: 0x8686 },
      { portName: '/dev/tty.usbmodem2', portType: 'usb', usbVid: 0x6868, usbPid: 0x8686 },
    ]),
    NativeSerialPort: {
      open: vi.fn(async (path: string, opts: unknown, onData: (err: Error | null, data: Uint8Array) => void) => {
        const native = { path, onData, write: vi.fn(async () => {}), close: vi.fn(async () => {}) }
        natives.push(native)
        return native
      }),
    },
  }
  return { lib, natives }
})

vi.mock('@koenkk/serialport-napi-rs', () => lib)

describe('SerialPortNapiAdapter', () => {
  let adapter: SerialPortNapiAdapter
  let ultra: ChameleonUltra

  beforeEach(async () => {
    natives.length = 0
    ultra = new ChameleonUltra()
    adapter = new SerialPortNapiAdapter()
    await ultra.use(adapter)
  })

  test('listDevices() maps ports to SerialPortInfo, keeps only ChameleonUltra and drops macOS tty duplicates', async () => {
    // act
    const actual = await SerialPortNapiAdapter.listDevices()

    // assert
    expect(actual).toEqual([{
      path: '/dev/ultra',
      manufacturer: 'Proxgrind',
      serialNumber: 'EBCB',
      pnpId: undefined,
      locationId: undefined,
      vendorId: '6868',
      productId: '8686',
      product: 'ChameleonUltra',
      portType: 'usb',
    }, ...['/dev/cu.usbmodem1', '/dev/tty.usbmodem2'].map(path => expect.objectContaining({ path }))])
  })

  test('sends commands and reads responses through the native port', async () => {
    // arrange
    await ultra.connect()
    const native = natives[0]
    native.write.mockImplementationOnce(async () => {
      native.onData(null, Buffer.from('11ef 03e8 0068 0002 ab 0200 fe', 'hex'))
    })

    // act
    const actual = await ultra.cmdGetAppVersion()

    // assert
    expect(lib.NativeSerialPort.open).toHaveBeenCalledWith('/dev/ultra', { baudRate: 115200 }, expect.any(Function))
    expect(actual).toBe('2.0')
    expect(Buffer.fromView(native.write.mock.calls[0][0]).toString('hex')).toBe('11ef03e8000000001500')
  })

  test('disconnect() closes the port without an error event', async () => {
    // arrange
    await ultra.connect()
    const errors: Error[] = []
    ultra.emitter.on('error', (err: Error) => { errors.push(err) })

    // act
    await ultra.disconnect()

    // assert
    expect(natives[0].close).toHaveBeenCalledTimes(1)
    expect(ultra.isConnected()).toBe(false)
    expect(adapter.portInfo).toBeNull()
    expect(errors).toEqual([])
  })

  test('emits one error event when the port is lost', async () => {
    // arrange
    await ultra.connect()
    const errors: Error[] = []
    ultra.emitter.on('error', (err: Error) => { errors.push(err) })

    // act
    natives[0].onData(new Error('serial port disconnected (EOF)'), new Uint8Array())
    await new Promise(resolve => setTimeout(resolve, 10))

    // assert
    expect(errors.map(err => err.message)).toEqual(['serial port disconnected (EOF)'])
    expect(ultra.isConnected()).toBe(false)
    expect(natives[0].close).toHaveBeenCalledTimes(1)
  })
})
