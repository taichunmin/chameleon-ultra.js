import { Buffer } from '@taichunmin/buffer'
import crc16a from '@taichunmin/crc/crc16a'
import * as _ from 'lodash-es'
import {
  type EmvApduPair,
  type EmvDumpSummary,
  type EmvDumpToJsonOpts,
  type EmvStaticResponse,
  type EmvTagFormat,
  type EmvTerminalData,
  type Hf14aAntiCollData,
} from './types'

/** `2PAY.SYS.DDF01`, the name of the contactless Proximity Payment System Environment. */
export const EMV_PPSE_NAME = /* @__PURE__ */ Buffer.from('2PAY.SYS.DDF01')

/** AIDs to try when PPSE lists no Application: Visa, Mastercard, Maestro, Amex, JCB, Discover, UnionPay. */
export const EMV_WELL_KNOWN_AIDS = ['A0000000031010', 'A0000000041010', 'A0000000043060', 'A00000002501', 'A0000000651010', 'A0000001523010', 'A000000333010101', 'A000000333010102', 'A000000333010103']

const SW_OK = 0x9000

// numeric in EMV Book 3 but not in the PM3 tag formats: date, country code, time, terminal type
const EMV_DOL_NUMERIC = /* @__PURE__ */ new Set([0x9A, 0x9F1A, 0x9F21, 0x9F35])

// generated from proxmark3 client/src/emv/emv_tags.c
export const EmvTags = /* @__PURE__ */ new Map<number, [name: string, format: EmvTagFormat]>([
  [0x6, ['Object Identifier (OID)', 'generic']],
  [0x41, ['Country code and national data', 'generic']],
  [0x42, ['Issuer Identification Number (IIN)', 'generic']],
  [0x4F, ['Application Dedicated File (ADF) Name', 'generic']],
  [0x50, ['Application Label', 'string']],
  [0x51, ['File reference data element', 'generic']],
  [0x52, ['Command APDU', 'generic']],
  [0x53, ['Discretionary data (or template)', 'generic']],
  [0x56, ['Track 1 Data', 'generic']],
  [0x57, ['Track 2 Equivalent Data', 'generic']],
  [0x5A, ['Application Primary Account Number (PAN)', 'generic']],
  [0x61, ['Application Template', 'generic']],
  [0x6F, ['File Control Information (FCI) Template', 'generic']],
  [0x70, ['READ RECORD Response Message Template', 'generic']],
  [0x71, ['Issues Script Template 1', 'generic']],
  [0x72, ['Issues Script Template 2', 'generic']],
  [0x73, ['Directory Discretionary Template', 'generic']],
  [0x77, ['Response Message Template Format 2', 'generic']],
  [0x80, ['Response Message Template Format 1', 'generic']],
  [0x81, ['Amount, Authorised (Binary)', 'generic']],
  [0x82, ['Application Interchange Profile', 'bitmask']],
  [0x83, ['Command Template', 'generic']],
  [0x84, ['Dedicated File (DF) Name', 'generic']],
  [0x86, ['Issuer Script Command', 'generic']],
  [0x87, ['Application Priority Indicator', 'generic']],
  [0x88, ['Short File Identifier (SFI)', 'generic']],
  [0x89, ['Authorisation Code', 'generic']],
  [0x8A, ['Authorisation Response Code', 'generic']],
  [0x8C, ['Card Risk Management Data Object List 1 (CDOL1)', 'dol']],
  [0x8D, ['Card Risk Management Data Object List 2 (CDOL2)', 'dol']],
  [0x8E, ['Cardholder Verification Method (CVM) List', 'cvmList']],
  [0x8F, ['Certification Authority Public Key Index', 'generic']],
  [0x90, ['Issuer Public Key Certificate', 'generic']],
  [0x91, ['Issuer Authentication Data', 'generic']],
  [0x92, ['Issuer Public Key Remainder', 'generic']],
  [0x93, ['Signed Static Application Data', 'generic']],
  [0x94, ['Application File Locator (AFL)', 'afl']],
  [0x95, ['Terminal Verification Results', 'generic']],
  [0x97, ['Transaction Certificate Data Object List (TDOL)', 'generic']],
  [0x98, ['Transaction Certificate (TC) Hash Value', 'generic']],
  [0x99, ['Transaction Personal Identification Number (PIN) Data', 'generic']],
  [0x9A, ['Transaction Date', 'yymmdd']],
  [0x9B, ['Transaction Status Information', 'generic']],
  [0x9C, ['Transaction Type', 'numeric']],
  [0x9D, ['Directory Definition File (DDF) Name', 'generic']],
  [0xA5, ['File Control Information (FCI) Proprietary Template', 'generic']],
  [0x5F20, ['Cardholder Name', 'string']],
  [0x5F24, ['Application Expiration Date', 'yymmdd']],
  [0x5F25, ['Application Effective Date', 'yymmdd']],
  [0x5F28, ['Issuer Country Code', 'numeric']],
  [0x5F2A, ['Transaction Currency Code', 'numeric']],
  [0x5F2D, ['Language Preference', 'string']],
  [0x5F30, ['Service Code', 'numeric']],
  [0x5F34, ['Application Primary Account Number (PAN) Sequence Number', 'numeric']],
  [0x5F36, ['Transaction Currency Exponent', 'numeric']],
  [0x5F50, ['Issuer URL', 'string']],
  [0x5F53, ['International Bank Account Number (IBAN)', 'generic']],
  [0x5F54, ['Bank Identifier Code (BIC)', 'generic']],
  [0x5F55, ['Issuer Country Code (alpha2 format)', 'string']],
  [0x5F56, ['Issuer Country Code (alpha3 format)', 'string']],
  [0x9F01, ['Acquirer Identifier', 'numeric']],
  [0x9F02, ['Amount, Authorised (Numeric)', 'numeric']],
  [0x9F03, ['Amount, Other (Numeric)', 'numeric']],
  [0x9F04, ['Amount, Other (Binary)', 'numeric']],
  [0x9F05, ['Application Discretionary Data', 'generic']],
  [0x9F07, ['Application Usage Control', 'bitmask']],
  [0x9F08, ['Application Version Number', 'generic']],
  [0x9F09, ['Application Version Number - terminal', 'generic']],
  [0x9F0A, ['Application Selection Registered Proprietary Data', 'generic']],
  [0x9F0B, ['Cardholder Name Extended', 'string']],
  [0x9F0D, ['Issuer Action Code - Default', 'bitmask']],
  [0x9F0E, ['Issuer Action Code - Denial', 'bitmask']],
  [0x9F0F, ['Issuer Action Code - Online', 'bitmask']],
  [0x9F10, ['Issuer Application Data', 'generic']],
  [0x9F11, ['Issuer Code Table Index', 'numeric']],
  [0x9F12, ['Application Preferred Name', 'string']],
  [0x9F13, ['Last Online Application Transaction Counter (ATC) Register', 'generic']],
  [0x9F14, ['Lower Consecutive Offline Limit', 'generic']],
  [0x9F15, ['Merchant Category Code', 'numeric']],
  [0x9F16, ['Merchant Identifier', 'string']],
  [0x9F17, ['Personal Identification Number (PIN) Try Counter', 'generic']],
  [0x9F18, ['Issuer Script Identifier', 'generic']],
  [0x9F19, ['Token Requestor ID', 'generic']],
  [0x9F1A, ['Terminal Country Code', 'generic']],
  [0x9F1B, ['Terminal Floor Limit', 'generic']],
  [0x9F1C, ['Terminal Identification', 'string']],
  [0x9F1D, ['Terminal Risk Management Data', 'generic']],
  [0x9F1E, ['Interface Device (IFD) Serial Number', 'string']],
  [0x9F1F, ['Track 1 Discretionary Data', 'string']],
  [0x9F20, ['Track 2 Discretionary Data', 'string']],
  [0x9F21, ['Transaction Time', 'generic']],
  [0x9F22, ['Certification Authority Public Key Index - Terminal', 'generic']],
  [0x9F23, ['Upper Consecutive Offline Limit', 'generic']],
  [0x9F24, ['Payment Account Reference (PAR)', 'generic']],
  [0x9F25, ['Last 4 Digits of PAN', 'generic']],
  [0x9F26, ['Application Cryptogram', 'generic']],
  [0x9F27, ['Cryptogram Information Data', 'cid']],
  [0x9F2A, ['Kernel Identifier', 'generic']],
  [0x9F2D, ['ICC PIN Encipherment Public Key Certificate', 'generic']],
  [0x9F2E, ['ICC PIN Encipherment Public Key Exponent', 'generic']],
  [0x9F2F, ['ICC PIN Encipherment Public Key Remainder', 'generic']],
  [0x9F32, ['Issuer Public Key Exponent', 'generic']],
  [0x9F33, ['Terminal Capabilities', 'generic']],
  [0x9F34, ['Cardholder Verification Method (CVM) Results', 'generic']],
  [0x9F35, ['Terminal Type', 'generic']],
  [0x9F36, ['Application Transaction Counter (ATC)', 'generic']],
  [0x9F37, ['Unpredictable Number', 'generic']],
  [0x9F38, ['Processing Options Data Object List (PDOL)', 'dol']],
  [0x9F39, ['Point-of-Service (POS) Entry Mode', 'numeric']],
  [0x9F3A, ['Amount, Reference Currency', 'generic']],
  [0x9F3B, ['Application Reference Currency', 'numeric']],
  [0x9F3C, ['Transaction Reference Currency Code', 'numeric']],
  [0x9F3D, ['Transaction Reference Currency Exponent', 'numeric']],
  [0x9F40, ['Additional Terminal Capabilities', 'generic']],
  [0x9F41, ['Transaction Sequence Counter', 'numeric']],
  [0x9F42, ['Application Currency Code', 'numeric']],
  [0x9F43, ['Application Reference Currency Exponent', 'numeric']],
  [0x9F44, ['Application Currency Exponent', 'numeric']],
  [0x9F45, ['Data Authentication Code', 'generic']],
  [0x9F46, ['ICC Public Key Certificate', 'generic']],
  [0x9F47, ['ICC Public Key Exponent', 'generic']],
  [0x9F48, ['ICC Public Key Remainder', 'generic']],
  [0x9F49, ['Dynamic Data Authentication Data Object List (DDOL)', 'dol']],
  [0x9F4A, ['Static Data Authentication Tag List', 'generic']],
  [0x9F4B, ['Signed Dynamic Application Data', 'generic']],
  [0x9F4C, ['ICC Dynamic Number', 'generic']],
  [0x9F4D, ['Log Entry', 'generic']],
  [0x9F4E, ['Merchant Name and Location', 'string']],
  [0x9F4F, ['Log Format', 'dol']],
  [0x9F50, ['Offline Accumulator Balance', 'generic']],
  [0x9F51, ['Application Currency Code / DRDOL', 'generic']],
  [0x9F52, ['Application Default Action (ADA) / Terminal Compatibility Indicator', 'generic']],
  [0x9F53, ['Transaction Category Code', 'generic']],
  [0x9F54, ['DS ODS Card', 'generic']],
  [0x9F55, ['Mobile Support Indicator / Issuer Authentication Flags', 'generic']],
  [0x9F56, ['Issuer Authentication Indicator', 'generic']],
  [0x9F57, ['Issuer Country Code', 'generic']],
  [0x9F58, ['Consecutive Transaction Counter Limit (CTCL)', 'generic']],
  [0x9F59, ['Consecutive Transaction Counter Upper Limit (CTCUL)', 'generic']],
  [0x9F5A, ['Application Program Identifier', 'generic']],
  [0x9F5B, ['Issuer Script Results', 'generic']],
  [0x9F5C, ['Cumulative Total Transaction Amount Upper Limit (CTTAUL)', 'generic']],
  [0x9F5D, ['Application Capabilities Information', 'generic']],
  [0x9F5E, ['Data Storage Identifier', 'generic']],
  [0x9F5F, ['DS Slot Availability', 'generic']],
  [0x9F60, ['CVC3 (Track1)', 'generic']],
  [0x9F61, ['CVC3 (Track2)', 'generic']],
  [0x9F62, ['PCVC3 (Track1)', 'generic']],
  [0x9F63, ['PUNATC (Track1)', 'generic']],
  [0x9F64, ['NATC (Track1)', 'generic']],
  [0x9F65, ['PCVC3 (Track2)', 'generic']],
  [0x9F66, ['PUNATC (Track2) / Terminal Transaction Qualifiers (TTQ)', 'bitmask']],
  [0x9F67, ['NATC (Track2) / MSD Offset', 'generic']],
  [0x9F68, ['Cardholder verification method list (PayPass)', 'generic']],
  [0x9F69, ['Card Authentication Related Data (UDOL)', 'dol']],
  [0x9F6A, ['Unpredictable Number', 'numeric']],
  [0x9F6B, ['Track 2 Data', 'generic']],
  [0x9F6C, ['Card Transaction Qualifiers (CTQ)', 'bitmask']],
  [0x9F6D, ['Mag-stripe Application Version Number (Reader)', 'generic']],
  [0x9F6E, ['Form Factor Indicator', 'generic']],
  [0x9F6F, ['DS Slot Management Control', 'generic']],
  [0x9F70, ['Protected Data Envelope 1', 'generic']],
  [0x9F71, ['Protected Data Envelope 2', 'generic']],
  [0x9F72, ['Protected Data Envelope 3', 'generic']],
  [0x9F73, ['Protected Data Envelope 4', 'generic']],
  [0x9F74, ['Protected Data Envelope 5', 'generic']],
  [0x9F75, ['Unprotected Data Envelope 1', 'generic']],
  [0x9F76, ['Unprotected Data Envelope 2', 'generic']],
  [0x9F77, ['Unprotected Data Envelope 3', 'generic']],
  [0x9F78, ['Unprotected Data Envelope 4', 'generic']],
  [0x9F79, ['Unprotected Data Envelope 5', 'generic']],
  [0x9F7C, ['Merchant Custom Data / Customer Exclusive Data (CED)', 'generic']],
  [0x9F7D, ['DS Summary 1', 'generic']],
  [0x9F7E, ['Application Life Cycle Data', 'generic']],
  [0x9F7F, ['DS Unpredictable Number', 'generic']],
  [0xBF0C, ['File Control Information (FCI) Issuer Discretionary Data', 'generic']],
  [0xDF20, ['Issuer Proprietary Bitmap (IPB)', 'generic']],
  [0xDF3E, ['?', 'bitmask']],
  [0xDF4B, ['POS Cardholder Interaction Information', 'generic']],
  [0xDF60, ['VISA Log Entry', 'generic']],
  [0xDF61, ['DS Digest H', 'generic']],
  [0xDF62, ['DS ODS Info', 'generic']],
  [0xDF63, ['DS ODS Term', 'generic']],
  [0xDF8104, ['Balance Read Before Gen AC', 'generic']],
  [0xDF8105, ['Balance Read After Gen AC', 'generic']],
  [0xDF8106, ['Data Needed', 'generic']],
  [0xDF8107, ['CDOL1 Related Data', 'generic']],
  [0xDF8108, ['DS AC Type', 'generic']],
  [0xDF8109, ['DS Input (Term)', 'generic']],
  [0xDF810A, ['DS ODS Info For Reader', 'generic']],
  [0xDF810B, ['DS Summary Status', 'generic']],
  [0xDF810C, ['Kernel ID', 'generic']],
  [0xDF810D, ['DSVN Term', 'generic']],
  [0xDF810E, ['Post-Gen AC Put Data Status', 'generic']],
  [0xDF810F, ['Pre-Gen AC Put Data Status', 'generic']],
  [0xDF8110, ['Proceed To First Write Flag', 'generic']],
  [0xDF8111, ['PDOL Related Data', 'generic']],
  [0xDF8112, ['Tags To Read', 'generic']],
  [0xDF8113, ['DRDOL Related Data', 'generic']],
  [0xDF8114, ['Reference Control Parameter', 'generic']],
  [0xDF8115, ['Error Indication', 'generic']],
  [0xDF8116, ['User Interface Request Data', 'generic']],
  [0xDF8117, ['Card Data Input Capability', 'generic']],
  [0xDF8118, ['CVM Capability - CVM Required', 'generic']],
  [0xDF8119, ['CVM Capability - No CVM Required', 'generic']],
  [0xDF811A, ['Default UDOL', 'dol']],
  [0xDF811B, ['Kernel Configuration', 'generic']],
  [0xDF811C, ['Max Lifetime of Torn Transaction Log Record', 'generic']],
  [0xDF811D, ['Max Number of Torn Transaction Log Records', 'generic']],
  [0xDF811E, ['Mag-stripe CVM Capability - CVM Required', 'generic']],
  [0xDF811F, ['Security Capability', 'generic']],
  [0xDF8120, ['Terminal Action Code - Default', 'generic']],
  [0xDF8121, ['Terminal Action Code - Denial', 'generic']],
  [0xDF8122, ['Terminal Action Code - Online', 'generic']],
  [0xDF8123, ['Reader Contactless Floor Limit', 'generic']],
  [0xDF8124, ['Reader Contactless Transaction Limit (No On-device CVM)', 'generic']],
  [0xDF8125, ['Reader Contactless Transaction Limit (On-device CVM)', 'generic']],
  [0xDF8126, ['Reader CVM Required Limit', 'generic']],
  [0xDF8127, ['TIME_OUT_VALUE', 'generic']],
  [0xDF8128, ['IDS Status', 'generic']],
  [0xDF8129, ['Outcome Parameter Set', 'generic']],
  [0xDF812A, ['DD Card (Track1)', 'generic']],
  [0xDF812B, ['DD Card (Track2)', 'generic']],
  [0xDF812C, ['Mag-stripe CVM Capability - No CVM Required', 'generic']],
  [0xDF812D, ['Message Hold Time', 'generic']],
  [0xFF8101, ['Torn Record', 'generic']],
  [0xFF8102, ['Tags To Write Before Gen AC', 'generic']],
  [0xFF8103, ['Tags To Write After Gen AC', 'generic']],
  [0xFF8104, ['Data To Send', 'generic']],
  [0xFF8105, ['Data Record', 'generic']],
  [0xFF8106, ['Discretionary Data', 'generic']],
])

