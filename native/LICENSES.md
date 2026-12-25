# Licences

Checked 2026-12-25 with `cargo metadata --filter-platform x86_64-pc-windows-msvc`, from each crate's declared `license` field.

## Direct dependencies

| Crate | Version | Licence |
| --- | --- | --- |
| futures | 0.3.34 | MIT OR Apache-2.0 |
| gpui-kit (brings gpui 0.3.0 and gpui-component 1.1.0) | 1.1.0 | Apache-2.0 |
| keyring | 3.6.3 | MIT OR Apache-2.0 |
| reqwest | 0.12.28 | MIT OR Apache-2.0 |
| serde | 1.0.230 | MIT OR Apache-2.0 |
| serde_json | 1.0.157 | MIT OR Apache-2.0 |
| tokio | 1.55.0 | MIT |
| tokio-tungstenite | 0.29.0 | MIT |
| url | 2.5.9 | MIT OR Apache-2.0 |
| uuid | 1.30.0 | Apache-2.0 OR MIT |

## Whole tree (525 crates, dev-only excluded)

- No crate declares GPL, LGPL or AGPL, and none is missing a `license` field.
- One weak-copyleft crate: `option-ext` 0.2.0 (MPL-2.0, file level). It comes in transitively and is used unmodified.
- `gpui-kit-assets` bundles Lucide icons: ISC, with the Feather-derived ones under MIT (`LICENSE-LUCIDE` in that crate).

The licence text files of the 525 crates were not read one by one. Before shipping a binary to anyone else, generate a notices file (for example with `cargo-about`).
