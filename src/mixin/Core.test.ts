import { expect, test } from 'vitest'
import { ChameleonUltra, calcUltraMaxItemSize } from '../ChameleonUltra'
import Debug from '../plugin/Debug'

test('calcUltraMaxItemSize()', async () => {
  expect(calcUltraMaxItemSize()).toBe(512)
  expect(calcUltraMaxItemSize(6)).toBe(85)
  expect(calcUltraMaxItemSize(6, 10)).toBe(83)
  expect(calcUltraMaxItemSize(6, 1024)).toBe(0)
  expect(calcUltraMaxItemSize(undefined, 10)).toBe(502)
})

test('use(new Debug()) keeps $emitDebug callable', async () => {
  const ultra = new ChameleonUltra()
  await ultra.use(new Debug())
  expect(() => { ultra.$emitDebug('test', 'hello') }).not.toThrow()
})