// PM3 `$.ApplicationData` names, client/src/emv/emvjson.c
const EmvAppDataName = /* @__PURE__ */ new Map<number, string>([
  [0x82, 'AIP'],
  [0x94, 'AFL'],
  [0x5A, 'PAN'],
  [0x5F34, 'PANSeqNo'],
  [0x5F24, 'ExpirationDate'],
  [0x5F25, 'EffectiveDate'],
  [0x5F28, 'IssuerCountryCode'],
  [0x50, 'ApplicationLabel'],
  [0x9F08, 'VersionNumber'],
  [0x9F42, 'CurrencyCode'],
  [0x5F2D, 'LanguagePreference'],
  [0x87, 'PriorityIndicator'],
  [0x9F36, 'ATC'],
  [0x5F20, 'CardholderName'],
  [0x9F38, 'PDOL'],
  [0x8C, 'CDOL1'],
  [0x8D, 'CDOL2'],
  [0x9F07, 'AUC'],
  [0x9F6C, 'CTQ'],
  [0x8E, 'CVMList'],
  [0x9F0D, 'IACDefault'],
  [0x9F0E, 'IACDeny'],
  [0x9F0F, 'IACOnline'],
  [0x8F, 'CertificationAuthorityPublicKeyIndex'],
  [0x9F32, 'IssuerPublicKeyExponent'],
  [0x92, 'IssuerPublicKeyRemainder'],
  [0x90, 'IssuerPublicKeyCertificate'],
  [0x9F47, 'ICCPublicKeyExponent'],
  [0x9F46, 'ICCPublicKeyCertificate'],
])
const EmvAppDataTag = /* @__PURE__ */ new Map(_.map([...EmvAppDataName], ([tag, name]) => [name, tag]))

/**
 * The published CA public keys of payment schemes. Key: RID and index, value: exponent in hex and modulus in base64url.
 *
 * Visa and Mastercard, including test keys:
 * - https://github.com/RfidResearchGroup/proxmark3/blob/382129205f01c63408923cb7d4f71a194d0a1e02/client/resources/capk.txt
 *
 * Others, without known test keys, SHA-1 checked and found in at least two of:
 * - https://www.eftlab.com/knowledge-base/list-of-ca-public-keys
 * - https://github.com/AdamLaurie/RFIDIOt/blob/109b1333b58762d0c3ef9edf2fadad0fe2be9a03/ChAP.py
 * - https://github.com/poynt/ElavonConvergeProcessor/blob/c35ea05dd554ca3caf449a3d9db56d99688f961b/configs/Poynt_L3_configs_override.xml
 * - https://github.com/jotsamikael/newland-emvcardreader/blob/be7d964348beb6153abad421fc3b85ef5c6b67d9/app/src/main/assets/emvCfg.xml
 * @hidden
 */
