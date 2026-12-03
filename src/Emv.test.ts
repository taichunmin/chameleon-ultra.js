import { Buffer } from '@taichunmin/buffer'
import { describe, expect, test } from 'vitest'
import { EMV_PPSE_NAME, EmvDump, EmvTlv, emvBuildDolData, emvParseDol } from './Emv'

function t (tag: number, value: string | EmvTlv[]): EmvTlv {
  return typeof value === 'string' ? new EmvTlv(tag, Buffer.from(value, 'hex')) : EmvTlv.fromChildren(tag, value)
}

function ok (tlv: EmvTlv): Buffer {
  return Buffer.concat([tlv.toBuffer(), Buffer.from('9000', 'hex')])
}

const AID = 'A0000000031010'
const ppseFci = t(0x6F, [
  t(0x84, EMV_PPSE_NAME.toString('hex')),
  t(0xA5, [t(0xBF0C, [t(0x61, [t(0x4F, AID), t(0x87, '01')])])]),
])
const aidFci = t(0x6F, [
  t(0x84, AID),
  t(0xA5, [t(0x50, Buffer.from('VISA CREDIT').toString('hex')), t(0x9F38, '9F66049F02069F37045F2A02')]),
])
const gpo = t(0x77, [t(0x82, '2000'), t(0x94, '08010100'), t(0x9F36, '0042')])
const rec = t(0x70, [
  t(0x57, '4761739001010010D30122011143804400000F'),
  t(0x5F20, Buffer.from('DOE/JOHN ').toString('hex')),
  t(0x5F24, '301231'),
  t(0x5A, '4761739001010010'),
])
const antiColl = {
  uid: Buffer.from('01020304', 'hex'),
  atqa: Buffer.from('0400', 'hex'),
  sak: Buffer.of(0x20),
  ats: Buffer.from('0578807002', 'hex'),
}
const pairs = [
  { cmd: Buffer.from('00A404000E325041592E5359532E444446303100', 'hex'), resp: ok(ppseFci) },
  { cmd: Buffer.from(`00A4040007${AID}00`, 'hex'), resp: ok(aidFci) },
  { cmd: Buffer.from('80A8000002830000', 'hex'), resp: ok(gpo) },
  { cmd: Buffer.from('00B2010C00', 'hex'), resp: ok(rec) },
  { cmd: Buffer.from('00B2020C00', 'hex'), resp: Buffer.from('6A83', 'hex') },
]

describe('EmvTlv', () => {
  test('.parse() with nested, multi-byte tag, long length and padding', () => {
    const value = Buffer.alloc(200, 0x11)
    const buf = Buffer.concat([
      Buffer.from('00', 'hex'),
      t(0x70, [t(0x9F38, '9F6604'), new EmvTlv(0x90, value)]).toBuffer(),
      Buffer.from('FF', 'hex'),
    ])
    const [actual, ...rest] = EmvTlv.parse(buf)
    expect(rest).toEqual([])
    expect(actual.tagHex).toBe('70')
    expect(actual.value.subarray(0, 3).toString('hex')).toBe('9f3803')
    expect(actual.children?.[0]).toMatchObject({ tag: 0x9F38, name: 'Processing Options Data Object List (PDOL)', format: 'dol' })
    expect(actual.children?.[1].value).toEqual(value)
    expect(actual.toBuffer()).toEqual(buf.subarray(1, -1))
    expect(actual.find(0x90)?.value.length).toBe(200)
  })

  test('.parse() reads FF-prefixed tag but skips FF padding', () => {
    const actual = EmvTlv.parse(Buffer.from('FFFF8101010000FF', 'hex'))
    expect(actual.map(tlv => [tlv.tagHex, tlv.value.toString('hex')])).toEqual([['FF8101', '00']])
  })

  test('.parse() throws on truncated value', () => {
    expect(() => EmvTlv.parse(Buffer.from('5A0812', 'hex'))).toThrow('Invalid TLV value')
  })

  test('.encodeLength()', () => {
    expect(EmvTlv.encodeLength(0x7F).toString('hex')).toBe('7f')
    expect(EmvTlv.encodeLength(0x80).toString('hex')).toBe('8180')
    expect(EmvTlv.encodeLength(0x100).toString('hex')).toBe('820100')
  })
})

