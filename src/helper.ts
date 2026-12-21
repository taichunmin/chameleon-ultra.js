import { Buffer } from '@taichunmin/buffer'
import * as _ from 'lodash-es'
import { type Class } from 'type-fest'

/** @inline */
export type MiddlewareComposeFn = (ctx: Record<string, any>, next: () => Promise<unknown>) => Promise<unknown>

enum MiddlewareStatus {
  PENDING,
  STARTED,
  FINISHED,
  ERROR,
}

export function middlewareCompose (middlewares: MiddlewareComposeFn[]): (ctx?: Record<string, any>, next?: MiddlewareComposeFn) => Promise<unknown> {
  // 型態檢查
  if (!_.isArray(middlewares)) throw new TypeError('Middleware stack must be an array!')
  if (_.some(middlewares, fn => !_.isFunction(fn))) throw new TypeError('Middleware must be composed of functions!')

  return async (context = {}, next?: MiddlewareComposeFn) => {
    const cloned = [...middlewares, ...(_.isFunction(next) ? [next] : [])]
    if (cloned.length === 0) return
    const executed = _.times(cloned.length + 1, () => MiddlewareStatus.PENDING)
    const dispatch = async (cur: number): Promise<unknown> => {
      if (executed[cur] !== MiddlewareStatus.PENDING) throw new Error(`middleware[${cur}] called multiple times`)
      if (cur >= cloned.length) {
        executed[cur] = MiddlewareStatus.FINISHED
        return
      }
      try {
        executed[cur] = MiddlewareStatus.STARTED
        const result = await cloned[cur](context, async () => await dispatch(cur + 1))
        if (executed[cur + 1] === MiddlewareStatus.STARTED) throw new Error(`next() in middleware[${cur}] should be awaited`)
        executed[cur] = MiddlewareStatus.FINISHED
        return result
      } catch (err) {
        executed[cur] = MiddlewareStatus.ERROR
        if (_.isString(err.stack)) err.stack = err.stack.replace(/at async dispatch[^\n]+\n[^\n]+\n\s*/g, '')
        throw err
      }
    }
    return await dispatch(0)
  }
}

export async function sleep (ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined
  await new Promise(resolve => { timer = setTimeout(resolve, ms) })
  if (timer !== undefined) {
    clearTimeout(timer)
    timer = undefined
  }
}

export function versionCompare (str1: string, str2: string): number {
  const tmp = _.map([str1, str2], (str, idx) => {
    const matched = _.trim(str).match(/^(?:(\d+)[.]?)(?:(\d+)[.]?)?(?:(\d+)[.]?)?/)
    if (_.isNil(matched)) throw new Error(`invalid version: str${idx + 1} = ${str}`)
    return _.map(matched.slice(1), v => _.isNil(v) ? 0 : _.toSafeInteger(v))
  })
  for (let i = 0; i < 3; i++) {
    if (tmp[0][i] > tmp[1][i]) return 1
    if (tmp[0][i] < tmp[1][i]) return -1
  }
  return 0
}

/** Copies the instance members of `mixins` onto `target.prototype`, keeping their property descriptors. */
export function applyMixins (target: abstract new (...args: any[]) => any, mixins: Array<abstract new (...args: any[]) => any>): void {
  for (const mixin of mixins) {
    for (const key of Object.getOwnPropertyNames(mixin.prototype)) {
      if (key === 'constructor') continue
      Object.defineProperty(target.prototype, key, Object.getOwnPropertyDescriptor(mixin.prototype, key) as PropertyDescriptor)
    }
  }
}

export function bufUnpackToClass <T> (buf: Buffer, format: string, Type: Class<T>): T {
  return new Type(...buf.unpack<ConstructorParameters<typeof Type>>(format))
}

export function bufIsLenOrFail (buf: Buffer, len: number | number[], name: string): void {
  if (!_.isArray(len)) {
    if (Buffer.isBuffer(buf) && buf.length === len) return
    throw new TypeError(`${name} must be a Buffer with length of ${len}.`)
  } else {
    if (Buffer.isBuffer(buf) && _.includes(len, buf.length)) return
    throw new TypeError(`${name} must be a Buffer with length of ${_.join(len, ' or ')}.`)
  }
}

export function readByteAtBit (buf: Buffer, bitOffset: number): number {
  return (buf.readUInt16BE(bitOffset >>> 3) >>> (8 - (bitOffset & 7))) & 0xFF
}

export function writeByteAtBit (buf: Buffer, bitOffset: number, val: number): void {
  const [offset, shift] = [bitOffset >>> 3, 8 - (bitOffset & 7)]
  buf.writeUInt16BE((buf.readUInt16BE(offset) & ~(0xFF << shift)) | ((val & 0xFF) << shift), offset)
}

export function toUpperHex (buf: Buffer): string {
  return _.toUpper(buf.toString('hex'))
}

/** Parse a keys `.dic` string into keys of `bytesPerKey` bytes, stripping `#` comments, blank lines and duplicates. */
export function keysFromDict (dict: string, bytesPerKey: number): Buffer[] {
  if (!_.isString(dict)) throw new TypeError('dict must be a string')
  dict = dict.replaceAll(/(\r?\n)+/g, '\n').replaceAll(/#[^\n]*\n?/msg, '')
  const keys = Buffer.from(dict, 'hex').chunk(bytesPerKey)
  return _.uniqWith(_.filter(keys, key => key.length === bytesPerKey), Buffer.equals)
}

/**
 * The JSON of a proxmark3 dump, however the caller had it to hand.
 * @throws Throws an error if the input is neither an object nor something `JSON.parse` accepts.
 */
export function pm3JsonOrFail (pm3Json: unknown): Record<string, any> {
  if (ArrayBuffer.isView(pm3Json)) pm3Json = Buffer.fromView(pm3Json)
  if (Buffer.isBuffer(pm3Json)) pm3Json = pm3Json.toString('utf8')
  if (_.isString(pm3Json)) pm3Json = JSON.parse(pm3Json)
  if (!_.isObject(pm3Json)) throw new TypeError('invalid type of pm3Json')
  return pm3Json as Record<string, any>
}