export const EmvCaKeys = /* @__PURE__ */ new Map<string, [exponent: string, modulus: string]>([
  // Visa
  ['A00000000301', ['03', 'xpYDQhPX2FRphFedHQ8OpRnP-N7_xCk1TPOocab3GD8SKNpcdHDAVThxAMuTWnEsTihk311kupP-fmPnHyWx5fUphXXr4cY6phdwaReRHcKnWsKLJRx-9A8jZZEkkLk5vKISSjCij1RALDSuyjMatn4eebKF3Vdxtdn_eepjC3U']],
  ['A00000000307', ['03', 'qJ8lpW-m2iWMjKi0BCfZJ7Sh601-oya7sS-X3tcK5eRID8nF6KlyF3EQocwxjQbS-PXEhErF-nmk3EcLsR7WNWmcFwgbkPG5hPEuksHFKSdtivjsfyhJIJfYzVvs6hb-QIj2z6tKG0IyihuZb5J4sLfjMRyl74VsL4iEdLg2EqguTgDQzUBppngxQEM9UHJf']],
  ['A00000000308', ['03', '2f1u111R0OMGZL0VcCPqof-oceTaZWcrhj0lXoHhN6Ud5PcrzJ5ErOEhJ_h-Jj06-d2c81ykp7AekHAAuoXSSVTC_KMHSCXd1MDI8YbLAg9oPgLy3q05aRM_BveEUWas61fKD8JgNEVGmBHSk7_vuvq1djGz3ZHnlr-FCiUBLxrjjwWqXE1tA7HcLlaGEnhZOLvJs806kQwdpVpakhis4PeiEod1JoLxWDKmeNbh7Qs']],
  ['A00000000309', ['03', 'nZEiSN4KTjnBp93j9tJYiZLBpAla-9GCTRunSEfyvEkm0u_ZBLS1SVTNGJpUxdEXllT4-bDSq18DV-tkL-2pXTkSxldpRfq4l-cGLKpEpKoGuP5uPboYr2rjc44wQp7pvgNCfJ1k9pX6jKtL_jdoU-o0rR12v8rRWQjAd__m3FUh7O9dJ4qW4m9XNZ_67aGUNLk38a2ZncXEHrEZNbRMGBAOhX9DGkpaa7ZRFPF0wte1n98jfWux3QkW5kTXCd7VZIFHfHXZXN1oJUYV93QOwH8zCsXWe811vyPSihQIJsAm296XGjfNPvm432RKw4UBBQHvxlCdekE']],
  ['A00000000392', ['03', 'mWr1b1aRh9CSk8FIEEUO2O4zVzl7GKJFjvqpLaO232UU7AYBlTGP1DvpuPDMZp4_hEBXy934vaGRu2RHO8jcmnMNuPa07eOSQYb_2bjHc1eJwjo2uguK9lNy61fqXYnn0U6ce2tVdGDxCIXaFqySPxWvN1jw8D69PFwslJy6MG20TmosB2xfZ-KB1-9WeF3E11lF5JHwGRiACp4txm9gCAVmzg2vjRfq1GrY4wokfJ8']],
  ['A00000000394', ['03', 'rNKxIwLuZE8_g1q9H8em9izOSP_sYiqo7wYr72-4uovGi79qtYcO7Vebw5c-EhMD00hBp5bW3LxB2_nlLEYJeVwMz37ob6HVywQQce0sUdIgL2PxFWxYqS04vGC99CThd24ryWSAeKA7NvtVQ3X8U9V8c_UWDqWfOvxTmOx7Z3WNZcm_94KLa4LUvhJKQWq3MBkUMR6kYsGfdx8xs7VzNgAN_3MtO4PeBwUtcwNU0pe-xyhx3M8OGT8XGron7kZMapdpCUPVm9q7Kifrcc7r2voRdgRkeP1i_sRS1co5MpZTCqP0GSet_kNKLfKuMFT4hAZXom4Pxhc']],
  ['A00000000395', ['03', 'vp4fpemoA4UpmcSrQy2yhgDc2dq3bfqqRzVaD-N7FQisa_OIYNPGwuWxKjyq8qcAWnJB66p3cREsdM-aBjRlL7yg5ZgMVKZHYeoQGhFODwtVcq3VfQELfJyIfhBMpO4Sctpm2Ze5qQtabWJKtsV-c8j5GQAOtfaEiY74w9vvszDGJmC-2I6njpCa_wX22mJ7']],
  // Mastercard
  ['A00000000400', ['03', 'nGvlrbELS-Pc4gmbSyEGcriWVuugkSBPYT7MYjvtycbXe2YOi67qf3zjDxsVOHmk42RZND0f5HrNvUH81xADDCuh2UYVl5gsbhvdCFVLcm9e_3kTzlnnnjVylcMh4m0Li-JwqUQjRcdT4qoqz8nTCFBgL-bKwAxt32uNnZtIebKCawQqB_DlrlJqPTxNIscrnqpS7tiJOGb4Zjh6wFoTmQ']],
  ['A00000000402', ['03', 'qZptPgcYie2eOgw5HGmwuAT8FgsrS91XDJLdWg9F9T6GIffJbEAiQmZzXh7hs8BiOK41BGMg_Y6B-M6z-LTJe5QJMKOsXnkAhtrUGmpPURe6HOJDilGsBT6wAq7YZtLEWP1zNZAhoSApoMBDBFwRZk_gIZ7GPBC_IVW7J4RgmhBkIdRRY3mXOMHDCQm7bG_lK7t2OXuXQM4GSmE_-EERhfCIQqQj6tIO3_v_HNbD_gyYIUeRmcJthXLMiv_wh6nD']],
  ['A00000000403', ['03', 'wkkHR_4X6wWEyI1HsWAnBBUK3IjFuZi9Wc4EPt6_D_7jCTrHlWrTtq1FVMbeGaF41topW-FdUiBkXjyBMWZvpL5bhP4THqRLA5MHY4uedKjEJWT4kqZN8csVcStzbjN08bu2gZNxYC2JcOl7kAeTx8KomkoWSaWb5oBXTdC2AUU']],
  ['A00000000404', ['03', 'ptpCg4elAtfd-3p00_QSvnYmJxl7JUNbeoFxanABV93Qb3zJnWyijCRwUn4sA2FrnFkhc1fCZ09YOzulx9zyg4aS0CPjViQgtGFcQ5ypfETcmiSc_Oezv7IvaCKMOvEzKapKYTz43YU1Ajc9YuSaslbSvBcSDlSu3O1tlqQoesxcBGd9SloyDbi-4vd15f7F']],
  ['A00000000405', ['03', 'uASKvDDJDZdjNlQ-P9cJHI_kgA34IO1V5-lIE-0AVVtXP-yj2Er2ExplHWbP9ChPsTtjXt0O5AF22L8Et_0ce6z5rHMn36qKpy0Q2zuOcLLd2BHLQZZSXqOGrMM8DZ1FdZFkacTk9T6OHJEsxhjLIt3nw1aOkAIua7p3AgLkUiot1iPRgOIVvR0VB_49yQyjENJ7PvzNj4PeMFLK0eSJOMaNCVqskbXzfii7Sex-1Zc']],
  ['A00000000406', ['03', 'yyb8gwtDeFsrzjfIHtM0Yi-WIvTImq5kEEayNTQziD8wf7fJdBYtpy96TsddnWVzNoZbjTAj09ZFZnYlyaB6a3oTfPDGQZiuOPwjgAb7JgP0H087udoTRycPL12MYG5CCVjF99UKcd4wFC9w3kaIibXjoIaVuTilD8mAOTqcvORK0tZPYwuzOtP19f1JXTHzeBjB2UBxNC4H8b7CGU9gNbpd7Tk2UA64Lf2m6K-2VbHvPQ1-v4a2bdnyn2sdMk_osmzjirIBPdE_YR56WU1nXEQyNQ6iRMw084c8ugZZKYeh1-hSrcIu9aLuKBMgMeSPdAN-OzSrdH8']],
  ['A000000004EF', ['03', 'oZHLh0c_KTSbXWCoiz6u4Jc6pvGggvNY2En93_nAkfiZ7al5LK8J7yj10iQEuIoik-67wZScQ76k1gz9h5oVOVROCeDwn2DwZbK_KhPsxwXz1Gi50zrnetnT8ZykDyPc9et8BNyPaeulZbHry0aGzSdHhVMP9vbp7kOqQ_2wLOANrsFce4_WqbOUurpBnT9tyF4WVpvo52mJaI7-ot8i_301wEMzjeqpgqArhm3lMoUZ67zW8DzdaGZzhH-E22UauGwozxRiVixXe4U1ZKKQyFVtgYUxJo0lzJikzGoL3__aLcyjqUyZhVnjB_3fkVAG2amHsH3a6zs']],
  ['A000000004F1', ['03', 'oNz0veGcNUa0tvBBTRdN3ilKq7uCjFqDTXOq4nyZsLBTqQJ4AHI5tkWf8LvNe0ucbFCsAs6RNo2hvSGq6tvGU0czfYm2j1yZoJ0FvgLdH4xbog4vE_sqJ8QdP4XK1c9maOdYUexm7b-YhR_U5CxEwdWfWYRwOyfVufIbj6DZMnn7v2ngkGQpCcnqJ_iYlZVBqmdX9fYkEE9uHTqVMvKm5RUVrq0bQ7PXg1CIovr6e-c']],
  ['A000000004F3', ['03', 'mPDHcPI4ZMLnZt8C0egz3_T_6S1pbhZC8KiMVpTGR50W2xU3v-KeT9xubor9Gw636gEkcjwzMXm_Gek_EGWLL3dugp6H2u2pyUqLM4IZmjUMB3l3yXr_CP0RMQrJUKcsPKUALvUT_MwobmRuPFOHU11QlRSzsybhI0-ctIw23dRLQW0jZUA0pm9AO6URxe-j']],
  ['A000000004F5', ['010001', 'pub7cheVBvhgzMqMJ_mc7NlMfU8xkdMDu-43SBx6oV8jO6dV6eQ3Y0Wppn55lL3BxoC7NSLYyT6wzMka0xrUUNow0zdmLRmsA-K0719uwYKC1JHhl2fXskVC397_b2IYVQNTIGm7s2nju5-xmsbxwwuX0knu52Tgusl_Jchz2XOVPlFTpCBku_q_0GpLtIaGC_ZjdAbJ_DaBOkp191wxzKn2n43lmt7O9r3n4HgA_L4DXTF2r4Rz4j6ao9_uIhGW0RSDAmd8cgz-JUSgPbVT5_G4QnuhzHKw8psS3-9MCB0HbTU-cYgKrf84Y1KvCreyjtSeHmctEfk']],
  ['A000000004F6', ['03', 'olpr14Ol72uPtvgwVcJg9fmeoWZ487kFPg9kmOgsP10ejDjxNYgBfisSs9j_b1AWf0ZEKRBynp5NGzc55QZ8Cseh9Eh-NfZ1vBbiMzFRZcsUK_2yXjAaYypUozceurZXLe6683DzN_BX7nO0rkbRqLxNqFPsPMEsjLwtoYMi1oUwxwsivaw1HdNgaK4yHhGr8mT001abtxIUVFAFVY3iYIPHNdt3Y2gXL-jC9chei1uJDMaCkR0t5x-mJriBf8zAiSK3A4afO66sFFnXfNhTdrw2GC9CODFNbEIS-91_I9M']],
  ['A000000004F7', ['010001', 'lOpi9tWDIONUwCKt3PBVnYzyBs2S6GlWSQXOIdcg-XG3rqN0gw6-F1cRWoXgiNQca3fPXsgh8wsdiQQXvy-jHlkI3tX6Z3-MexhK0JAo_d6WtqYQmFCqgAF16rzbu2hKlsLrY3nf6gjTL-IzH-EDIzrVjc2x5uB3y58k6uxcJa8']],
  ['A000000004F8', ['03', 'ofXhyb2GUL1Dq27la4ke90WcCiT6hPkSfRpsedSTD22xhS4lEPGLYc01Tbg6NWvRkLiKuN8EKE0CpCBKe2y3xVUZd6mzY3nKPeGgjmnzAclcwcIFBpWSdfQXI91dKSUpBXnlqVsN9jI_yOknPW-EkZjEmWIJFm2b_Jc8NhzIJuE']],
  ['A000000004F9', ['03', 'qZptPgcYie2eOgw5HGmwuAT8FgsrS91XDJLdWg9F9T6GIffJbEAiQmZzXh7hs8BiOK41BGMg_Y6B-M6z-LTJe5QJMKOsXnkAhtrUGmpPURe6HOJDilGsBT6wAq7YZtLEWP1zNZAhoSApoMBDBFwRZk_gIZ7GPBC_IVW7J4RgmhBkIdRRY3mXOMHDCQm7bG_lK7t2OXuXQM4GSmE_-EERhfCIQqQj6tIO3_v_HNbD_gyYIUeRmcJthXLMiv_wh6nD']],
  ['A000000004FA', ['03', 'qQ_NVaotXZlj417Q9EAXdpmDL0nGurFc2uV5S-k_k01EYtXRJ2LkjDi6g9hEXeqnQZWjAaECsvEU6toNGA7l56XHPgxOEfZ6Q92rXVVoOxR0zAYn9EuNMIikkv-q2tT0JCLQ5wE1NsPEmtPQ-ulkWbD2sbYFZTij1tRGQPlEZ7EIhn3sQPquzXQMAOK3qIUt']],
  // American Express
  ['A0000000250E', ['03', 'qpSoxtrST5ulaifAmwECCBlWi4GgJr6f0KNBbKmnEWbtUITtkc7UfdRX235svNU-VgvF30irw4CZO21Un1GWz6d9-yCgKWGI6Wmidy6MQUFmX4uyUWuix7X8kfjaBOjVEusPZBFRb7hvwCHOfpadqU0zk3kJpTpX-QfEDCIAnadTLLO-UJrhc7Oa1qAbpbuF']],
  ['A0000000250F', ['03', 'yNWsJ6Xh-4mXjHxkea-ZOrOADrJDmW-7KuJrZ7I6xILEt0YAWlGvp9LYPolPWRojV7MPhbhWJ_8V2hIpD3DwV2ZVK6Ea00txCfpJ3incsBCWcIdaF-qVVJ6SNHuUiqHwRXVt5Wtwfjhj5ZpsvpnBJy72X7Zsu0z_Bw82Ap3XYhiyEkJkW1HKdSrzfnC-GoT_MQedwASOkoiD7E-t1JenGThcK7vrxaZqpeVlXRgDTsU']],
  ['A00000002510', ['03', 'z5jf7bPTcnll7neXcjNV4HUcgdLT300Y66ufudSfOMjEqCa5ncneo_AQQ9S_Iqw1UOKWKlljmxMyFWQi94i5wW1AE179G6lBR3UFdeY2tuvGGHNMkcHRvz7cKkakOQFmjg_8E2d0CA6IgET2oeZdyaqoko2svrDbVeo1FGhsanMs71XuJ8-HfxEGUmlKDjSEyFXYgq4ZFnTiXCliBbu1mUVRdv3Xu8VJ8nul_jUzb34p5o14OXMZlDZjPGfuWmgPBRYO0S0WZeyD0Zl_EP0Fu9v5Qz6PeXruPp8Co0IorOknq-Yri5KBrQjT31xzeWhQRde6X83lhjc']],
  // CB
  ['A00000004204', ['03', '0CDPSBHQ8H5Fx4qshdpdnF9JnnCkDZ9_UZVLj4iN_oETOZhP93usmWeSxztQvyIOqGsBbafzOxd7N2WrlGmnhWRjEdZJ8MRo0pqiP2DRke3_1g16UYNDBkU6G8g5y4WOkfsQyOm7dJH7A2oNPOhKQuoEWilLguY8mm6uNg81vAskODidjXgPTHiDZNLTA0kx']],
  ['A00000004206', ['03', 'tUsQV6n-_eSrCwr4r7-b8N7Ol1rpSTka3eRU10Vc43e_Pl9aRRDHQ0fwHQKUkLHoNDZCCc9OieI6JCE10eYb8a9aHlx3CkY33ugWYXdb8Su48DNzJVN6rP5zUH6go85MMJvvQE7UXGkn-E_yUQGilSJLOfyJg5VKspG_9rReEr7N8q5ROxS91Ak4VFwg8qPZ']],
  ['A00000004207', ['03', 'um1bnNg1eekYZLa2aydMCmqymLzihCz6U7BwNW6tPny1iI_v_sG2V6m-Clr1dqjZjIii48mLsN6u5OrdsukAZqcDtUnsBIBU6Cy6ftsUvIwaWge-A-7Y8TUVgG-g8bn66W3kFCq9SrvIt8z33vvKs5xaErH-aMS97Snz0_Br9uWLqMtHSD-Susdpce-JWlf8Pm9Gv0P58byuT0L_ALG0X2zEf0r86ESo5881pJn6VO0']],
  ['A00000004208', ['03', '0-NGPUADnfFfpTDUNns7VYybGLNMlyJjMhRpgDQh6Bt13Zyl41eNxB-yTQ9Lhe9unb-uqkfiUzVCsuw5eigYd08rmzGcGM7qOoxmhw4xOC9YLSxmFkJS3UMSkgi285lVTFhOQ9P5hDg8uGaRtdgcnKkImiiaCLIs68-cDnuyRY_AV9nFbQubTmNrZKNZwH1D-DBbUCeFH_ykN4ilo4f-11DbrtYceFJN3i428JDFKRO_kJ3xov08F4yNLjAHyiymfOp88CrPiiKNvqdYmyzBkwWzwKZO_UckKm_ZWKOB767BkbeQqavbBD0asb24qrZtD-DcgqBzj6s']],
  // JCB
  ['A00000006510', ['03', 'mbY0ZO4LSVfk_SO_kj0SthRpuP_4gUNGsu1qeA-JiOqc8EM7weZV8F76ZtDJgJjyW2WdeiW4R4o25Il2DQcfVM33QWlI7XM9gWNJ2iqt2iJ-5Fk2IDy_YozQM6q6XlpuSuN_ustGEbQRPtQnUpxjb2wzBPir3W2a1mBRauh_fy3fHS-kTBZHJ-VrvJuiPAKF']],
  ['A00000006512', ['03', 'rfBc1MW0kLCHw0Z7DzBDdQQ4hIRhKIv-_WGY3Vdtw616fPoH26Eowkeo6rMNw6MLAvzX8cgWeWVGNib-_4qxqmGkua7wnuErAJhCoaugGttKKxcGaHgeyStg9gX9ErKypvH-c0vlEPYNxdGJ5AFFG2K04GhR7CDr_0UiqswunNyJvF2M3l1jPP13Ig_2u9SptEFHPMPG_vyNE-V8Pel-Emn6GfZVIVsjVj7R0YYNhoE']],
  ['A00000006514', ['03', 'ru1Vue4A4ezrBF9h0tqaZqtje0P7XNvbIqL7slvgYek344JE7lEy9TAUSj8miQfY_WSIY_Wpb-1-Qgiek0V63A4byJxYoNtyZ1-8R_7p_zPBat5tNBk2sGtqb1729mpO3Zgd912oOZwwU_Qw7KNCQ3wjr0I6IRrJ9Y6vCbD4N96dhscQnbFkZWGqWvAomvVRSsZLwtnTahebuKeXHiv6A6nkuEf9PWNSTUOg6AA1R7lKinXlGd8xd9CmC8C0urHqWaLLtNLWI1TpJunH075Bgegbpg-ChaiW0X2owyQkgbbEBXaaOdVHx07Z_5WnCnlgRrXv82aC3Ck']],
  // Discover and Diners Club
  ['A00000015203', ['03', 'vzISQb2_NYX_8qy4l3Lr0Y8shyFZ6qS8F5-wOhuFChp1j6LGhJ9I1MT_R-AqV1_BPo63esNxNQMMVgA2m1Vn06eq8CAVEV6YfmvlZrS0zAOk4rFs2QUWZ8LNDu9NdtJ6b3Rei760VJjtjDDiYW2029pLr41xmQzcIqijh6yyHdiOLMJ5YrMfvXhru1X54LBB']],
  ['A00000015204', ['03', 'ju7A1tOFf9VYKF5JtiOxCeZ3TgbpR2_hsvsnNoW1ojXpVYEK3bXNzCy24al6Bwidf94KVIvcYiFFyi3jxz1rFPKEs9wfoFb8D7KBi818hS8Ml5YxafAUg84aY_C_iZ1BKrZ8W73ItPb7mrtX6VElNj29j166qbdK25MgIFA0GDPe6OONKL0XXIOm6nIMJiaCvqvqjpVf5nvZwu_3y5qfRd1b2koe77FIvET_9o2TKf0']],
  ['A00000015205', ['03', '4SAOn0Qo63GlJta7RMlX8Y8nsgus6XgGHM7yNTLb6_r2VKFJcBwU5qKnwuysTJITW-PpJYMx3bCWfD0dN1uZbyW3eBHMzAahU7TOaZClGgJY6oQ37b63AcsfM1mT4_SEWLwRlLrSm_aD1fPsuYTjG3udL22Uezne3gJ57kW0fy89Tu75P5Jh-PWlca-_tWnBUDcKePZoPWh8tnd3ey56vvz8j1-TUBc2mX6DEO4P2Hr6xdp3K6J3-ItERZ_KVjVVAXzQ1mdxQ3-LZgiqGmZfiNhGQD5MQa_u25cpwrJRHP4ii1DBsVKypgu_YdiRPghiEAI6OqSZ5CM']],
  // Interac
  ['A00000027702', ['010001', '4P--53zuAq3ui0sATSb7RvrzzgM-O4dNc9CZqWagZXSXzuIU6V3yv1ydNZo7EMBc_JkpvvMHADb9Ga5mGxc-SGy8mwTksuLQ2CCcr1wgCSn6JSohvWmppHSIhEod5b-HKc5eXpIRcEe93p--cjl_2fw75FnY7Qb9bK3wr_Ock8wHsxLuKss9ShXpGfV0gc_v']],
  ['A00000027703', ['010001', '5RUFzOzdB5m6_glyAN9A_8IVSDa41n8emdTUFfc8BKn61zgl0yrlunf80CWXOTzk2BBLYBDVqPKPK0e7gpja_WPJwL72Kvk3JlYU4xriq0W2C5aNud7lVgLBafbBbUV5uqJHZVYDAKMFb4lLqP-lZtnM15RT2AS5faFPIfnDUo7YuKNoqfrPBcRsE6m6AgYYQl7xrPbLTdXc0FAnNQIRS1nukOvYM_cMLzJHQeeaGaE']],
  ['A00000027707', ['010001', 'ss6JcmtrLRaQoPjKdc0LaxrN--ZtU7oAxQC-YS-0IUI2hP8YaFVKdyIlgBLliO0c0gbGe7L3WY885n8jqIi47XQhxJouuiJN-9hm9i5ZM46fYm0N_UyazGJuQuwDde5CTJPl21dz_JjkrJ_N69BSGxUpXHl9yrtGecBVrDdKgbJFq_EJKj1G4czhCoT5_C_G7ZECUSFYnJqmi1a3-_DYa0yOPJwIQG27Rgm7_FMI8yWoJzy2028-CvdyUHv4oqn1p0m1r5jM6rKCbC2cKrkQOxurDekgmcgHJHfsVkBirDgYTGDa0pjvNS2S36BB3ePbJgzlMCtHp-k']],
  // UnionPay
  ['A00000033302', ['03', 'o3Z6vRtqpp1_P78owJLentHmWLpfCQmvehzNkHNztyEP3rFih7qOeOFSn0Q5dv0n-ZHsZ9leX06WsSfKsjlqlNbkXNpEykxIZ1cNawdUL41L-f-Xl125iRUV5m9SXSs8vrbWYr-2w_M46TsCFCv8RBc6N2TFaq3SAgdbJtwvn31650vX0A_QXuQwAyZj0npX']],
  ['A00000033303', ['03', 'sGJ97oeGT5wYwTuaHwJUSL8TxYOAyR9M66n5vLIU_4QU6bWdaroQ-UHHMxdo9HshJ5B9hX-jmq-M4CBF3QFhnWie5zHFURWb5-stUaNy_1a1VuXLL9424jBzpEyiFdbCbKaIR7OI45Ug4AJuYilLVX1kcEQMoK78lDjJI67JsgmNbToa9eix3jb0tTBAEJ2Jt3yvr3DCbGAavfWe7A_cipkIkUDNLoF-M1F1sDt6oz0']],
  ['A00000033304', ['03', 'vIU-a1Nl6J5-6TF8lLAtCrsNvZHAWiJKJVSqKe2fy52G65zLsyKleBH4YYiqxzUccr2e8ZbFoBrO96TrDSrWPZ5qwueDZUfLFZXGi8uv0PZyh2Dzp8p7lzAbfgIgGE78T2UwCNk84JjA2TtFIBCW0a3_TPH5_AKvdZ2ifNbf1teJsJnxbzeLYQAzTmPz018yUaXseGk3MfUjNRnNs4D1q4wPAnKOkdRpq9Dq4Nk7HMZs4SeynH13RBpJ0J_KXW2XYvx0wxu1Bsi648ea1sJXh3W5WVa1Nw0dBRnjeQazhHNiMyUejwmted--LGq_rayOTYYkMYwn2vE']],
  ['A00000033308', ['03', 'thZF7f1UmPskZEQDeg-hjA8QHr2O-lRXPObmp_v2PtIdZjQIUrAhHPXu9qHNmJ9mryGo6xnb2NvDcG0TU2Og1oPQRjBPWoNrwbxjKCGv56L3XaPFCsdMVFp1RWIgQTcWlmPPzAsG5n4hCeukG8Z_8gzIrIDXtu4alUZbOyZXUz6lbZLVOeUGQ2DqSFD-0tG_']],
  ['A00000033309', ['03', '6zdN_FqWtx0oY4de2i6vuWsbQ50-zgsYJqJnLu76eZAoZ3b4vZiaFRQadcOE38FP75JDqrMnB2Wb6eR5eiR8LwttmTcvOEr2L-I7xUvNxXqazR1VhcMD8gHvTouAavuAnbGj2xzREqyITxZKZ7mcfW5aim3x08rm1-09W-clst5K3iP6Z5v06xWpPYpuKcf_oacN4uVPWT2Qijv56712C7_cjbi1RJfmxb4OSk2sKeU']],
  ['A0000003330A', ['03', 'sqsbbprFWnWt_Vu8NEkOU8TDOB805g5_rCHMKybdNEYrZKb64kle0d04O4E4vqEA_5t6ERgX57mGmpdCsZ5cnaxW-LiCfxGwWgjsz56NXoWw98-mRO_z6beWaI844Abesh4QHAECiQOgYCOsWquGNfjjB6U6x0K9zmooP1hfSO8']],
  ['A0000003330B', ['03', 'z5_fRrNWN46a8xGw-YGyGh8i8lD7EfVclYcJ48ckGRgpNIMonq5oiglMAsNE4pmfMVpyhB9IniSxugBWz6s7R50OgmRSN13Nu2fpfsKqZvRgHXdP6u93WszGIb_rZfsAU_xfOSql4dTEGk3p_9_fEyfEu4dPH2Olme45Av6V5yn9eNQjTcfmzxq6uqP22ym38F0dkB0udqYGqMv__-y9kY-i0ni9tDsENPXUUTS-HCeB0VfVAf9D5fHEcJZ81XzlO2TYKXTIJ1k3xdhQKhJSqKXWCIolm2lPmGSNmvLLDv2dlDxp-JbUn6OXAhYqy1rym5C63gBbwVc']],
  ['A0000003330C', ['03', '3tnhvI50nK10lIS_tHJEW8gf-qiXB2SMNCqjDRvmDV7Q9s6rolxoPUUDyxHK-Ro5cnWTzyvuroAy76zET9-Nox1gBxOdRZXoZVx0lc9GqdWTqD48ZbLL8q8e6gLR-WlRqUZha1qyHKC_NNEtBfauGDUIp6x6RpE73OX9w5FMp1ABixMMpbrUmtjAIpGspc_9']],
  // eftpos Australia
  ['A000000384C2', ['03', 'i_1w_AVFZxi3AC8biJBAeACJ2Vlp8xYKOZm04FbSzvwAfTAzsChoZwye_khiQJbC_Q-n_a_cu0pjpM1xBql73Yzj9x8haK_LQjDywzSSRnpsGCtL-nbuYFsv7EtFGbWpJ2ffI4BeyHCJgOGMsInAZdA2rVfRluiKwVUhSPw7YrdxtrFE0o31rudPwxUhtpaJCaRj6gGEJh3XUSeKELfHRmhSCyU7aoYOVAZdK1Z3p1M']],
  ['A000000384C3', ['03', 'oaYragOT3k702dU2hMFOrtSogaJu5k29RVDrNYHgAygaQRf3v55WSP1eOIK8SrRrCl9IzfXC1Wx9FKTNadM3gABQwJlJdCN2KO-NdR4fq7qtc-1w9gSGkwtVpfPErrsrsa2qrjo3TQLxlCC9UoqxnJ0J_EG7gUDEBEOuLFokWTwhbpYEvg3Gm7sdH5jKdiEtXRtZ27kHORRcX5jH3v7L6R2kxZ-0DxWaJgoLBYhhol0LiNCz_9h87lLdKMex_-UKSbZhFmFdxFaWtKYeVjs83Tbj8q3P-1Dbw-goBBJ2nQBmKRcJaJOxwxnoEzoEPd8FroKlX67-wd8']],
  // RuPay
  ['A00000052403', ['03', '5wOpCP-uNzD4LlUIaaKUwf8dol8rU9LIuxj3cNrVBRNdA9XsjuOSZVAFHD1IV_b-24gsKIngsl84n3h0HykxqS1F06R-YoENMlNlOrCrNXDDXf0I0xZ7bbQu0o92UYb0KHza-dm60gvOLE7P7N0hjlDx_McYh4iC85NKb-tQLPytYVorLieaCGjdqUid-pzZ']],
  ['A00000052404', ['03', 'rAAZYk_ApyJwxohcwLPJFAw1H8_m-BRYgaJ3UDk0U9MmX2nnZYEy2NJT7fiZHiujK3gtOa3h_x_I8hH131GgAHx2GtmIJYe9ajauzTq7-UQwesl6LZBfq0icPhzNdt6euT7Pqyu4TzTncBGeNW3GNy2GhdqOuS_Kx7U8AWcQDkzfuYMNHEXnh-RMn2pC7BMaakzWa75Pk8qR_fFXx7IvxyIaY0jw7aYVEwKoDvd9bKU']],
  ['A00000052405', ['03', 'wE6AGANpiYqu9u53Qe3tJSOddlMBYUtbQaAIyjAJNY1ibYKLxfGx4EotwTZxASZpBdJiADvnR_0jHJsAEfLyshuo5MD0yl6T7Z27LpKrxFBXak61mtANylnIvzIw5LGdQ0UoccYhXYN2YzEN9DyuobmwjB9QCvG1UPYuGNcO7p6UdTIbzReZqxk-C8hJ2s6JKg5qH0L-B4bbMDRa4aDn5MS3FkDgO_0oMsSRp9g_O07004jN27dIwv0dnUqb9S_IVsugiNSydIRgAsI82nIsXP87H4IYoYQ7BCZHS9yS8vXjH78yHMF0gK0GnfVTgfLmAdXLp7hxJT8']],
  ['A00000052406', ['03', 'nYp1s2vL3yULh2FaRvbqNd41Im7qt7Rz19wKKLXfB1yDsndfIzN-bO42zP46ZWjJyCLW3oEplWWoKTSOA9R5tjG7GKJCmoWQxZf0RqPOo74ugiEG9D37uYHsDxEhkZyzX4XbozVcXn_zXysiH9Ze2-pB8jp6EJ-7xKd0p1bYm1k7GZ4enampkhfUvzH2fNqMThuB-io3fIO10c1q8fGIBEjP9I06Stu8f71zAGFQim6o_fxb1moulOM7g_geDlbPHJRz5EJu5DX56AE2dg2PStlGgFsDpnxVNhWC9a2PQEBDkvpMtPXCuvbiaFeh1glB49BVrNmsC-8']],
])