describe('DOL', () => {
  test('emvParseDol()', () => {
    expect(emvParseDol(Buffer.from('9F66049F02069F37045F2A02', 'hex'))).toEqual([
      { tag: 0x9F66, length: 4 },
      { tag: 0x9F02, length: 6 },
      { tag: 0x9F37, length: 4 },
      { tag: 0x5F2A, length: 2 },
    ])
  })

  test('emvBuildDolData() pads numeric on the left and others on the right', () => {
    const actual = emvBuildDolData(Buffer.from('9F66049F02069F3704DF0102', 'hex'), {
      '9F66': Buffer.from('26', 'hex'),
      '9f02': Buffer.from('0100', 'hex'),
      '9F37': Buffer.from('0102030405', 'hex'),
    })
    expect(actual.toString('hex')).toBe('26000000' + '000000000100' + '01020304' + '0000')
  })
})

describe('EmvDump', () => {
  test('.fromApduPairs()', () => {
    const [dump, ...rest] = EmvDump.fromApduPairs(antiColl, pairs)
    expect(rest).toEqual([])
    expect(dump.aid.toString('hex')).toBe(AID.toLowerCase())
    expect(dump.ppse?.toBuffer()).toEqual(ppseFci.toBuffer())
    expect(dump.gpo?.toBuffer()).toEqual(gpo.toBuffer())
    expect(dump.records).toMatchObject([{ sfi: 1, recordNum: 1, offline: 0 }])
    expect(dump.afl).toEqual([{ sfi: 1, start: 1, end: 1, offline: 0 }])
    expect(dump.summary).toEqual({
      aid: AID,
      label: 'VISA CREDIT',
      pan: '4761739001010010',
      expiry: '2030-12',
      cardholderName: 'DOE/JOHN',
    })
  })

  test('.fromApduPairs() creates one dump per Application', () => {
    const aid2 = 'A0000000032010'
    const dumps = EmvDump.fromApduPairs(antiColl, [
      ...pairs,
      { cmd: Buffer.from(`00A4040007${aid2}00`, 'hex'), resp: ok(t(0x6F, [t(0x84, aid2)])) },
    ])
    expect(dumps.map(d => d.aid.toString('hex').toUpperCase())).toEqual([AID, aid2])
    expect(dumps[1].ppse).toBe(dumps[0].ppse)
  })

  test('#toJson() default layout round-trip', () => {
    const [dump] = EmvDump.fromApduPairs(antiColl, pairs)
    const json = dump.toJson()
    expect(json.Card.Contactless).toEqual({
      Communication: 'iso14443-4a',
      UID: '01 02 03 04',
      ATQA: '00 04',
      SAK: '20',
      ATS: '05 78 80 70 02 A5 46',
    })
    expect(json.Application.GPO).toEqual({ name: 'Response Message Template Format 2', tag: '77', length: '0F', value: '82 02 20 00 94 04 08 01 01 00 9F 36 02 00 42' })
    expect(json.Application.Records[0]).toMatchObject({ SFI: '01', RecordNum: '01', Offline: '00' })
    expect(json.ApplicationData).toEqual({ AIP: '20 00', AFL: '08 01 01 00' })

    const actual = EmvDump.fromJson(JSON.parse(JSON.stringify(json)))
    expect(actual.toJson()).toEqual(json)
    expect(actual.atqa).toEqual(antiColl.atqa)
    expect(actual.ats).toEqual(antiColl.ats)
  })

  test('#toJson() extract layout round-trip', () => {
    const [dump] = EmvDump.fromApduPairs(antiColl, pairs)
    const json = dump.toJson({ extract: true })
    expect(json.Application.GPO).toEqual({
      name: 'Response Message Template Format 2',
      tag: '77',
      Childs: [
        { appdata: 'AIP' },
        { appdata: 'AFL' },
        { appdata: 'ATC' },
      ],
    })
    expect(json.ApplicationData).toMatchObject({ PAN: '47 61 73 90 01 01 00 10', ATC: '00 42', ApplicationLabel: '56 49 53 41 20 43 52 45 44 49 54' })

    const actual = EmvDump.fromJson(JSON.parse(JSON.stringify(json)))
    expect(actual.toJson()).toEqual(dump.toJson())
  })

  test('.fromJson() ChameleonUltra CLI layout', () => {
    const actual = EmvDump.fromJson({
      File: { Created: 'chameleon emv scan' },
      Card: { Contactless: { UID: '01 02 03 04', ATQA: '04 00', SAK: '20', ATS: '05 78 80 70 02' } },
      PPSE: { AID: '32 50 41 59 2E 53 59 53 2E 44 44 46 30 31', FCITemplate: { tag: '6F', length: '0F', value: '84 0E 32 50 41 59 2E 53 59 53 2E 44 44 46 30 31' } },
      Application: {
        AID: 'A0 00 00 00 03 10 10',
        FCITemplate: { tag: '6F', length: '09', value: '84 07 A0 00 00 00 03 10 10' },
        GPO: { tag: '77', length: '0A', value: '82 02 20 00 94 04 08 01 01 00' },
        Records: [{ SFI: '01', RecordNum: '01', Offline: '01', Data: { tag: '70', length: '0A', value: '5A 08 47 61 73 90 01 01 00 10' } }],
      },
    })
    expect(actual.atqa.toString('hex')).toBe('0400')
    expect(actual.ats.toString('hex')).toBe('0578807002')
    expect(actual.records[0].offline).toBe(1)
    expect(actual.summary.pan).toBe('4761739001010010')
  })

  test('#toStaticResponses()', () => {
    const [dump] = EmvDump.fromApduPairs(antiColl, pairs)
    const actual = dump.toStaticResponses()
    expect(actual.map(({ label, cmd }) => [label, cmd.toString('hex').toUpperCase()])).toEqual([
      ['SELECT PPSE', '00A404000E325041592E5359532E4444'],
      ['SELECT AID', `00A4040007${AID}`],
      ['GPO', '80A80000'],
      ['READ RECORD SFI=1 REC=1', '00B2010C'],
    ])
    expect(actual[2].resp).toEqual(ok(gpo))
  })

  test('#toStaticResponses() keeps only the loaded Application in PPSE', () => {
    const aid2 = 'A0000000032010'
    const ppse2 = t(0x6F, [
      t(0x84, EMV_PPSE_NAME.toString('hex')),
      t(0xA5, [t(0xBF0C, [t(0x61, [t(0x4F, AID), t(0x87, '01')]), t(0x61, [t(0x4F, aid2), t(0x87, '02')])])]),
    ])
    const dumps = EmvDump.fromApduPairs(antiColl, [
      { cmd: pairs[0].cmd, resp: ok(ppse2) },
      ...pairs.slice(1),
      { cmd: Buffer.from(`00A4040007${aid2}00`, 'hex'), resp: ok(t(0x6F, [t(0x84, aid2)])) },
    ])
    const actual = dumps[1].toStaticResponses()[0].resp
    expect(actual).toEqual(ok(t(0x6F, [
      t(0x84, EMV_PPSE_NAME.toString('hex')),
      t(0xA5, [t(0xBF0C, [t(0x61, [t(0x4F, aid2), t(0x87, '02')])])]),
    ])))
    expect(dumps[1].ppse?.toBuffer()).toEqual(ppse2.toBuffer())
  })
})
