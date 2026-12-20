# The text-mode toolkit

A toolkit for text-mode apps in the style of Borland's Turbo Vision (DOS, early 1990s): a
desktop, windows, menus, a status line and dialogs, drawn in a PC's 80×25 character cells.
It's for programs built on Teletronix in TypeScript, such as a game on a fork of it: there's
no JSON for it yet.

**Being built.** So far: the desktop, windows, the menu bar, the status line, themes, and the
accessible elements. Dialogs and their controls, and an overlay above a running program, come
next
(see [ROADMAP.md](../ROADMAP.md)). The demo is `?tui`, on the dev server (`npm run dev`) only
for now.

## Using it
Everything is in `src/ui/tui/index.ts`.

```tsx
import { TuiApp, TuiScreen, Window } from "./ui/tui/index.ts";

const app = new TuiApp({
    label: "Ship's computer", // its name, for assistive technology
    menus: [
        {
            title: "~F~ile", // ~ marks the hotkey: Alt+F
            items: [
                { text: "~N~ew", command: "new" },
                "-", // a line between items
                { text: "E~x~it", command: "quit", key: "Alt+X" },
            ],
        },
    ],
    status: [{ key: "Alt+X", text: "Exit", command: "quit" }],
    onCommand: (command) => { /* "new", "quit" */ },
});
app.open(new Window({ title: "Log", bounds: { x: 2, y: 1, width: 40, height: 12 } }));
root.render(<TuiScreen app={app} />);
```

- `TuiApp` is the app itself, with no framework: its views, what they draw, and the keys and
  commands. `TuiScreen` shows it over the whole window and passes it keys and clicks.
- **Windows:** `app.open(window)` puts one on the desktop, at the front, with the focus.
  Its `bounds` are in the desktop's cells (below the menu bar). The front window is active: a
  double frame and a close box. A click raises a window, and its title bar drags it. F6 and
  Shift+F6 go through the windows, and Alt+F3 (or the close box) closes the active one, which
  calls its `onClose`. `window.add(view)` puts a view inside it.
- **Menu bar:** `menus` run along the top row, each with its items, which give commands. F10,
  or Alt and a menu's hotkey, goes to the bar; the arrow keys go from menu to menu and item to
  item, Enter (or an item's hotkey) chooses, and Esc steps back to where the focus was. An
  item's `key` works from anywhere, and is shown beside it. `disabled` items can't be chosen;
  `checked` ones are ticked (as a choice of one, `menuitemradio`). `app.menuBar.setMenus(…)`
  changes them.
- **Status line:** `status` items run along the bottom row. Each one's key works from
  anywhere, and the item is a button too. `app.statusLine.setItems(…)` changes them.
- **Keys on a Mac:** shortcuts are written once, PC-style (`"Alt+X"`), and shown as the
  player's keyboard has them: "Opt+X" on a Mac, where Option is the same key (matched by its
  place on the keyboard, since Option with a letter types a symbol). `TuiScreen` finds out
  which from the browser; `platform: "mac"` or `"pc"` on the app decides instead. For
  assistive technology they stay `Alt+X` (`aria-keyshortcuts`), which VoiceOver reads as
  Option. Cmd isn't used: browsers keep most Cmd shortcuts for themselves. Function keys
  need fn on most Mac keyboards, so every function-key command should be in a menu as well,
  which Option and a letter reaches.
- **Commands:** menu items and status line items (and, to come, buttons) give commands,
  which reach `onCommand` unless the app takes them. It takes four itself
  (`BUILT_IN_COMMANDS`), with their keys: `menu` (F10), `next` (F6), `previous` (Shift+F6) and
  `close` (Alt+F3). Menus and the status line can give those too.
- **Themes:** `theme` (or `app.setTheme`) sets the colors. `TURBO_VISION`, the default, is
  Turbo Vision's look with every pair readable: a gray `░` desktop on blue, menus in black on
  gray, hotkeys in blue and underlined, and the selection in white on blue.
  `TURBO_VISION_AUTHENTIC`, labelled "Authentic (lower contrast)", is its colors as they were.
  A theme of your own gives a look (`fg` and `bg`, from the PC's 16 colors) for each role in
  `THEME_ROLES`.
- **Size:** 80×25 cells, by default (`columns`, `rows`). `TuiScreen` makes them as big as fit
  the window, but never shorter than 24 CSS pixels; `textSize` makes them bigger. A screen
  bigger than the window scrolls.
- **Filling the window:** with `fill: true`, the app is as many cells as fit the window
  instead, at their smallest (24 CSS pixels high, times `textSize`), and changes with it.
  `columns` and `rows` are then the least it's made: a smaller window scrolls, as above.
  When its size changes, the menu bar and status line stretch, a window that sticks out is
  moved back in as far as it goes, an open menu shuts, and `onResize(columns, rows)` is
  called, to lay out windows again. `app.resize(columns, rows)` changes the size itself. Zoom
  makes cells bigger, so fewer fit.

## Accessibility
The toolkit meets WCAG 2.2 AA, with two parts of it decided otherwise, on purpose (below).

**One source for what's seen and what's read.** Each view draws its cells and describes
itself (`AccessNode`): its role, from the WAI-ARIA Authoring Practices' pattern for that kind
of control, its name, its state, its keys, and its cells. `TuiScreen` makes real elements from
those descriptions, each over its cells: they hold the keyboard's focus, and take the clicks
meant for their views. Screen readers follow real focus, and read the real text. The cells
themselves are hidden from them.

**Clicks.** A view's element is its hit area: its cells, or more, up to 24 by 24 CSS pixels
where its cells are smaller and there's room, without reaching another target (WCAG 2.5.8).
A click anywhere in it is a click on the view.

**Contrast.** The default theme's text is at least 4.5:1 against its background. Hotkeys
are underlined as well as colored, so they don't stand out by color alone. A state shown by a
background (a selection) is at least 3:1 from the background it replaces. Its unit test
checks all of this (`src/engine/tui/theme.test.ts`): axe, in the browser tests, can't, since
the colors are in the cells, not in the elements' text. The authentic theme is lower contrast,
and says so in its name.

**Focus.** Whatever has the focus draws it in its cells. An element that doesn't gets a ring.

**Motion.** Nothing flashes more than three times a second, and blinking stops for
`prefers-reduced-motion`.

### Decided otherwise, on purpose
- **Reflow (1.4.10).** A text-mode screen is a two-dimensional layout, which 1.4.10 allows
  for: its rows and columns carry its meaning (windows over a desktop, a menu under its name,
  the status line at the bottom). So it doesn't reflow into one column at 320 pixels wide.
  Instead, text can still be made bigger: cells are never shorter than 24 CSS pixels, and
  grow with browser zoom and `textSize` past the window, which then scrolls. Whatever has the
  focus is scrolled into view, so the keyboard's place is never off the screen.
- **Text spacing (1.4.12) and images of text (1.4.5).** The cells are drawn in one font, each
  character in its cell, so they can't take a reader's own spacing or font: as a terminal's,
  the presentation is essential. The accessible elements hold the same text as real text, for
  assistive technology and a reader's own styles to work with.