function bufToHex (buf: Buffer, sep: string = ''): string {
  return _.join(buf.toString('hex').match(/../g) ?? [], sep)
}

/** @hidden */
export function toSpacedHex (buf: Buffer): string {
  return bufToHex(buf, ' ').toUpperCase()
}

/** @hidden */
export function hexToBuf (hex: unknown, name: string): Buffer {
  if (!_.isString(hex)) throw new TypeError(`${name} must be a hex string`)
  const str = hex.replace(/\s+/g, '')
  if (!/^(?:[0-9a-fA-F]{2})*$/.test(str)) throw new TypeError(`${name} must be a hex string`)
  return Buffer.from(str, 'hex')
}

function uintToBuf (num: number): Buffer {
  const bytes: number[] = []
  do {
    bytes.unshift(num & 0xFF)
    num = Math.floor(num / 256)
  } while (num > 0)
  return Buffer.from(bytes)
}

function uintToHex (num: number): string {
  return bufToHex(uintToBuf(num)).toUpperCase()
}

// index after the BER tag starting at i
function berTagEnd (buf: Buffer, i: number): number {
  if ((buf[i++] & 0x1F) === 0x1F) {
    while (i < buf.length && (buf[i] & 0x80) !== 0) i++
    i++
  }
  return i
}

