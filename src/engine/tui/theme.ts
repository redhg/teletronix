// The toolkit's colors: a theme names a look for each part (its role), in the PC's 16 colors.
// Turbo Vision's own palette has pairs too faint to read easily (red letters on gray, white
// on green), so the default brightens or darkens those, and marks hotkeys with a line too, not
// only a color. Turbo Vision's colors as they were are TURBO_VISION_AUTHENTIC.

import type { CellStyle } from "../cells/cells.ts";

export interface ThemeStyle {
    /** Indexes into PC_COLORS */
    fg: number;
    bg: number;
    /** A line under the characters (e.g. a hotkey's letter), so it doesn't stand out by color alone */
    underline?: boolean;
}

/** Each part of the toolkit that has a look of its own. */
export const THEME_ROLES = [
    // the desktop's pattern, behind the windows
    "desktop",
    // the menu bar, its menus, and the status line
    "menu",
    "menuHotkey",
    "menuSelected",
    "menuSelectedHotkey",
    "menuDisabled",
    "menuSelectedDisabled",
    // windows: their frames (and titles), active and not, their icons (the close box), and inside
    "windowFrame",
    "windowFrameActive",
    "windowIcon",
    "windowInterior",
    // what a shadow makes of the cells it falls on
    "shadow",
] as const;

export type ThemeRole = (typeof THEME_ROLES)[number];

export interface Theme {
    /** For people, e.g. in a menu of looks */
    label: string;
    /** The desktop's pattern: one character, over and over */
    desktopPattern: string;
    styles: Record<ThemeRole, ThemeStyle>;
}

/**
 * What each role is, for the contrast it needs: text (4.5:1 against its background), a control
 * drawn as a symbol (3:1, e.g. a close box), the text of something that's disabled (none: WCAG
 * leaves it out), or decoration (none).
 */
export const ROLE_KINDS: Record<ThemeRole, "text" | "control" | "disabled" | "decoration"> = {
    desktop: "decoration",
    menu: "text",
    menuHotkey: "text",
    menuSelected: "text",
    menuSelectedHotkey: "text",
    menuDisabled: "disabled",
    menuSelectedDisabled: "disabled",
    windowFrame: "text",
    windowFrameActive: "text",
    windowIcon: "control",
    windowInterior: "text",
    shadow: "decoration",
};

/**
 * Hotkeys, and the text they're in: a hotkey must stand apart from it by more than color alone
 * (an underline), or by enough contrast (3:1) that color is enough.
 */
export const HOTKEY_ROLES: readonly (readonly [hotkey: ThemeRole, text: ThemeRole])[] = [
    ["menuHotkey", "menu"],
    ["menuSelectedHotkey", "menuSelected"],
];

/**
 * States shown by a change of background, and what they change from: the new background must
 * stand apart from the old by 3:1, as anything that shows a state must (WCAG 1.4.11).
 */
export const STATE_ROLES: readonly (readonly [state: ThemeRole, from: ThemeRole])[] = [
    ["menuSelected", "menu"],
];

// PC colors, by name, for the themes below
const BLACK = 0;
const BLUE = 1;
const GREEN = 2;
const RED = 4;
const GRAY = 7;
const LIGHT_GREEN = 10;
const DARK_GRAY = 8;
const YELLOW = 14;
const WHITE = 15;

/** Turbo Vision's look, with every pair readable (WCAG 2.2 AA): the default. */
export const TURBO_VISION: Theme = {
    label: "Default",
    desktopPattern: "░",
    styles: {
        desktop: { fg: GRAY, bg: BLUE },
        menu: { fg: BLACK, bg: GRAY },
        menuHotkey: { fg: BLUE, bg: GRAY, underline: true },
        menuSelected: { fg: WHITE, bg: BLUE },
        menuSelectedHotkey: { fg: YELLOW, bg: BLUE, underline: true },
        menuDisabled: { fg: DARK_GRAY, bg: GRAY },
        menuSelectedDisabled: { fg: GRAY, bg: BLUE },
        windowFrame: { fg: GRAY, bg: BLUE },
        windowFrameActive: { fg: WHITE, bg: BLUE },
        windowIcon: { fg: LIGHT_GREEN, bg: BLUE },
        windowInterior: { fg: YELLOW, bg: BLUE },
        shadow: { fg: DARK_GRAY, bg: BLACK },
    },
};

/**
 * Turbo Vision's colors as they were: some pairs are too faint for everyone to read (red on
 * gray, red on green), and hotkeys stand out by color alone.
 */
export const TURBO_VISION_AUTHENTIC: Theme = {
    label: "Authentic (lower contrast)",
    desktopPattern: "░",
    styles: {
        desktop: { fg: BLUE, bg: GRAY },
        menu: { fg: BLACK, bg: GRAY },
        menuHotkey: { fg: RED, bg: GRAY },
        menuSelected: { fg: BLACK, bg: GREEN },
        menuSelectedHotkey: { fg: RED, bg: GREEN },
        menuDisabled: { fg: DARK_GRAY, bg: GRAY },
        menuSelectedDisabled: { fg: DARK_GRAY, bg: GREEN },
        windowFrame: { fg: GRAY, bg: BLUE },
        windowFrameActive: { fg: WHITE, bg: BLUE },
        windowIcon: { fg: LIGHT_GREEN, bg: BLUE },
        windowInterior: { fg: YELLOW, bg: BLUE },
        shadow: { fg: DARK_GRAY, bg: BLACK },
    },
};

/** The themes the toolkit comes with, the default first. */
export const THEMES: readonly Theme[] = [TURBO_VISION, TURBO_VISION_AUTHENTIC];

/** A theme's look for a role, as cells have it (the same object each time). */
export function cellStyle(theme: Theme, role: ThemeRole): Readonly<CellStyle> {
    let styles = cache.get(theme);
    if (!styles) {
        styles = new Map();
        cache.set(theme, styles);
    }
    let style = styles.get(role);
    if (!style) {
        const { fg, bg, underline } = theme.styles[role];
        style = { fg, bg, blink: false, ...(underline ? { underline } : {}) };
        styles.set(role, style);
    }
    return style;
}

const cache = new WeakMap<Theme, Map<ThemeRole, CellStyle>>();
