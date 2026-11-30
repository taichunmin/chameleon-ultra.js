import { ChameleonUltra } from 'chameleon-ultra.js'
import Debug from 'chameleon-ultra.js/plugin/Debug'
import SerialPortAdapter from 'chameleon-ultra.js/plugin/SerialPortAdapter'

// run `serialport-list -f jsonline` to list port, see https://serialport.io/docs/bin-list
// tsx src/example/get-version.ts
main().then(() => process.exit(0)).catch(err => {
  console.error(err)
  process.exit(1)
})

async function main (): Promise<void> {
  const ultra = new ChameleonUltra()
  await ultra.use(new Debug())
  await ultra.use(new SerialPortAdapter())

  console.log(`version: ${await ultra.cmdGetAppVersion()} (${await ultra.cmdGetGitVersion()})`)
  process.exit(0)
}