function selectCmd (name: Buffer): Buffer {
  return Buffer.pack(`!HH${name.length + 1}p`, 0x00A4, 0x0400, name)
}

function readRecordCmd (sfi: number, recordNum: number): Buffer {
  return Buffer.pack('!HBB', 0x00B2, recordNum, (sfi << 3) | 0x04)
}

/**
 * A BER-TLV data object as used by EMV.
 * @example
 * ```js
 * const { EmvTlv, Buffer } = window.ChameleonUltraJS
 * const [fci] = EmvTlv.parse(Buffer.from('6F0F840E325041592E5359532E4444463031', 'hex'))
 * console.log(fci.tagHex, fci.children[0].name) // 6F Dedicated File (DF) Name
 * ```
 */
export class EmvTlv {
  /** The tag number, e.g. `0x9F38`. */
  tag: number
  /** The raw value bytes. For a constructed object it is the encoded children. */
  value: Buffer
  /** The parsed children of a constructed object, `null` for primitive objects or unparsable values. */
  children: EmvTlv[] | null

  constructor (tag: number, value: Buffer, children: EmvTlv[] | null = null) {
    ;[this.tag, this.value, this.children] = [tag, value, children]
  }

  /**
   * Create a constructed object from its children.
   * @param tag - The tag number.
   * @param children - The children objects.
   */
  static fromChildren (tag: number, children: EmvTlv[]): EmvTlv {
    return new EmvTlv(tag, Buffer.concat(_.map(children, c => c.toBuffer())), children)
  }

