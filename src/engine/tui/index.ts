// The toolkit's framework-free half: the views and the app. Programs use it through
// src/ui/tui/index.ts, which adds the host that shows it.

export { type AccessNode, accessNodes } from "./access.ts";
export { BUILT_IN_COMMANDS, TuiApp, type TuiAppOptions, type TuiSnapshot } from "./app.ts";
export { Button, type ButtonOptions } from "./button.ts";
export { Desktop } from "./desktop.ts";
export { CANCEL, Dialog, type DialogOptions } from "./dialog.ts";
export type { Rect } from "./geometry.ts";
export { InputLine, type InputLineOptions } from "./input-line.ts";
export {
    ariaShortcut,
    type KeyPlatform,
    matchesShortcut,
    parseShortcut,
    press,
    type Shortcut,
    shortcutLabel,
    type TuiKey,
} from "./keys.ts";
export { Label, type LabelOptions, StaticText, type StaticTextOptions } from "./label.ts";
export { ListBox, type ListBoxOptions } from "./list-box.ts";
export { type Menu, MenuBar, type MenuEntry, type MenuItem } from "./menu.ts";
export { type StatusItem, StatusLine } from "./status-line.ts";
export { Surface } from "./surface.ts";
export { TextView, type TextViewOptions } from "./text-view.ts";
export {
    cellStyle,
    THEME_ROLES,
    THEMES,
    type Theme,
    type ThemeRole,
    type ThemeStyle,
    TURBO_VISION,
    TURBO_VISION_AUTHENTIC,
} from "./theme.ts";
export type { Point, PointerGrab } from "./view.ts";
export { focusView, Group, View } from "./view.ts";
export { Window, type WindowOptions, type WindowPalette } from "./window.ts";
