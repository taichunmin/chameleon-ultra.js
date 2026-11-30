import SerialPortAdapter from 'chameleon-ultra.js/plugin/SerialPortAdapter'

// tsx src/example/list-devices.ts
main().then(() => process.exit(0)).catch(err => {
  console.error(err)
  process.exit(1)
})

async function main (): Promise<void> {
  const devices = await SerialPortAdapter.listDevices()
  console.log(devices)
}