  /**
   * Whether the tag is a constructed tag (bit 6 of the first tag byte).
   * @param tag - The tag number.
   */
  static isConstructedTag (tag: number): boolean {
    return (uintToBuf(tag)[0] & 0x20) !== 0
  }

  /**
   * Encode the length field of BER-TLV.
   * @param len - The length.
   */
  static encodeLength (len: number): Buffer {
    if (len < 0x80) return Buffer.of(len)
    const buf = uintToBuf(len)
    return Buffer.concat([Buffer.of(0x80 | buf.length), buf])
  }

  /**
   * Parse a sequence of BER-TLV objects. Padding bytes `0x00` and `0xFF` between objects are skipped, but `0xFF` followed by a tag byte starts a tag (e.g. `FF8101`).
   * @param buf - The bytes to parse.
   * @returns The parsed objects.
   * @throws When the bytes are not valid BER-TLV.
   */
  static parse (buf: Buffer): EmvTlv[] {
    if (!Buffer.isBuffer(buf)) throw new TypeError('buf must be a Buffer')
    const tlvs: EmvTlv[] = []
    let i = 0
    while (i < buf.length) {
      if (buf[i] === 0x00 || (buf[i] === 0xFF && [undefined, 0x00, 0xFF].includes(buf[i + 1]))) { i++; continue }
      const tagStart = i
      i = berTagEnd(buf, i)
      if (i > buf.length || i - tagStart > 4) throw new Error('Invalid TLV tag')
      const tag = buf.readUIntBE(tagStart, i - tagStart)
      if (i >= buf.length) throw new Error('Invalid TLV length')
      let len = buf[i++]
      if (len & 0x80) {
        const lenBytes = len & 0x7F
        if (lenBytes < 1 || lenBytes > 3 || i + lenBytes > buf.length) throw new Error('Invalid TLV length')
        len = buf.readUIntBE(i, lenBytes)
        i += lenBytes
      }
      if (i + len > buf.length) throw new Error('Invalid TLV value')
      const value = buf.subarray(i, i + len)
      i += len
      let children: EmvTlv[] | null = null
      if (EmvTlv.isConstructedTag(tag)) {
        try { children = EmvTlv.parse(value) } catch { children = null }
      }
      tlvs.push(new EmvTlv(tag, value, children))
    }
    return tlvs
  }

  /** The tag as uppercase hex without spaces, e.g. `9F38`. */
  get tagHex (): string { return uintToHex(this.tag) }

  /** The tag name from the EMV tag dictionary. */
  get name (): string | undefined { return EmvTags.get(this.tag)?.[0] }

  /** The value format from the EMV tag dictionary, `generic` for unknown tags. */
  get format (): EmvTagFormat { return EmvTags.get(this.tag)?.[1] ?? 'generic' }

  /** Whether this object is constructed. */
  get isConstructed (): boolean { return EmvTlv.isConstructedTag(this.tag) }

  /** Encode this object to BER-TLV bytes. */
  toBuffer (): Buffer {
    return Buffer.concat([uintToBuf(this.tag), EmvTlv.encodeLength(this.value.length), this.value])
  }

  /**
   * Depth-first search for the first object with the tag, including itself.
   * @param tag - The tag number.
   */
  find (tag: number): EmvTlv | undefined {
    if (this.tag === tag) return this
    for (const child of this.children ?? []) {
      const found = child.find(tag)
      if (!_.isNil(found)) return found
    }
  }
}

/**
 * Parse a Data Object List (DOL), e.g. PDOL `9F38`.
 * @param buf - The DOL bytes.
 * @returns The tags and lengths requested.
 */
export function emvParseDol (buf: Buffer): Array<{ tag: number, length: number }> {
  const entries: Array<{ tag: number, length: number }> = []
  let i = 0
  while (i < buf.length) {
    const tagStart = i
    i = berTagEnd(buf, i)
    if (i >= buf.length) throw new Error('Invalid DOL')
    entries.push({ tag: buf.readUIntBE(tagStart, i - tagStart), length: buf[i++] })
  }
  return entries
}

/**
 * Build the data for a DOL from Terminal Data. Missing tags are zero-filled.
 * @param dol - The DOL bytes.
 * @param terminalData - The Terminal Data, keyed by tag hex.
 */
export function emvBuildDolData (dol: Buffer, terminalData: EmvTerminalData): Buffer {
  const data = _.mapKeys(terminalData, (v, k) => k.replace(/\s+/g, '').toUpperCase())
  return Buffer.concat(_.map(emvParseDol(dol), ({ tag, length }) => {
    const val = data[uintToHex(tag)] ?? new Buffer()
    const buf = Buffer.alloc(length)
    if (EmvTags.get(tag)?.[1] === 'numeric' || EMV_DOL_NUMERIC.has(tag)) {
      const src = val.subarray(Math.max(0, val.length - length))
      buf.set(src, length - src.length)
    } else buf.set(val.subarray(0, length))
    return buf
  }))
}

/**
 * The default Terminal Data from Proxmark3 `emv_defparams.json` plus `9F52` for JCB, with today's date and a random unpredictable number.
 */
export function emvDefaultTerminalData (): EmvTerminalData {
  const now = new Date()
  const date = Buffer.from(_.map([now.getFullYear() % 100, now.getMonth() + 1, now.getDate()], n => _.padStart(`${n}`, 2, '0')).join(''), 'hex')
  return {
    '9A': date,
    '9C': Buffer.from('00', 'hex'),
    '9F02': Buffer.from('000000000100', 'hex'),
    '5F2A': Buffer.from('0980', 'hex'),
    '9F1A': Buffer.from('7275', 'hex'),
    '9F52': Buffer.from('02', 'hex'), // JCB, EMV mode
    '9F66': Buffer.from('26000000', 'hex'),
    '9F37': Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(4))),
    '9F6A': Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(4))),
  }
}

function respSw (resp: Buffer): number {
  return resp.length >= 2 ? resp.readUInt16BE(resp.length - 2) : 0
}

function parseRespTemplate (resp: Buffer): EmvTlv | null {
  if (respSw(resp) !== SW_OK) return null
  try {
    return EmvTlv.parse(resp.subarray(0, -2))[0] ?? null
  } catch {
    return null
  }
}

function gpoAipAfl (gpo: EmvTlv | null): { aip?: Buffer, afl?: Buffer } {
  if (_.isNil(gpo)) return {}
  if (gpo.tag === 0x80) return { aip: gpo.value.subarray(0, 2), afl: gpo.value.subarray(2) }
  return { aip: gpo.find(0x82)?.value, afl: gpo.find(0x94)?.value }
}

function parseAfl (afl?: Buffer): Array<{ sfi: number, start: number, end: number, offline: number }> {
  if (_.isNil(afl)) return []
  return _.map(afl.chunk(4).filter(c => c.length === 4), c => ({ sfi: c[0] >>> 3, start: c[1], end: c[2], offline: c[3] }))
}

/**
 * Read every Application of an EMV card: `SELECT PPSE`, then `SELECT AID`, `GET PROCESSING OPTIONS` and the `READ RECORD`s listed in AFL of each Application. The well-known AIDs are tried when PPSE lists none.
 * @param transceive - Send a command APDU and resolve the response APDU, including SW1 SW2.
 * @param opts.terminalData - Terminal Data to fill PDOL, merged over {@link emvDefaultTerminalData}.
 * @returns The command and response of each APDU in exchange order, for {@link EmvDump.fromApduPairs}.
 * @example
 * ```js
 * const { EmvDump, emvReadApplications } = window.ChameleonUltraJS
 * const pairs = await emvReadApplications(async cmd => await reader.transceive(cmd))
 * const dumps = EmvDump.fromApduPairs(antiColl, pairs)
 * ```
 */
