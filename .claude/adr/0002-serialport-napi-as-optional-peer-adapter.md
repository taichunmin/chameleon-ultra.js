# Add `@koenkk/serialport-napi-rs` as a separate adapter behind an optional peer dependency

`@koenkk/serialport-napi-rs` (Rust, NAPI-RS) is a lighter alternative to `serialport`, but it is GPL-3.0 while this package is MIT. Listing it in `dependencies` would ship GPL code to every user, including browser-only ones. So it is an optional `peerDependency` used only by a new `SerialPortNapiAdapter`, which loads it on demand; users who install it accept its license. `SerialPortAdapter` and its `serialport` dependency stay unchanged.

## Considered Options

- **Replace `serialport` in `SerialPortAdapter`**: rejected for the license, and because the package needs Node 24+, has no 32-bit ARM build and is still marked work in progress.
- **Make `serialport` an optional peer too**: rejected as a breaking change for existing Node users.

## Consequences

- Do not move `@koenkk/serialport-napi-rs` into `dependencies` or import it statically; that would make the whole package GPL-bound and break imports when it is not installed.
- Revisit if the package is relicensed under a permissive license.
