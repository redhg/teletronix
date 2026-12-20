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
    // dialogs: their frames, close box, inside (and its text, labels), and labels' hotkeys
    "dialogFrame",
    "dialogFrameActive",
    "dialogIcon",
    "dialogInterior",
    "dialogHotkey",
    // buttons: as they are, the default (Enter presses it), with the focus, disabled; the
    // shadow under them
    "button",
    "buttonHotkey",
    "buttonDefault",
    "buttonDefaultHotkey",
    "buttonSelected",
    "buttonSelectedHotkey",
    "buttonDisabled",
    "buttonShadow",
    // input lines: their text, what's selected in it, the cursor, and the arrows that say
    // there's more to either side
    "input",
    "inputSelected",
    "inputCaret",
    "inputArrow",
    // list boxes, and the item that's selected
    "list",
    "listSelected",
    // scroll bars: arrows, track and thumb
    "scrollBar",
    // text views
    "textView",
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
    dialogFrame: "text",
    dialogFrameActive: "text",
    dialogIcon: "control",
    dialogInterior: "text",
    dialogHotkey: "text",
    button: "text",
    buttonHotkey: "text",
    buttonDefault: "text",
    buttonDefaultHotkey: "text",
    buttonSelected: "text",
    buttonSelectedHotkey: "text",
    buttonDisabled: "disabled",
    buttonShadow: "decoration",
    input: "text",
    inputSelected: "text",
    inputCaret: "control",
    inputArrow: "control",
    list: "text",
    listSelected: "text",
    scrollBar: "control",
    textView: "text",
    shadow: "decoration",
};

/**
 * Hotkeys, and the text they're in: a hotkey must stand apart from it by more than color alone
 * (an underline), or by enough contrast (3:1) that color is enough.
 */
export const HOTKEY_ROLES: readonly (readonly [hotkey: ThemeRole, text: ThemeRole])[] = [
    ["menuHotkey", "menu"],
    ["menuSelectedHotkey", "menuSelected"],
    ["dialogHotkey", "dialogInterior"],
    ["buttonHotkey", "button"],
    ["buttonDefaultHotkey", "buttonDefault"],
    ["buttonSelectedHotkey", "buttonSelected"],
];

/**
 * States shown by a change of background, and what they change from: the new background must
 * stand apart from the old by 3:1, as anything that shows a state must (WCAG 1.4.11).
 */
export const STATE_ROLES: readonly (readonly [state: ThemeRole, from: ThemeRole])[] = [
    ["menuSelected", "menu"],
    ["buttonSelected", "button"],
    ["buttonSelected", "buttonDefault"],
    ["inputSelected", "input"],
    ["listSelected", "list"],
];

// PC colors, by name, for the themes below
const BLACK = 0;
const BLUE = 1;
const GREEN = 2;
const CYAN = 3;
const RED = 4;
const GRAY = 7;
const LIGHT_GREEN = 10;
const DARK_GRAY = 8;
const LIGHT_CYAN = 11;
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
        dialogFrame: { fg: BLACK, bg: GRAY },
        dialogFrameActive: { fg: BLACK, bg: GRAY },
        dialogIcon: { fg: BLUE, bg: GRAY },
        dialogInterior: { fg: BLACK, bg: GRAY },
        dialogHotkey: { fg: BLUE, bg: GRAY, underline: true },
        button: { fg: BLACK, bg: GREEN },
        buttonHotkey: { fg: BLACK, bg: GREEN, underline: true },
        buttonDefault: { fg: BLACK, bg: CYAN },
        buttonDefaultHotkey: { fg: BLUE, bg: CYAN, underline: true },
        buttonSelected: { fg: WHITE, bg: BLUE },
        buttonSelectedHotkey: { fg: YELLOW, bg: BLUE, underline: true },
        buttonDisabled: { fg: DARK_GRAY, bg: GREEN },
        buttonShadow: { fg: BLACK, bg: GRAY },
        input: { fg: WHITE, bg: BLUE },
        inputSelected: { fg: BLACK, bg: CYAN },
        inputCaret: { fg: BLUE, bg: WHITE },
        inputArrow: { fg: LIGHT_GREEN, bg: BLUE },
        list: { fg: BLACK, bg: CYAN },
        listSelected: { fg: WHITE, bg: BLUE },
        scrollBar: { fg: BLUE, bg: CYAN },
        textView: { fg: YELLOW, bg: BLUE },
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
        dialogFrame: { fg: BLACK, bg: GRAY },
        dialogFrameActive: { fg: WHITE, bg: GRAY },
        dialogIcon: { fg: LIGHT_GREEN, bg: GRAY },
        dialogInterior: { fg: BLACK, bg: GRAY },
        dialogHotkey: { fg: YELLOW, bg: GRAY },
        button: { fg: BLACK, bg: GREEN },
        buttonHotkey: { fg: YELLOW, bg: GREEN },
        buttonDefault: { fg: LIGHT_CYAN, bg: GREEN },
        buttonDefaultHotkey: { fg: YELLOW, bg: GREEN },
        buttonSelected: { fg: WHITE, bg: GREEN },
        buttonSelectedHotkey: { fg: YELLOW, bg: GREEN },
        buttonDisabled: { fg: DARK_GRAY, bg: GREEN },
        buttonShadow: { fg: BLACK, bg: GRAY },
        input: { fg: WHITE, bg: BLUE },
        inputSelected: { fg: WHITE, bg: GREEN },
        inputCaret: { fg: BLUE, bg: WHITE },
        inputArrow: { fg: LIGHT_GREEN, bg: BLUE },
        list: { fg: BLACK, bg: CYAN },
        listSelected: { fg: WHITE, bg: GREEN },
        scrollBar: { fg: BLUE, bg: CYAN },
        textView: { fg: YELLOW, bg: BLUE },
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
