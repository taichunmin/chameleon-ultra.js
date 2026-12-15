import { Buffer } from '@taichunmin/buffer'
import { describe, expect, test } from 'vitest'
import { SlipDecodeTransformer, slipEncode } from './SlipEncoder'

describe('SlipEncoder', () => {
  test('slipEncode() escapes END and ESC and ends with END', () => {
    // arrange
    const frame = Buffer.from('01c002db03', 'hex')

    // act
    const actual = slipEncode(frame, Buffer)

    // assert
    expect(actual.toString('hex')).toBe('01dbdc02dbdd03c0')
  })

  test('SlipDecodeTransformer decodes consecutive frames', async () => {
    // arrange
    const frames = [Buffer.from('01c002', 'hex'), Buffer.from('db03', 'hex')]
    const encoded = Buffer.concat(frames.map(frame => slipEncode(frame, Buffer)))
    const decoded: string[] = []

    // act
    const stream = new ReadableStream({ start: ctrl => { ctrl.enqueue(encoded); ctrl.close() } })
      .pipeThrough(new TransformStream(new SlipDecodeTransformer(Buffer)))
    for await (const chunk of stream as any) decoded.push(chunk.toString('hex'))

    // assert
    expect(decoded).toEqual(['01c002', 'db03'])
  })
})
