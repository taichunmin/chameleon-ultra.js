/** version of chameleon-ultra.js SDK */
export const version = process.env.VERSION ?? 'unknown'

export { Buffer } from '@taichunmin/buffer'
export { ChameleonUltra } from './ChameleonUltra'
export { LfHidProx } from './mixin/LfHidProx'
export { LfIoProx } from './mixin/LfIoProx'
export { LfJablotron } from './mixin/LfJablotron'
export { EMV_PPSE_NAME, EmvDump, type EmvRecord, EmvTags, EmvTlv, emvBuildDolData, emvDefaultTerminalData, emvParseDol, emvReadApplications } from './Emv'
export {
  AnimationMode,
  BatteryCondition,
  ButtonAction,
  ButtonType,
  Cmd,
  DarksideStatus,
  DeviceMode,
  DeviceModel,
  DfuFwId,
  DfuFwType,
  DfuObjType,
  FreqType,
  Hf14aBccMode,
  Hf14aCascadeLevelMode,
  Hf14aRatsMode,
  HidProxFormat,
  HidProxFormatName,
  Mf1EmuWriteMode,
  Mf1KeyType,
  Mf1PrngType,
  Mf1VblockOperator,
  MfuCcByTagType,
  MfuDefaultKey,
  MfuDefaultKeyAck,
  MfuDefaultPack,
  MfuDefaultTdesKey,
  MfuDefaultUid,
  MfuDeliveryPagesByTagType,
  MfuDumpFindingCode,
  MfuDumpFindingLevel,
  MfuDumpFormat,
  MfuDumpFormatsByFileExt,
  MfuDynLockPagesPerBitByTagType,
  MfuEmuWriteMode,
  MfuFirstCfgPageByTagType,
  MfuFlipperNameByTagType,
  MfuMaxPage,
  MfuMirrorMode,
  MfuTagFeatureByTagType,
  MfuTagTypeByFlipperName,
  MfuVerByTagType,
  MfuWritePlanSkipCode,
  NxpMfuType,
  NxpMfuTypeName,
  Slot,
  TagType,
  TagTypeLfIdLen,
  UltraResCode,
} from './enums'
