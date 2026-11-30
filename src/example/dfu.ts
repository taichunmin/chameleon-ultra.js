import * as _ from 'lodash-es'
import { setTimeout as sleep } from 'node:timers/promises'
import { Buffer, ChameleonUltra, DeviceModel } from 'chameleon-ultra.js'
import Debug from 'chameleon-ultra.js/plugin/Debug'
import DfuZip from 'chameleon-ultra.js/plugin/DfuZip'
import SerialPortAdapter from 'chameleon-ultra.js/plugin/SerialPortAdapter'
import { type DfuImage, type SerialPortInfo } from 'chameleon-ultra.js/types'

const { errToJson } = Debug
const DFU_ENTER_DELAY = 2_000
const LEGACY_SERIAL = '000000000000' // old firmware bug, not unique
const LEGACY_MAX_FAILS = 20
const DFU_MAX_ATTEMPTS = 3
const RELEASE_TAG = 'dev'

// Update all devices to the latest dev firmware
// tsx src/example/dfu.ts
main().then(() => process.exit(0)).catch(err => {
  console.error(errToJson(err))
  process.exit(1)
})

async function main (): Promise<void> {
  const firmwares = await fetchFirmwares()
  const devicesSkipped = new Set<string>()
  const devicesUpToDate = new Set<string>()
  let cntLegacyFails = 0

  while (true) {
    const devices = await SerialPortAdapter.listDevices()
    const nextDeviceHelper = (findDfu: boolean) => (info: SerialPortInfo) => {
      const sn = deviceSn(info)
      if (sn === LEGACY_SERIAL) return false // handled last
      return !devicesSkipped.has(sn) && isDfu(info) === findDfu
    }
    let device = _.find(devices, nextDeviceHelper(true))
    device ??= _.find(devices, nextDeviceHelper(false))
    if (_.isNil(device) && cntLegacyFails < LEGACY_MAX_FAILS) {
      const legacyDevices = _.filter(devices, info => deviceSn(info) === LEGACY_SERIAL)
      if (legacyDevices.length > 0) device = legacyDevices[_.random(legacyDevices.length - 1)]
    }
    if (_.isNil(device)) break

    const sn = deviceSn(device)
    if (sn === LEGACY_SERIAL && cntLegacyFails >= LEGACY_MAX_FAILS) {
      console.log(`[${sn}] skipped because legacy device reached max fails`)
      devicesSkipped.add(sn)
      continue
    }

    let isFailed = true
    for (let i = 0; i < DFU_MAX_ATTEMPTS; i++) {
      if (isDfu(device)) {
        try {
          if (i > 0) await sleep(1_000)
          console.log(`[${sn}] updating firmware (${i + 1})...`)
          const firmware = await flash(device, firmwares)
          console.log(`[${sn}] updated to ${firmware.gitVersion}`)
          devicesUpToDate.add(sn)
          isFailed = false
          break
        } catch (err) {
          console.error(`[${sn}] update failed, msg = ${err instanceof Error ? err.message : String(err)}`)
        }
      } else {
        try {
          if (i > 0) await sleep(1_000)
          console.log(`[${sn}] connecting (${i + 1})...`)
          await withUltra(device, async ultra => {
            const gitVersion = await ultra.cmdGetGitVersion().catch(() => '<unknown>')
            const model = await ultra.cmdGetDeviceModel()
            const firmware = firmwares[model]
            if (_.isNil(firmware)) throw new Error(`[${sn}] no firmware for model ${DeviceModel[model] ?? model}`)

            if (firmware.gitVersion === gitVersion) {
              console.log(`[${sn}] skip because firmware is up to date`)
              if (sn !== LEGACY_SERIAL) devicesSkipped.add(sn)
              devicesUpToDate.add(sn)
              return
            }

            console.log(`[${sn}] gitVersion = ${gitVersion}, entering DFU mode...`)
            await ultra.cmdDfuEnter()
            await sleep(DFU_ENTER_DELAY)
          })
          isFailed = false
          break
        } catch (err) {
          console.error(`[${sn}] failed`, errToJson(err))
        }
      }
    }

    if (isFailed) {
      if (sn === LEGACY_SERIAL) cntLegacyFails++
      else devicesSkipped.add(sn)
      console.error(`[${sn}] failed after ${DFU_MAX_ATTEMPTS} attempts`)
    }
  }

  console.log(`${devicesUpToDate.size} device(s) up to date`)
}