export async function emvReadApplications (transceive: (cmd: Buffer) => Promise<Buffer>, opts: { terminalData?: EmvTerminalData } = {}): Promise<EmvApduPair[]> {
  const terminalData = { ...emvDefaultTerminalData(), ...opts.terminalData }
  const pairs: EmvApduPair[] = []
  const send = async (cmd: Buffer): Promise<EmvTlv | null> => {
    cmd = Buffer.concat([cmd, Buffer.of(0)]) // Le
    const resp = await transceive(cmd)
    pairs.push({ cmd, resp })
    return parseRespTemplate(resp)
  }

  const ppse = await send(selectCmd(EMV_PPSE_NAME))
  const entries = _.sortBy(_.filter(ppse?.find(0xBF0C)?.children ?? [], { tag: 0x61 }), entry => entry.find(0x87)?.value[0] ?? 0x10)
  let aids = _.filter(_.map(entries, entry => entry.find(0x4F)?.value), Buffer.isBuffer)
  if (aids.length === 0) aids = _.map(EMV_WELL_KNOWN_AIDS, hex => Buffer.from(hex, 'hex'))
  for (const aid of aids) {
    const fci = await send(selectCmd(aid))
    if (_.isNil(fci)) continue
    const pdolData = emvBuildDolData(fci.find(0x9F38)?.value ?? new Buffer(), terminalData)
    const cmdData = new EmvTlv(0x83, pdolData).toBuffer()
    const gpo = await send(Buffer.pack(`!HH${cmdData.length + 1}p`, 0x80A8, 0x0000, cmdData))
    if (_.isNil(gpo)) continue
    for (const { sfi, start, end } of parseAfl(gpoAipAfl(gpo).afl)) {
      if (sfi < 1 || sfi > 30) continue
      for (let rec = start; rec >= 1 && rec <= end; rec++) await send(readRecordCmd(sfi, rec))
    }
  }
  return pairs
}

function tlvToFlatJson (tlv: EmvTlv): Record<string, string> {
  return _.omitBy({
    name: tlv.name,
    tag: toSpacedHex(uintToBuf(tlv.tag)),
    length: toSpacedHex(uintToBuf(tlv.value.length)),
    value: toSpacedHex(tlv.value),
  }, _.isNil) as Record<string, string>
}

function tlvToTreeJson (tlv: EmvTlv, appData: Record<string, string>): Record<string, unknown> {
  const appDataName = EmvAppDataName.get(tlv.tag)
  if (!_.isNil(appDataName)) appData[appDataName] = toSpacedHex(tlv.value)
  const json: Record<string, unknown> = {}
  if (!_.isNil(appDataName)) json.appdata = appDataName
  else {
    if (!_.isNil(tlv.name)) json.name = tlv.name
    json.tag = toSpacedHex(uintToBuf(tlv.tag))
    if (_.isNil(tlv.children)) {
      json.length = toSpacedHex(uintToBuf(tlv.value.length))
      json.value = toSpacedHex(tlv.value)
    }
  }
  if (!_.isNil(tlv.children)) json.Childs = _.map(tlv.children, c => tlvToTreeJson(c, appData))
  return json
}

function tlvFromJson (json: any, appData: Record<string, unknown>, name: string): EmvTlv {
  if (!_.isPlainObject(json)) throw new TypeError(`${name} must be an object`)
  let tag: number | undefined
  if (_.isString(json.tag)) tag = hexToBuf(json.tag, `${name}.tag`).readUIntBE(0, hexToBuf(json.tag, `${name}.tag`).length)
  else if (_.isString(json.appdata)) tag = EmvAppDataTag.get(json.appdata)
  if (_.isNil(tag)) throw new TypeError(`${name}.tag is missing`)
  if (_.isString(json.value)) {
    const value = hexToBuf(json.value, `${name}.value`)
    return EmvTlv.parse(Buffer.concat([uintToBuf(tag), EmvTlv.encodeLength(value.length), value]))[0]
  }
  if (_.isArray(json.Childs)) return EmvTlv.fromChildren(tag, _.map(json.Childs, (c, i) => tlvFromJson(c, appData, `${name}.Childs[${i}]`)))
  if (_.isString(json.appdata) && _.isString(appData[json.appdata])) return new EmvTlv(tag, hexToBuf(appData[json.appdata], `ApplicationData.${json.appdata}`))
  throw new TypeError(`${name}.value is missing`)
}

function ppseHasAid (ppse: EmvTlv, aid: Buffer): boolean {
  return _.some(ppse.find(0xBF0C)?.children, e => e.tag === 0x61 && e.find(0x4F)?.value.equals(aid) === true)
}

// keep only the directory entry of aid, unchanged if none matches
function ppseOnlyAid (ppse: EmvTlv, aid: Buffer): EmvTlv {
  if (!ppseHasAid(ppse, aid)) return ppse
  const rebuild = (tlv: EmvTlv): EmvTlv => {
    if (_.isNil(tlv.children)) return tlv
    const children = tlv.tag === 0xBF0C ? _.filter(tlv.children, e => e.tag !== 0x61 || e.find(0x4F)?.value.equals(aid) === true) : tlv.children
    return EmvTlv.fromChildren(tlv.tag, _.map(children, rebuild))
  }
  return rebuild(ppse)
}

function respFromTlv (tlv: EmvTlv): Buffer {
  return Buffer.concat([tlv.toBuffer(), Buffer.from('9000', 'hex')])
}

interface EmvPublicKey {
  exponent: Buffer
  modulus: Buffer
}

interface EmvCertifiedKey extends EmvPublicKey {
  expire: Buffer
  hashAlgo: number
  pkAlgo: number
}

function rsaRecover (key: EmvPublicKey, cert: Buffer): Buffer {
  const toBigInt = (buf: Buffer): bigint => BigInt(`0x${buf.toString('hex')}`)
  const n = toBigInt(key.modulus)
  let [base, exp, res] = [toBigInt(cert) % n, toBigInt(key.exponent), 1n]
  for (; exp > 0n; exp >>= 1n) {
    if ((exp & 1n) === 1n) res = res * base % n
    base = base * base % n
  }
  return Buffer.from(res.toString(16).padStart(key.modulus.length * 2, '0'), 'hex')
}

// EMV Book 2, tables 13 and 14. Like PM3 `emv scan`, the hash is not checked.
function recoverKey (caKey: EmvPublicKey, format: 2 | 4, pan: Buffer, cert?: Buffer, exponent?: Buffer, remainder: Buffer = new Buffer()): EmvCertifiedKey | null {
  if (_.isNil(cert) || _.isNil(exponent) || cert.length !== caKey.modulus.length) return null
  const data = rsaRecover(caKey, cert)
  if (data[0] !== 0x6A || data[1] !== format || data[data.length - 1] !== 0xBC) return null

  const digits = (buf: Buffer): string => buf.toString('hex').replace(/f.*$/i, '')
  const keyPos = format === 2 ? 15 : 21
  const keyPart = data.subarray(keyPos, -21) // hash and trailer
  const [certPan, cardPan] = [digits(data.subarray(2, keyPos - 9)), digits(pan)]
  if (format === 2 ? (certPan.length < 4 || !cardPan.startsWith(certPan)) : certPan !== cardPan) return null

  const [expMonth, expYear, , , , hashAlgo, pkAlgo, modulusLen, exponentLen] = data.subarray(keyPos - 9, keyPos)
  if (exponentLen !== exponent.length || modulusLen > keyPart.length + remainder.length) return null
  return {
    expire: Buffer.of(expYear, expMonth, 0x31),
    exponent,
    hashAlgo,
    modulus: Buffer.concat([keyPart, remainder]).subarray(0, modulusLen),
    pkAlgo,
  }
}

// same text as PM3 emv_pk_dump_pk()
function dumpKey (rid: Buffer, index: Buffer, key: EmvCertifiedKey): string {
  const hex = (buf: Buffer): string => bufToHex(buf, ':')
  const algo = (val: number, name: string): string => val === 1 ? name : `??${val.toString(16).padStart(2, '0')}`
  return _.join([
    hex(rid),
    hex(index),
    key.expire.toString('hex'),
    algo(key.pkAlgo, 'rsa'),
    hex(key.exponent),
    hex(key.modulus),
    algo(key.hashAlgo, 'sha1'),
    hex(Buffer.alloc(20)),
  ], ' ')
}

/**
 * Recover the issuer and ICC public keys from the certificates of the card.
 * @param aid - The AID.
 * @param getTag - Get the value of a tag read from the card.
 * @returns The PM3 `$.ApplicationData` fields, empty when nothing can be recovered.
 */
function emvRecoverPublicKeys (aid: Buffer, getTag: (tag: number) => Buffer | undefined): Record<string, string | Buffer> {
  const [rid, index, pan] = [aid.subarray(0, 5), getTag(0x8F), getTag(0x5A)]
  if (_.isNil(index) || _.isNil(pan)) return {}
  const ca = EmvCaKeys.get(bufToHex(Buffer.concat([rid, index])).toUpperCase())
  if (_.isNil(ca)) return {}
  const caKey = { exponent: Buffer.from(ca[0], 'hex'), modulus: Buffer.from(ca[1], 'base64url') }

  const issuer = recoverKey(caKey, 2, pan, getTag(0x90), getTag(0x9F32), getTag(0x92))
  if (_.isNil(issuer)) return {}
  const fields: Record<string, string | Buffer> = {
    RID: rid,
    IssuerPublicKeyDec: dumpKey(rid, index, issuer),
    IssuerPublicKeyModulus: issuer.modulus,
  }
  const icc = recoverKey(issuer, 4, pan, getTag(0x9F46), getTag(0x9F47), getTag(0x9F48))
  if (_.isNil(icc)) return fields
  return { ...fields, ICCPublicKeyDec: dumpKey(rid, index, icc), ICCPublicKeyModulus: icc.modulus }
}

/** An EMV record read by `READ RECORD`. */
export interface EmvRecord {
  /** Short File Identifier. */
  sfi: number
  /** Record number. */
  recordNum: number
  /** Number of records of this AFL entry involved in offline data authentication. */
  offline: number
  /** The record template, usually tag `70`. */
  data: EmvTlv
}

/**
 * One Application read from an EMV card, convertible to and from Proxmark3 `emv scan` JSON.
 * @example
 * ```js
 * const { EmvDump } = window.ChameleonUltraJS
 * const dump = EmvDump.fromJson(JSON.parse(text))
 * console.log(dump.summary)
 * ```
 */
export class EmvDump {
  /** UID of the card. */
  uid: Buffer
  /** ATQA of the card in ChameleonUltra byte order (LSB first). */
  atqa: Buffer
  /** SAK of the card, `1 byte`. */
  sak: Buffer
  /** ATS of the card, including the TL byte and excluding CRC. */
  ats: Buffer
  /** The FCI template `6F` of `SELECT PPSE`. */
  ppse: EmvTlv | null = null
  /** The AID of the Application. */
  aid: Buffer
  /** The FCI template `6F` of `SELECT AID`. */
  fci: EmvTlv | null = null
  /** The response template `77` or `80` of `GET PROCESSING OPTIONS`. */
  gpo: EmvTlv | null = null
  /** The records listed in AFL. */
  records: EmvRecord[] = []
  /** `File.Created` of the source JSON. */
  createdBy: string | null = null

  constructor (init: Pick<EmvDump, 'uid' | 'atqa' | 'sak' | 'ats' | 'aid'> & Partial<EmvDump>) {
    Object.assign(this, init)
    ;[this.uid, this.atqa, this.sak, this.ats, this.aid] = [init.uid, init.atqa, init.sak, init.ats, init.aid]
  }

