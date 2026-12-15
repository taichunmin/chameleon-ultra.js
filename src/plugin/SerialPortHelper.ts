import { type Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { DfuOp } from '../enums'
import { type SerialPortInfo, type SerialPortOption, type UltraSerialPort } from '../types'
import { SlipDecodeTransformer, slipEncode } from './SlipEncoder'

// https://github.com/RfidResearchGroup/ChameleonUltra/blob/main/resource/tools/enter_dfu.py
const SERIALPORT_FILTERS = [
  { vendorId: '6868', productId: '8686' }, // Chameleon Ultra
  { vendorId: '1915', productId: '521f' }, // Chameleon Ultra DFU
]

/** Lowercase vendorId/productId and keep ChameleonUltra ports only. */
export function normalizeUltraPorts (infos: SerialPortInfo[]): SerialPortInfo[] {
  return _.chain(infos)
    .map(({ vendorId, productId, ...others }): SerialPortInfo => ({
      ...others,
      vendorId: _.isNil(vendorId) ? undefined : _.toLower(vendorId),
      productId: _.isNil(productId) ? undefined : _.toLower(productId),
    }))
    .filter(info => _.some(SERIALPORT_FILTERS, filter => _.isMatch(info, filter)))
    .value()
}

export function isDfuPort (info: SerialPortInfo): boolean {
  return _.isMatch(info, SERIALPORT_FILTERS[1])
}

export async function pickUltraPort (infos: SerialPortInfo[], opts: SerialPortOption): Promise<SerialPortInfo> {
  if (_.isEmpty(infos)) throw new Error('device not found')
  const path = opts.path ?? (await (opts.devicePicker ?? devicePickerDefault)(infos))?.path
  const info = _.isNil(path) ? undefined : _.find(infos, { path })
  if (_.isNil(info)) throw new Error('device not found')
  return info
}

async function devicePickerDefault (infos: SerialPortInfo[]): Promise<SerialPortInfo | undefined> {
  return _.find(infos, info => isDfuPort(info)) ?? _.find(infos, info => _.isMatch(info, SERIALPORT_FILTERS[0]))
}

/** Wrap a raw byte stream pair into a DFU port with SLIP framing. */
export function createDfuPort (args: {
  Buffer: typeof Buffer
  isOpen: () => boolean
  readable: ReadableStream<Buffer>
  writable: WritableStream<Buffer>
}): UltraSerialPort {
  const { Buffer: Buffer1, readable, writable } = args
  const writeFrames = async (frames: Iterable<Buffer>): Promise<void> => {
    const writer = writable.getWriter()
    try {
      for (const frame of frames) await writer.write(slipEncode(frame, Buffer1))
    } finally {
      writer.releaseLock()
    }
  }
  return {
    isOpen: args.isOpen,
    isDfu: () => true,
    readable: readable.pipeThrough(new globalThis.TransformStream(new SlipDecodeTransformer(Buffer1) as any)),
    writable: new globalThis.WritableStream<Buffer>({ write: async chunk => { await writeFrames([chunk]) } }),
    dfuWriteObject: async (buf: Buffer, mtu?: number): Promise<void> => {
      if (_.isNil(mtu)) throw new Error('mtu is required')
      const mtu1 = Math.trunc((mtu - 1) / 2) - 1 // mtu before slipEncode
      await writeFrames(_.map(buf.chunk(mtu1), chunk => Buffer1.concat([Buffer1.of(DfuOp.OBJECT_WRITE), chunk])))
    },
  }
}
