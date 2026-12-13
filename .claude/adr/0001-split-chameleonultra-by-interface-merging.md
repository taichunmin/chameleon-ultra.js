# Split `ChameleonUltra` by interface merging, not class-factory mixins

`src/ChameleonUltra.ts` grew past 6000 lines, so its methods are split by protocol into `src/mixin/*.ts`. Each module is a plain `@hidden` class `XxxMixin` whose methods take `this: ChameleonUltra`. `ChameleonUltra extends Core` merges the modules in with `interface ChameleonUltra extends Mf1Mixin, MfuMixin, ... {}`, and `applyMixins` copies their prototype descriptors at runtime. A small typedoc plugin (`build-utils/typedoc-plugin.mjs`) hides the `this` parameter from the docs.

## Considered Options

- **Class-factory mixins** (`class ChameleonUltra extends withMf1(withLf(Core))`) were rejected after a spike. tsdown flattens the chain into an anonymous `ChameleonUltra_base` type in `index.d.mts` and drops every member's TSDoc, so IDE hovers go blank. typedoc also tags every member "Inherited from `withLf(withMf1(Core)).x`". Pairing the mixins with an interface to restore the docs means writing every signature twice.
- **Module interfaces that extend `ChameleonUltra` instead of `this` params** fail with TS2310 (circular base type).

## Consequences

- `#private` members cannot cross files, so they become public `$xxx` members marked `@hidden`. They are now enumerable own properties (`Object.keys(ultra)` lists them). `#debug` became `$emitDebug`, because `use()` already stores the Debug plugin at `$debug`.
- Interface merging cannot carry statics. They live in the modules and are re-exposed as `static mf1X = Mf1Mixin.mf1X`, marked `@function` so typedoc renders them as functions, though without the `()` a method heading has; the plugin also hides their `= Mf1Mixin.mf1X` default. In `.d.ts` they become `static mf1X: typeof Mf1Mixin.mf1X`, so an IDE hover on the property name may not show the TSDoc.
- Members defined on `Core` show "Inherited from" in the docs. Every new module class must be `@hidden`, or typedoc emits extra `-internal-` pages, which also reach Context7 through `llms.txt`.
