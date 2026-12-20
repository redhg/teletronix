// The toolkit's framework-free half: the views and the app. Programs use it through
// src/ui/tui/index.ts, which adds the host that shows it.

export { type AccessNode, accessNodes } from "./access.ts";
export { TuiApp, type TuiAppOptions, type TuiSnapshot } from "./app.ts";
export { Desktop } from "./desktop.ts";
export type { Rect } from "./geometry.ts";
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
export { type StatusItem, StatusLine } from "./status-line.ts";
export { Surface } from "./surface.ts";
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
export { Group, View } from "./view.ts";