  /**
   * Build EMV Dumps from the APDUs exchanged with the card, one per `SELECT AID`.
   * @param antiColl - The anti-collision data of the card.
   * @param pairs - The command and response (including SW) of each APDU, in exchange order.
   */
  static fromApduPairs (antiColl: Hf14aAntiCollData, pairs: EmvApduPair[]): EmvDump[] {
    const dumps: EmvDump[] = []
    let ppse: EmvTlv | null = null
    let dump: EmvDump | null = null
    for (const { cmd, resp } of pairs) {
      if (cmd.length < 4) continue
      const [cla, ins, p1, p2] = cmd
      const tlv = parseRespTemplate(resp)
      if (cla === 0x00 && ins === 0xA4 && p1 === 0x04) { // SELECT by name
        const name = cmd.subarray(5, 5 + (cmd[4] ?? 0))
        if (name.equals(EMV_PPSE_NAME)) { ppse = tlv; continue }
        if (_.isNil(tlv)) continue
        // name may be a partial AID when it is not from PPSE
        const aid = !_.isNil(ppse) && ppseHasAid(ppse, name) ? name : tlv.find(0x84)?.value ?? name
        dump = new EmvDump({ ..._.pick(antiColl, ['uid', 'atqa', 'sak', 'ats']), aid, ppse, fci: tlv })
        dumps.push(dump)
      } else if (_.isNil(dump) || _.isNil(tlv)) continue
      else if (cla === 0x80 && ins === 0xA8) dump.gpo = tlv
      else if (cla === 0x00 && ins === 0xB2 && (p2 & 0x07) === 0x04) {
        dump.records.push({ sfi: p2 >>> 3, recordNum: p1, offline: 0, data: tlv })
      }
    }
    for (const d of dumps) {
      const afl = d.afl
      for (const rec of d.records) {
        const entry = _.find(afl, e => e.sfi === rec.sfi && rec.recordNum >= e.start && rec.recordNum <= e.end)
        rec.offline = entry?.offline ?? 0
      }
    }
    return dumps
  }

  /**
   * Parse a Proxmark3 `emv scan` JSON, with or without `-e`, or a ChameleonUltra CLI `emv scan` JSON.
   * @param json - The parsed JSON object.
   */
  static fromJson (json: any): EmvDump {
    if (!_.isPlainObject(json)) throw new TypeError('json must be an object')
    const createdBy = _.isString(json.File?.Created) ? json.File.Created : null
    const card = json.Card?.Contactless
    if (!_.isPlainObject(card)) throw new TypeError('Card.Contactless is missing')
    const appData = _.isPlainObject(json.ApplicationData) ? json.ApplicationData : {}
    const app = json.Application
    if (!_.isPlainObject(app)) throw new TypeError('Application is missing')

    // CU CLI saves ATQA in wire order, PM3 saves it MSB first
    let atqa = hexToBuf(card.ATQA, 'Card.Contactless.ATQA')
    if (atqa.length !== 2) throw new TypeError('Card.Contactless.ATQA must be 2 bytes')
    if (!_.startsWith(createdBy ?? '', 'chameleon emv')) atqa = atqa.toReversed()
    // PM3 saves ATS with CRC
    let ats = hexToBuf(card.ATS ?? '', 'Card.Contactless.ATS')
    if (ats.length >= 3 && ats.length === ats[0] + 2) ats = ats.subarray(0, -2)

    const dump = new EmvDump({
      uid: hexToBuf(card.UID, 'Card.Contactless.UID'),
      atqa,
      sak: hexToBuf(card.SAK, 'Card.Contactless.SAK'),
      ats,
      aid: hexToBuf(app.AID, 'Application.AID'),
      createdBy,
    })
    if (![4, 7, 10].includes(dump.uid.length)) throw new TypeError('Card.Contactless.UID must be 4, 7 or 10 bytes')
    if (dump.sak.length !== 1) throw new TypeError('Card.Contactless.SAK must be 1 byte')
    if (!_.isNil(json.PPSE?.FCITemplate)) dump.ppse = tlvFromJson(json.PPSE.FCITemplate, appData, 'PPSE.FCITemplate')
    if (!_.isNil(app.FCITemplate)) dump.fci = tlvFromJson(app.FCITemplate, appData, 'Application.FCITemplate')
    if (!_.isNil(app.GPO)) dump.gpo = tlvFromJson(app.GPO, appData, 'Application.GPO')
    dump.records = _.map(app.Records ?? [], (rec, i) => ({
      sfi: hexToBuf(rec.SFI, `Application.Records[${i}].SFI`)[0],
      recordNum: hexToBuf(rec.RecordNum, `Application.Records[${i}].RecordNum`)[0],
      offline: hexToBuf(rec.Offline ?? '00', `Application.Records[${i}].Offline`)[0] ?? 0,
      data: tlvFromJson(rec.Data, appData, `Application.Records[${i}].Data`),
    }))
    return dump
  }

  /**
   * Convert to Proxmark3 `emv scan` JSON, including the public keys recovered from the certificates.
   * @param opts.extract - `true` for the `emv scan -e` layout (TLV tree, lossy). Default is `false` (lossless).
   */
  toJson (opts: EmvDumpToJsonOpts = {}): Record<string, any> {
    const { extract = false } = opts
    const appData: Record<string, string> = {}
    const tlvToJson = (tlv: EmvTlv): Record<string, unknown> => extract ? tlvToTreeJson(tlv, appData) : tlvToFlatJson(tlv)
    const atsCrc = Buffer.alloc(2)
    atsCrc.writeUInt16LE(crc16a(this.ats))
    const json: Record<string, any> = {
      File: { Created: 'chameleon-ultra.js' },
      Card: {
        Contactless: {
          Communication: 'iso14443-4a',
          UID: toSpacedHex(this.uid),
          ATQA: toSpacedHex(this.atqa.toReversed()),
          SAK: toSpacedHex(this.sak),
          ATS: toSpacedHex(this.ats.length > 0 ? Buffer.concat([this.ats, atsCrc]) : this.ats),
        },
      },
    }
    if (!_.isNil(this.ppse)) json.PPSE = { AID: toSpacedHex(EMV_PPSE_NAME), FCITemplate: tlvToJson(this.ppse) }
    const app: Record<string, any> = json.Application = {}
    const kernelId = this.#ownPpse()?.find(0x9F2A)
    if (!_.isNil(kernelId)) app.KernelID = toSpacedHex(kernelId.value)
    app.AID = toSpacedHex(this.aid)
    if (!_.isNil(this.fci)) app.FCITemplate = tlvToJson(this.fci)
    if (!_.isNil(this.gpo)) {
      app.GPO = tlvToJson(this.gpo)
      const { aip, afl } = gpoAipAfl(this.gpo)
      if (!_.isNil(aip)) appData.AIP = toSpacedHex(aip)
      if (!_.isNil(afl)) appData.AFL = toSpacedHex(afl)
    }
    if (this.records.length > 0) {
      app.Records = _.map(this.records, rec => ({
        SFI: toSpacedHex(Buffer.of(rec.sfi)),
        RecordNum: toSpacedHex(Buffer.of(rec.recordNum)),
        Offline: toSpacedHex(Buffer.of(rec.offline)),
        Data: tlvToJson(rec.data),
      }))
    }
    for (const [name, val] of _.toPairs(emvRecoverPublicKeys(this.aid, tag => this.findTag(tag)?.value))) {
      appData[name] = _.isString(val) ? val : toSpacedHex(val)
    }
    if (_.size(appData) > 0) json.ApplicationData = appData
    return json
  }

  #ownPpse (): EmvTlv | null {
    return _.isNil(this.ppse) ? null : ppseOnlyAid(this.ppse, this.aid)
  }

  /** The Application File Locator entries from the GPO response. */
  get afl (): Array<{ sfi: number, start: number, end: number, offline: number }> {
    return parseAfl(gpoAipAfl(this.gpo).afl)
  }

  /**
   * Find the first object with the tag in FCI, GPO and records, then the PPSE entry of this Application.
   * @param tag - The tag number.
   */
  findTag (tag: number): EmvTlv | undefined {
    for (const tlv of [this.fci, this.gpo, ..._.map(this.records, 'data'), this.#ownPpse()]) {
      const found = tlv?.find(tag)
      if (!_.isNil(found)) return found
    }
  }

  /** The key fields for humans: AID, application label, PAN, expiry date and cardholder name. */
  get summary (): EmvDumpSummary {
    const ascii = (tag: number): string | null => {
      const val = this.findTag(tag)?.value
      return _.isNil(val) ? null : _.trim(val.toString('ascii'))
    }
    const track2 = this.findTag(0x57)?.value.toString('hex').toUpperCase()
    const [track2Pan, track2Rest] = _.split(track2 ?? '', 'D')
    let pan = this.findTag(0x5A)?.value.toString('hex').toUpperCase().replace(/F+$/, '') ?? null
    if (_.isNil(pan) && !_.isEmpty(track2Pan)) pan = track2Pan
    let expiry: string | null = null
    const expDate = this.findTag(0x5F24)?.value.toString('hex')
    if (!_.isNil(expDate) && expDate.length >= 4) expiry = `20${expDate.slice(0, 2)}-${expDate.slice(2, 4)}`
    else if ((track2Rest?.length ?? 0) >= 4) expiry = `20${track2Rest.slice(0, 2)}-${track2Rest.slice(2, 4)}`
    return {
      aid: this.aid.toString('hex').toUpperCase(),
      label: ascii(0x9F12) ?? ascii(0x50),
      pan,
      expiry,
      cardholderName: ascii(0x5F20),
    }
  }

  /**
   * Build the Static Responses to emulate this Application. Commands are cut to 16 bytes and matched as prefixes.
   */
  toStaticResponses (): EmvStaticResponse[] {
    const items: EmvStaticResponse[] = []
    const ppse = this.#ownPpse()
    if (!_.isNil(ppse)) items.push({ label: 'SELECT PPSE', cmd: selectCmd(EMV_PPSE_NAME), resp: respFromTlv(ppse) })
    if (!_.isNil(this.fci)) items.push({ label: 'SELECT AID', cmd: selectCmd(this.aid), resp: respFromTlv(this.fci) })
    if (!_.isNil(this.gpo)) items.push({ label: 'GPO', cmd: Buffer.from('80A80000', 'hex'), resp: respFromTlv(this.gpo) })
    for (const rec of this.records) {
      items.push({
        label: `READ RECORD SFI=${rec.sfi} REC=${rec.recordNum}`,
        cmd: readRecordCmd(rec.sfi, rec.recordNum),
        resp: respFromTlv(rec.data),
      })
    }
    for (const item of items) item.cmd = item.cmd.subarray(0, 16)
    return items
  }
}