// model is unknown in DFU mode, try each image
async function flash (device: SerialPortInfo, firmwares: Record<DeviceModel, Firmware>): Promise<Firmware> {
  return await withUltra(device, async ultra => {
    let lastErr: unknown
    for (const model of [DeviceModel.ULTRA, DeviceModel.LITE]) {
      try {
        const firmware = firmwares[model]
        await ultra.dfuUpdateImage(firmware.image)
        return firmware
      } catch (err) {
        lastErr = err
        if (!ultra.isConnected()) break
      }
    }
    throw new Error(`Upload failed, ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`, { cause: lastErr })
  })
}

async function withUltra <T> (device: SerialPortInfo, fn: (ultra: ChameleonUltra) => Promise<T>): Promise<T> {
  const ultra = new ChameleonUltra()
  if (!_.isNil(process.env.DEBUG)) await ultra.use(new Debug())
  await ultra.use(new SerialPortAdapter(), { path: device.path })
  try {
    await ultra.connect()
    return await fn(ultra)
  } finally {
    if (ultra.isConnected()) await ultra.disconnect().catch(() => {})
  }
}

function isDfu (info: SerialPortInfo): boolean {
  return info.vendorId === '1915'
}

function deviceSn (info: SerialPortInfo): string {
  return info.serialNumber ?? LEGACY_SERIAL
}

async function fetchFirmwares (): Promise<Record<DeviceModel, Firmware>> {
  console.log('fetching manifest...')
  const release = _.find((await fetchManifest()).releases, { tagName: RELEASE_TAG })
  if (_.isNil(release)) throw new Error(`release ${RELEASE_TAG} not found in manifest`)
  console.log(`release: ${release.tagName} (${release.gitVersion ?? '?'}), downloading firmwares...`)

  const firmwares = {} as Record<DeviceModel, Firmware>
  await Promise.all(_.map([DeviceModel.ULTRA, DeviceModel.LITE], async model => {
    const filename = `${DeviceModel[model].toLowerCase()}-dfu-app.zip`
    const url = _.find(release.assets, { name: filename })?.url
    if (_.isNil(url)) throw new Error(`URL of ${filename} not found in manifest`)
    const res = await fetch(`${url}?t=${new Date(release.createdAt).getTime()}`) // bypass cache
    if (!res.ok) throw new Error(`Failed to download ${filename}: ${res.status} ${res.statusText}`)
    const dfuZip = new DfuZip(Buffer.from(await res.arrayBuffer()))
    const image = await dfuZip.getAppImage()
    const gitVersion = await dfuZip.getGitVersion() ?? release.gitVersion
    if (_.isNil(image) || _.isNil(gitVersion)) throw new Error(`Invalid firmware: ${filename}`)
    firmwares[model] = { gitVersion, image, model }
  }))
  return firmwares
}

async function fetchManifest (): Promise<Manifest> {
  const url = new URL(`https://taichunmin.idv.tw/ChameleonUltra-releases/manifest.json?t=${Math.trunc(Date.now() / 6e5)}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`fetch manifest failed: ${res.status} ${res.statusText}`)
  return await res.json() as Manifest
}

interface Firmware {
  gitVersion: string
  image: DfuImage
  model: DeviceModel
}

interface ManifestReleaseAsset {
  name: string
  size: number
  url: string
}

interface ManifestRelease {
  assets: ManifestReleaseAsset[]
  commit: string
  createdAt: string
  gitVersion?: string
  prerelease: boolean
  tagName: string
}

interface Manifest {
  lastModifiedAt: string
  releases: ManifestRelease[]
}
