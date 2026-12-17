import { Buffer } from '@taichunmin/buffer'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { ChameleonUltra } from '../ChameleonUltra'
import WebbleAdapter from './WebbleAdapter'

// A bootloader with the DFU service. The browser refuses writes longer than `bt.refuseAbove`.
function fakeBluetooth (sizes: number[]): any {
  const bt: any = { refuseAbove: Infinity }
  const char = (uuid: string): any => ({
    uuid,
    addEventListener: vi.fn(),
    startNotifications: vi.fn(async () => {}),
    writeValueWithResponse: vi.fn(async () => {}),
    writeValueWithoutResponse: vi.fn(async (ab: ArrayBuffer) => {
      if (ab.byteLength > bt.refuseAbove) throw new Error('GATT write refused')
      sizes.push(ab.byteLength)
    }),
  })
  const serv = {
    uuid: '0000fe59-0000-1000-8000-00805f9b34fb',
    getCharacteristics: async () => [char('8ec90001-f315-4f60-9fb8-838830daea50'), char('8ec90002-f315-4f60-9fb8-838830daea50')],
  }
  const gatt: any = {
    connected: false,
    connect: async () => { gatt.connected = true; return gatt },
    disconnect: () => { gatt.connected = false },
    getPrimaryServices: async () => [serv],
  }
  const device = { name: 'CU-TEST', id: 'test', gatt, addEventListener: vi.fn() }
  return Object.assign(bt, { getAvailability: async () => true, requestDevice: async () => device })
}

describe('WebbleAdapter', () => {
  const image = Buffer.alloc(500)
  let bluetooth: any
  let sizes: number[]
  let ultra: ChameleonUltra

  beforeEach(async () => {
    sizes = []
    bluetooth = fakeBluetooth(sizes)
    ultra = new ChameleonUltra()
    const adapter = new WebbleAdapter()
    adapter.bluetooth = bluetooth
    await ultra.use(adapter)
  })

  test('writes a DFU object in 244-byte packets', async () => {
    // arrange
    await ultra.connect()

    // act
    await ultra.port!.dfuWriteObject!(image)

    // assert
    expect(sizes).toEqual([244, 244, 12])
  })

  test('drops to 20-byte packets when the browser refuses a 244-byte write', async () => {
    // arrange
    bluetooth.refuseAbove = 20
    await ultra.connect()

    // act
    await ultra.port!.dfuWriteObject!(image.subarray(0, 50))
    await ultra.port!.dfuWriteObject!(image.subarray(0, 50))

    // assert
    expect(sizes).toEqual([20, 20, 10])
  })

  test('drops to 20-byte packets when the same object is sent a third time', async () => {
    // arrange
    await ultra.connect()

    // act
    for (let i = 0; i < 3; i++) await ultra.port!.dfuWriteObject!(image.subarray(100, 150))

    // assert
    expect(sizes).toEqual([50, 50, 20, 20, 10])
  })

  test('starts at 244-byte packets again after a reconnect', async () => {
    // arrange
    bluetooth.refuseAbove = 20
    await ultra.connect()
    await ultra.port!.dfuWriteObject!(image.subarray(0, 50))
    await ultra.disconnect()
    bluetooth.refuseAbove = Infinity
    sizes.length = 0
    await ultra.connect()

    // act
    await ultra.port!.dfuWriteObject!(image.subarray(0, 50))

    // assert
    expect(sizes).toEqual([50])
  })
})
