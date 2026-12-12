import { Buffer } from '@taichunmin/buffer'
import { constants, generateKeyPairSync, privateEncrypt } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { EMV_PPSE_NAME, EMV_WELL_KNOWN_AIDS, EmvCaKeys, EmvDump, EmvTlv, emvBuildDolData, emvDefaultTerminalData, emvParseDol, emvReadApplications } from './Emv'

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

  test('emvBuildDolData() pads numeric tags missing from EmvTags on the left', () => {
    const actual = emvBuildDolData(Buffer.from('9F1A029F35029F2103', 'hex'), {
      '9F1A': Buffer.from('36', 'hex'),
      '9F35': Buffer.from('22', 'hex'),
      '9F21': Buffer.from('1234', 'hex'),
    })
    expect(actual.toString('hex')).toBe('0036' + '0022' + '001234')
  })

  test('emvDefaultTerminalData() asks JCB for EMV mode', () => {
    const actual = emvBuildDolData(Buffer.from('9F5201', 'hex'), emvDefaultTerminalData())
    expect(actual.toString('hex')).toBe('02')
  })
})

describe('emvReadApplications()', () => {
  test('reads PPSE, SELECT AID, GPO and records in AFL', async () => {
    // arrange
    const aid = Buffer.from('A0000000031010', 'hex')
    const tlv = (tag: number, hex: string): EmvTlv => new EmvTlv(tag, Buffer.from(hex, 'hex'))
    const ppse = EmvTlv.fromChildren(0x6F, [new EmvTlv(0x84, EMV_PPSE_NAME), EmvTlv.fromChildren(0xA5, [EmvTlv.fromChildren(0xBF0C, [EmvTlv.fromChildren(0x61, [new EmvTlv(0x4F, aid)])])])])
    const fci = EmvTlv.fromChildren(0x6F, [new EmvTlv(0x84, aid), EmvTlv.fromChildren(0xA5, [tlv(0x9F38, '9F6604')])])
    const resps = [ppse.toBuffer(), fci.toBuffer(), tlv(0x80, '0000 08010200').toBuffer(), tlv(0x70, '5A00').toBuffer(), tlv(0x70, '5F2400').toBuffer()]
    const cmds: string[] = []

    // act
    const pairs = await emvReadApplications(async cmd => {
      cmds.push(cmd.toString('hex').toUpperCase())
      return Buffer.concat([resps.shift() ?? new Buffer(), Buffer.from('9000', 'hex')])
    }, { terminalData: { '9F66': Buffer.from('26000000', 'hex') } })

    // assert
    expect(pairs).toHaveLength(5)
    expect(cmds).toEqual([
      '00A404000E325041592E5359532E444446303100',
      '00A4040007A000000003101000',
      '80A8000006830426000000' + '00',
      '00B2010C00',
      '00B2020C00',
    ])
  })

  test('tries the well-known AIDs when PPSE lists none', async () => {
    // act
    const pairs = await emvReadApplications(async () => Buffer.from('6A82', 'hex'))

    // assert
    expect(pairs).toHaveLength(1 + EMV_WELL_KNOWN_AIDS.length)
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

  test('#toJson() keeps an empty ATS empty', () => {
    const [dump] = EmvDump.fromApduPairs({ ...antiColl, ats: new Buffer() }, pairs)
    const json = dump.toJson()
    expect(json.Card.Contactless.ATS).toBe('')
    expect(EmvDump.fromJson(json).ats.length).toBe(0)
  })

  test('.fromJson() rejects an invalid UID length', () => {
    const [dump] = EmvDump.fromApduPairs(antiColl, pairs)
    const json = dump.toJson()
    json.Card.Contactless.UID = '01 02 03 04 05'
    expect(() => EmvDump.fromJson(json)).toThrow('UID')
  })

  test('.fromApduPairs() uses DF Name when a partial AID is selected without PPSE', () => {
    const aid = 'A000000025010402'
    const [dump] = EmvDump.fromApduPairs(antiColl, [
      { cmd: pairs[0].cmd, resp: Buffer.from('6A82', 'hex') },
      { cmd: Buffer.from('00A4040006A0000000250100', 'hex'), resp: ok(t(0x6F, [t(0x84, aid)])) },
    ])
    expect(dump.summary.aid).toBe(aid)
    expect(dump.toStaticResponses()[0].cmd.toString('hex').toUpperCase()).toBe(`00A4040008${aid}`)
  })

  test('.fromApduPairs() keeps the AID listed in PPSE even if DF Name is longer', () => {
    const [dump] = EmvDump.fromApduPairs(antiColl, [
      pairs[0],
      { cmd: pairs[1].cmd, resp: ok(t(0x6F, [t(0x84, `${AID}01`)])) },
    ])
    expect(dump.summary.aid).toBe(AID)
  })

  test('reads PPSE tags only from the entry of the Application', () => {
    const aid2 = 'A0000000041010'
    const ascii = (str: string): string => Buffer.from(str).toString('hex')
    const dumps = EmvDump.fromApduPairs(antiColl, [
      {
        cmd: pairs[0].cmd,
        resp: ok(t(0x6F, [
          t(0x84, EMV_PPSE_NAME.toString('hex')),
          t(0xA5, [t(0xBF0C, [
            t(0x61, [t(0x4F, AID), t(0x9F12, ascii('APP ONE')), t(0x9F2A, '03')]),
            t(0x61, [t(0x4F, aid2), t(0x50, ascii('APP TWO')), t(0x9F2A, '02')]),
          ])]),
        ])),
      },
      ...[AID, aid2].map(aid => ({ cmd: Buffer.from(`00A4040007${aid}00`, 'hex'), resp: ok(t(0x6F, [t(0x84, aid)])) })),
    ])
    expect(dumps.map(d => d.toJson().Application.KernelID)).toEqual(['03', '02'])
    expect(dumps.map(d => d.summary.label)).toEqual(['APP ONE', 'APP TWO'])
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

  describe('#toJson() public keys', () => {
    const newKey = (): { modulus: Buffer, sign: (data: Buffer) => Buffer } => {
      const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 1024, publicExponent: 3 })
      return {
        modulus: Buffer.from(privateKey.export({ format: 'jwk' }).n as string, 'base64url'),
        sign: data => Buffer.from(privateEncrypt({ key: privateKey, padding: constants.RSA_NO_PADDING }, data)),
      }
    }
    const [ca, issuer, icc] = [newKey(), newKey(), newKey()]
    const pan = '5413330089010434'
    const certify = (signer: typeof ca, format: string, id: string, modulus: Buffer): { cert: Buffer, rem: Buffer } => {
      const head = Buffer.from(`6A${format}${id}123000000101018001`, 'hex')
      const size = 128 - head.length - 21
      return {
        cert: signer.sign(Buffer.concat([head, modulus.subarray(0, size), Buffer.alloc(20), Buffer.of(0xBC)])),
        rem: modulus.subarray(size),
      }
    }
    const issuerCert = certify(ca, '02', '541333FF', issuer.modulus)
    const iccCert = certify(issuer, '04', `${pan}FFFF`, icc.modulus)
    const newDump = (cardPan: string): EmvDump => new EmvDump({
      ...antiColl,
      aid: Buffer.from('A0000000041010', 'hex'),
      records: [{
        sfi: 1,
        recordNum: 1,
        offline: 0,
        data: t(0x70, [
          t(0x5A, cardPan),
          t(0x8F, 'EE'),
          new EmvTlv(0x90, issuerCert.cert),
          new EmvTlv(0x92, issuerCert.rem),
          t(0x9F32, '03'),
          new EmvTlv(0x9F46, iccCert.cert),
          new EmvTlv(0x9F48, iccCert.rem),
          t(0x9F47, '03'),
        ]),
      }],
    })
    const colon = (buf: Buffer): string => buf.toString('hex').replace(/..(?=.)/g, '$&:')

    beforeAll(() => { EmvCaKeys.set('A000000004EE', ['03', ca.modulus.toString('base64url')]) })
    afterAll(() => { EmvCaKeys.delete('A000000004EE') })

    test('recovers issuer and ICC public keys', () => {
      const appData = newDump(pan).toJson().ApplicationData
      const zeros = colon(Buffer.alloc(20))
      expect(appData.RID).toBe('A0 00 00 00 04')
      expect(appData.IssuerPublicKeyModulus.replaceAll(' ', '').toLowerCase()).toBe(issuer.modulus.toString('hex'))
      expect(appData.IssuerPublicKeyDec).toBe(`a0:00:00:00:04 ee 301231 rsa 03 ${colon(issuer.modulus)} sha1 ${zeros}`)
      expect(appData.ICCPublicKeyModulus.replaceAll(' ', '').toLowerCase()).toBe(icc.modulus.toString('hex'))
      expect(appData.ICCPublicKeyDec).toBe(`a0:00:00:00:04 ee 301231 rsa 03 ${colon(icc.modulus)} sha1 ${zeros}`)
    })

    test('skips certificates of another PAN', () => {
      expect(newDump('4761739001010010').toJson().ApplicationData).toBeUndefined()
      expect(Object.keys(newDump('5413330089010442').toJson().ApplicationData)).toEqual(['RID', 'IssuerPublicKeyDec', 'IssuerPublicKeyModulus'])
    })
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
