import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import pug from 'pug'
import { Converter, JSX, PageEvent, ReflectionKind, RendererEvent } from 'typedoc'
import 'dotenv/config'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const siteurl = process.env.BASEURL ?? 'https://taichunmin.idv.tw/chameleon-ultra.js/' // same default as pug/dotenv.ts
const context7Ask = pug.renderFile(fileURLToPath(new URL('../pug/include/context7-ask.pug', import.meta.url)))

export function load (app) {
  // hide the mixin plumbing: the `this: ChameleonUltra` parameter and the `= XxxMixin.fn` default of re-exposed statics
  app.converter.on(Converter.EVENT_CREATE_SIGNATURE, (_ctx, sig) => {
    sig.parameters = sig.parameters?.filter(param => param.name !== 'this')
  })
  app.converter.on(Converter.EVENT_RESOLVE_END, ctx => {
    for (const refl of ctx.project.getReflectionsByKind(ReflectionKind.Property)) {
      if (/^\w+Mixin\./.test(refl.defaultValue ?? '')) delete refl.defaultValue
    }
    // tsdown fills in `version` only at build time
    for (const refl of ctx.project.getReflectionsByKind(ReflectionKind.Variable)) {
      if (refl.name === 'version' && refl.parent?.name === 'index') refl.defaultValue = `'${pkg.version}'`
    }
  })

  // context7 site verification and widget injection
  app.renderer.hooks.on('head.end', () => JSX.createElement('meta', { name: 'context7-site-verification', content: 'ask_c6aef16dec998af00a1c6ea9' }))
  app.renderer.hooks.on('body.begin', () => JSX.createElement(JSX.Raw, { html: context7Ask }))
  app.renderer.hooks.on('body.end', () => JSX.createElement('script', { src: 'https://context7.com/widget.js', 'data-library': '/llmstxt/taichunmin_idv_tw_chameleon-ultra_js_llms_txt' }))

  // og:image
  app.renderer.on(PageEvent.END, page => {
    if (page.contents?.includes('property="og:image"') !== false) return
    page.contents = page.contents.replace('</head>', '<meta property="og:image" content="https://i.imgur.com/bWJGSGq.png"><meta property="og:image:width" content="1280"><meta property="og:image:height" content="640"></head>')
  })

  // llms.txt is read with no base URL, so make its links absolute; runs after typedoc-plugin-llms-txt writes it
  app.renderer.on(RendererEvent.END, event => {
    const llmsTxt = `${event.outputDirectory}/llms.txt`
    let isFenced = false
    const lines = readFileSync(llmsTxt, 'utf8').split('\n').map(line => {
      if (line.trimStart().startsWith('```')) isFenced = !isFenced
      if (isFenced) return line // a JS sample like `fns[0](arg)` is not a link
      return line.replace(/(\[[^\]]*\]\()([^)\s]+)(\))/g, (matched, prefix, url, suffix) => {
        if (/^(?:[a-z][a-z\d+\-.]*:|\/\/|#)/i.test(url)) return matched
        return `${prefix}${new URL(url, siteurl).href}${suffix}`
      })
    })
    writeFileSync(llmsTxt, lines.join('\n'), 'utf8')
  }, -100)
}
