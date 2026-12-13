import { Buffer } from '@taichunmin/buffer'
import { expect, test } from 'vitest'

/** Asserts every decoder throws a `must be a ... Buffer` TypeError for `input`. */
export function testDecodersRejectInput (decoders: Record<string, (buf: Buffer) => unknown>, input: unknown): void {
  const label = Buffer.isBuffer(input) ? `Buffer(${input.length})` : JSON.stringify(input)
  test.each(Object.entries(decoders))(`%s(${label}) should throw TypeError`, (name, fn) => {
    expect(() => fn(input as Buffer)).toThrow(TypeError)
    expect(() => fn(input as Buffer)).toThrow(/must be a.*Buffer/)
  })
}
