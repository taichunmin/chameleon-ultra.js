import { defineConfig, type Rolldown, type UserConfig } from 'tsdown'
import pkg from './package.json' with { type: 'json' }

// browsers have the globals, so `stream/web` named imports become undefined
const emptyStreamWeb: Rolldown.Plugin = {
  name: 'empty-stream-web',
  resolveId: id => /^(?:node:)?stream\/web$/.test(id) ? '\0empty-stream-web' : null,
  load: id => id === '\0empty-stream-web' ? 'module.exports = {}' : null,
}

// browser build only needs navigator.bluetooth, skip webbluetooth's uuid tables
const browserWebbluetooth: Rolldown.Plugin = {
  name: 'browser-webbluetooth',
  resolveId: id => id === 'webbluetooth' ? '\0browser-webbluetooth' : null,
  load: id => id === '\0browser-webbluetooth' ? 'export const bluetooth = globalThis.navigator?.bluetooth' : null,
}

const plugins = ['BufferMockAdapter', 'Debug', 'DfuZip', 'SerialPortAdapter', 'SerialPortNapiAdapter', 'WebbleAdapter', 'WebserialAdapter']

const entry: Record<string, string> = {
  index: 'src/index.ts',
  Crypto1: 'src/Crypto1.ts',
  types: 'src/types.ts',
  ...Object.fromEntries(plugins.map(name => [`plugin/${name}`, `src/plugin/${name}.ts`])),
}

// serial port adapters are Node-only, types has no runtime code
const iifeEntries = Object.keys(entry).filter(name => !['plugin/SerialPortAdapter', 'plugin/SerialPortNapiAdapter', 'types'].includes(name))

export default defineConfig((options): UserConfig[] => {
  const watch = Boolean(options.watch)
  const shared: UserConfig = {
    checks: { bundlerTimings: false },
    clean: false,
    env: { VERSION: pkg.version },
    // keep `.name` of classes/functions, like esbuild's keepNames
    minify: watch ? false : { compress: { keepNames: { class: true, function: true } }, mangle: { keepNames: true } },
  }
  return [
    {
      ...shared,
      clean: !watch,
      copy: { from: 'public/**/*', flatten: false },
      deps: { onlyBundle: ['tagged-tag', 'type-fest'] }, // type-only, inlined into .d.ts
      dts: true,
      entry,
      // node10 can't resolve subpath exports without typesVersions
      attw: { enabled: 'ci-only', level: 'error', profile: 'node16', entrypoints: Object.keys(entry).map(name => name === 'index' ? '.' : `./${name}`) },
      publint: { enabled: 'ci-only', level: 'warning', strict: true },
      format: ['cjs', 'esm'],
      platform: 'node',
      outExtensions: ({ format }) => format === 'cjs' ? { js: '.js', dts: '.d.ts' } : { js: '.mjs', dts: '.d.mts' },
      outputOptions: (opts, format) => ({
        ...opts,
        chunkFileNames: `chunks/[name]-[hash]${format === 'cjs' ? '.js' : '.mjs'}`,
      }),
    },
    ...iifeEntries.map((name): UserConfig => ({
      ...shared,
      deps: { alwaysBundle: [/./], onlyBundle: false },
      entry: { [name]: entry[name] },
      format: 'iife',
      globalName: name === 'index' ? 'ChameleonUltraJS' : undefined,
      platform: 'browser',
      plugins: [emptyStreamWeb, browserWebbluetooth],
      outputOptions: opts => ({ ...opts, entryFileNames: '[name].global.js' }),
    })),
  ]
})
