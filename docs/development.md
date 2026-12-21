# Development

## Tests
Three suites, all run on every push by GitHub Actions:

- **Unit tests** (`npm test`, Vitest): the engine, schemas, modules' behavior and the
  generated files, with a fake clock. Next to the code, as `*.test.ts`.
- **Browser tests** (`npm run test:e2e`, Playwright): the player, the editor and the GM's
  panel, driven as a user would, in Chromium, Firefox and WebKit. In `e2e/`, one
  file per feature. They build the app and serve it on port 4180, so a running dev server
  (or `npm run table`) doesn't matter.

- **The desktop app's test** (`npm run test:desktop`, Playwright): starts the app itself
  (`desktop/app.spec.ts`) with a program from a file of its own, and checks its window, menus,
  GM panel, saving, and opening where it left off. On Linux it needs a display (`xvfb-run`, as CI does).

The first time, install the browsers with `npx playwright install`. Then:

While working on something, run its own browser tests; before committing, the quick run;
CI runs everything, in all three browsers, on every push. Changes to shared foundations (the
engine's reveal and timing, key handling, layout, autoscroll) are worth a full local run,
since they can break one browser only.

```sh
npm run test:e2e                         # everything
npm run test:e2e:quick                   # everything, in Chromium only
npx playwright test e2e/dialogs.spec.ts  # one file
npx playwright test --project=webkit     # one browser
npm run test:e2e:ui                      # step through tests, with a live view
npx playwright show-report               # after a failure: traces of what happened
```

Browser tests write their own small programs (see `e2e/fixtures.ts`) rather than relying
on the demos, and turn reveals and transitions off (reduced motion) unless the test is
about them. The shipped programs are covered by a crawl that follows every link in them.
Every new feature gets tests.

## Answering chats
What answers a [chat](elements.md#chats) is a `ChatResponder` (`src/engine/runtime/chats.ts`): whether
it's there, a way to tell it what the player says, and the replies it gives back. The engine knows
nothing else about it. `src/remote/chat-responder.ts` is the one there is: it carries a chat over
the session, to a GM's panel, or to anything else that opens the session as a GM does. The
messages are in `src/remote/protocol.ts`; the relay passes them on without reading them.

| Message | From | What it says |
| --- | --- | --- |
| `chat-open` | Player | The chat has started, or where it's got to: `lines`, `incomplete`, `last` |
| `chat-say` | Player | The player said something |
| `chat-close` | Player | The player left |
| `chat-reply` | Responder | A reply, or a piece of one: `message`, `seq`, `speaker`, `text`, `done`, `actions` |
| `chat-end` | Responder | The chat's over |
| `action-rejected` | Player | Some of a message's actions weren't carried out, and why |

**Sending a reply in pieces.** Pieces share a `message` id, and `seq` counts from 0. The player's
side puts them in order and drops repeats. `actions` are as written in a program; they happen in
order, once the text up to the end of their piece has been revealed. A reply is closed as it is at
`chat-end`, after 30 seconds without a new piece, or 3 seconds after the relay says the responder
has gone. Pieces after a gap are then dropped, and **their actions never happen**, so put a `set`
that matters on an early piece, or in a reply of its own (with no text, if need be). Reloading the
player's page also closes a reply, with any of its actions that were still to come.

**Rejected actions.** Every action sent to a player's window, in a reply or on its own (`action`),
is held to the rules the program's own are when it loads, by the same checks (`parseAction` in
`src/engine/schema/program.ts`): a `set` needs a variable declared in `config.variables`, and a
value of its type; `add` and `random` need a number; and screens, dialogs, timers and sounds must be
there. An action that breaks one doesn't run at all, even if only one of its names or cases is
wrong. The message's other actions still run, in order. The player's side logs each rejection in
its console, and answers with one `action-rejected`:
- `of` is the id of the message the actions were in; for a reply, `reply` has the `chat`, `message`
  and `seq` too.
- `rejected` lists each action's `index` in `actions` (from 0), with the `reasons`.

It's sent as the piece arrives, not when its actions would have happened, and only once. The GM's
panel shows the reasons by the reply, or by the control the action came from.

**Carrying on after a drop.** `chat-open` is sent again when either side's connection is back.
`incomplete` has each reply still arriving, and the first `seq` it's missing: send it again from
there. `last` is the newest reply any of which arrived: send every one after it too. The player's
side sends again what the player said meanwhile, or just before the drop, with the same ids, so
**ignore a `chat-say` whose `id` you've had**.

**Don't trust the player's side.** Everything in these messages comes from the player's browser.
The relay checks a window's id when it joins, but doesn't compare it with the `player` in each
message: know the player by the connection. `lines` is only for catching up, for a GM's panel that's
been reloaded. A responder on a server should keep a transcript of its own and never rebuild it
from `lines`. **Its transcript is in the order things arrive**, which can differ from the player's
screen: a line said during a reply arrives during it, and shows after it.

## A build of one program
`VITE_START_PROGRAM=<name>` (in an `.env` file, or the environment) makes a build open that
program at its address alone, in place of the start page: as if the address were
`?data=<name>`, which it then shows. Any other address is as it was. In `.env.development`, it's
for the dev server only, and builds and the browser tests keep the start page.

## Layout
- `src/engine/`: framework-free TypeScript (schema, state machine, navigation, timing, text
  reveals). It can't import React or use the DOM; Biome and the engine's tsconfig enforce this.
- `src/modules/<name>/`: one folder per element type. `definition.ts` holds the schema and
  engine behavior; `View.tsx` holds the React view.
- `src/effects/<name>/`: one folder per visual effect, split the same way as modules.
- `src/editor/`: the program editor (`?edit`), built with Mantine like the GM's panel; their
  shared pieces are in `src/mantine/`. The dev server's save endpoint is
  `scripts/editor-save.ts`.
- `src/remote/`: the GM's control panel (`&gm`, built with Mantine like the editor; players
  never load it), and the players' side of it.
