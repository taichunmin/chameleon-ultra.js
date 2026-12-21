import { describe, expect, test } from 'vitest'
import { MfuMaxPage, NxpMfuType, TagType } from './enums'

describe('MfuMaxPage', () => {
  test.each([
    // physical page count, keyed by an emulable `TagType`
    { expected: 16, key: TagType.MF0_ICU1, name: 'TagType.MF0_ICU1' },
    { expected: 48, key: TagType.MF0_ICU2, name: 'TagType.MF0_ICU2' },
    { expected: 20, key: TagType.MF0_UL11, name: 'TagType.MF0_UL11' },
    { expected: 41, key: TagType.MF0_UL21, name: 'TagType.MF0_UL21' },
    { expected: 20, key: TagType.NTAG_210, name: 'TagType.NTAG_210' },
    { expected: 41, key: TagType.NTAG_212, name: 'TagType.NTAG_212' },
    { expected: 45, key: TagType.NTAG_213, name: 'TagType.NTAG_213' },
    { expected: 135, key: TagType.NTAG_215, name: 'TagType.NTAG_215' },
    { expected: 231, key: TagType.NTAG_216, name: 'TagType.NTAG_216' },
    // physical page count, keyed by an identified `NxpMfuType`
    { expected: 48, key: NxpMfuType.UL_C, name: 'NxpMfuType.UL_C' },
    { expected: 16, key: NxpMfuType.UL, name: 'NxpMfuType.UL' },
    { expected: 20, key: NxpMfuType.UL_EV1_48, name: 'NxpMfuType.UL_EV1_48' },
    { expected: 41, key: NxpMfuType.UL_EV1_128, name: 'NxpMfuType.UL_EV1_128' },
    { expected: 45, key: NxpMfuType.NTAG_213, name: 'NxpMfuType.NTAG_213' },
    { expected: 135, key: NxpMfuType.NTAG_215, name: 'NxpMfuType.NTAG_215' },
    { expected: 231, key: NxpMfuType.NTAG_216, name: 'NxpMfuType.NTAG_216' },
  ])('MfuMaxPage.get($name) = $expected', ({ expected, key }) => {
    expect(MfuMaxPage.get(key)).toBe(expected)
  })

  // Both key spaces answer the same question, so a product named under both must have the same count under each.
  test.each([
    { emu: TagType.MF0_ICU1, name: 'MIFARE Ultralight', nxp: NxpMfuType.UL },
    { emu: TagType.MF0_ICU2, name: 'MIFARE Ultralight C', nxp: NxpMfuType.UL_C },
    { emu: TagType.MF0_UL11, name: 'MIFARE Ultralight EV1 48bytes', nxp: NxpMfuType.UL_EV1_48 },
    { emu: TagType.MF0_UL21, name: 'MIFARE Ultralight EV1 128bytes', nxp: NxpMfuType.UL_EV1_128 },
    { emu: TagType.NTAG_210, name: 'NTAG 210', nxp: NxpMfuType.NTAG_210 },
    { emu: TagType.NTAG_212, name: 'NTAG 212', nxp: NxpMfuType.NTAG_212 },
    { emu: TagType.NTAG_213, name: 'NTAG 213', nxp: NxpMfuType.NTAG_213 },
    { emu: TagType.NTAG_215, name: 'NTAG 215', nxp: NxpMfuType.NTAG_215 },
    { emu: TagType.NTAG_216, name: 'NTAG 216', nxp: NxpMfuType.NTAG_216 },
  ])('$name has the same page count under either key space', ({ emu, nxp }) => {
    expect(MfuMaxPage.get(emu)).toBe(MfuMaxPage.get(nxp))
  })
})
