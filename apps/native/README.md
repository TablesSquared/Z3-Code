# Z3 Code native client (EXPERIMENTAL)

A first slice of a native Windows client for Z3 Code, written in Rust with GPUI. The Node server is unchanged; only the client is new. It is not a replacement for the desktop app.

## What works

- Pair by pasting a pairing link. The session token is kept in Windows Credential Manager (`session.t3-zenith-native`). Sign out removes it.
- Sidebar of projects and threads, updated live, with "Working" and "Needs you" tags.
- Thread timeline: markdown, highlighted code blocks, tables, one-line tool rows, live streaming, virtualised list. It follows the bottom until you scroll up.
- Send a message; stop a running turn.
- Reconnect with backoff (1 to 30 s), with the state shown in the sidebar.

## What does not

- No approvals or questions: they show as "answer this in the main app".
- No new threads or projects, attachments, model or mode pickers, queue controls, diffs, terminal, settings or theming.
- Tool rows cannot be expanded. Reasoning shows its first line only.
- Archived and subagent threads are hidden. There is no search.
- Sign out removes the local token only; it does not revoke the session on the server.
- After a reconnect the thread is reloaded from a fresh snapshot, so a scrolled-up position can move.
- Idle CPU is not zero: gpui 0.3.0 wakes a vsync thread on every display refresh while a window is open.
- Windows only. Not tested: a remote or HTTPS server, a very large history, screen readers, keyboard-only use, other display scales than 150%.

## Build and run

Needs Windows, the VS 2022 Build Tools and rustup. `rust-toolchain.toml` pins Rust 1.101.0, because gpui 0.3.0 does not build on 1.99.1.

```sh
# keep build output out of the source folder
export CARGO_TARGET_DIR="$LOCALAPPDATA/t3-zenith/native-target"
cargo test
cargo build --release --locked -j 16
"$CARGO_TARGET_DIR/release/t3-zenith-native.exe"
```

Make a pairing link in the main app, or from the T3 Code source:

```sh
node apps/server/src/bin.ts auth pairing create --base-dir <server base dir> --base-url http://127.0.0.1:<port>
```

For testing, run a throwaway server with its own `--base-dir` and `--port`, plus `--dev-url` to get the free "Replay (dev)" provider. Never point a test server at `~/.t3/userdata`.

## Layout

| File | Contents |
| --- | --- |
| `src/protocol.rs` | RPC frames and commands |
| `src/auth.rs` | Pairing, ticket, Credential Manager |
| `src/net.rs` | Connection thread, acks, ping, reconnect |
| `src/model.rs` | Shell and thread state (no UI) |
| `src/ui/` | GPUI views |
| `fixtures/showcase.jsonl` | Frames recorded from a real server (Replay "showcase"), paths replaced |

## Protocol notes

- Pairing: `POST /oauth/token` (token exchange) returns a bearer token. `POST /api/auth/websocket-ticket` returns a short-lived ticket. Socket: `/ws?orchestrationProtocol=2&wsTicket=…`.
- Effect RPC, JSON serialization: a frame is one message or an array. Every `Chunk` must be acked or the stream stalls. `Interrupt` ends a subscription.
- `subscribeShell` sends a second `snapshot` marked `resolvedRepositoryIdentityRoots`. It carries project metadata and **empty thread lists**, so it must be merged, not used as a replacement.
- `subscribeThread` with `acceptTextDeltas` sends `text-delta` items whose `offset` counts UTF-16 units.
- Unknown item types become a plain labelled row. Network data is never unwrapped.