- `relay/`: the relay that passes their messages between devices, by sessions (a join code,
  and the GM's secret). `core.ts` is the sessions, with nothing of where it runs; `node.ts`
  serves it over WebSockets (`websocket.ts`, with no library) in Vite's servers and the desktop
  app; `cloudflare.ts` on Cloudflare, for sessions over the internet: a Durable Object for each
  session, whose WebSockets sleep while quiet (`wrangler.toml`; `npm run relay:dev` runs it
  locally, `npm run relay:deploy` publishes it, after `npx wrangler login`); beside it,
  `packages.ts`: packages GMs with a key share, in R2 (the `teletronix-packages` bucket,
  private, deleting what's a day old), keys kept by fingerprint in Workers KV (`GM_KEYS`;
  `npm run relay:key -- add | list | remove` manages them, `scripts/gm-keys.ts`). Which relay a page
  uses: `src/remote/relay-address.ts` (its own on this computer or its network; the internet's
  anywhere else). What browsers and the relay say to each other:
  `src/remote/relay-protocol.ts`. Over a relay, heartbeats don't flow: it says who's there,
  and players' windows report only changes, so a quiet game sends nothing.
- `desktop/`: the [desktop app](at-the-table.md#desktop-app), in Electron. `main.ts` (its
  windows and menus), `server.ts` (the build, a program opened from a file or a package, the
  relay and the editor's saving) and `sources.ts` (an opened program's files) run as TypeScript, as Node runs it, with no build of their own;
  `electron-builder.json` packs them with `dist/` into the installers. Packages (`.ttx`) are
  `scripts/ttx.ts`, on zip archives read and written by `scripts/zip.ts` (Node's zlib, with no
  library).
- `src/package/`: packages (`.ttx`). `format.ts` is what a package is, and reading a zip's
  directory, for both readers: Node's (`scripts/zip.ts`) and the browser's (`browser.ts`, with
  `DecompressionStream`). `store.ts` keeps opened ones in IndexedDB; `open.ts` opens them
  (dropped on the page, or Cmd/Ctrl+O).
- `src/engine/tui/` and `src/ui/tui/`: the text-mode toolkit ([docs](tui.md)). Its views, app and
  themes, framework-free, are in `src/engine/tui/`, on the cell grid in `src/engine/cells/`; the
  host that shows them (`TuiScreen`, and the accessible elements, `Mirror.tsx`) is in
  `src/ui/tui/`, with its demo (`?tui`) in `demo/`.
- `src/ui/`: the React layer. Per-frame text is written straight to the DOM, so React only
  re-renders on structural changes.
- `src/assets/fonts/`: the bundled fonts, and the symbol fonts made for the ones that lack box
  lines, blocks and arrows (`symbols-<font>.otf`). `node scripts/symbols-font.ts` makes them
  again, from each font's measurements and the symbols' shapes in that script; a test fails
  if they're out of date.
