// Keys as the toolkit sees them: plain data, so the views never touch the DOM (the host turns
// a KeyboardEvent into a TuiKey), and shortcuts written as people write them: "Alt+X", "F10".

/** A key press. `key` and `code` are KeyboardEvent's. */
export interface TuiKey {
    key: string;
    code: string;
    alt: boolean;
    ctrl: boolean;
    shift: boolean;
    meta: boolean;
}

/** A key press for tests and the like: `press("Tab", { shift: true })`. */
export function press(key: string, modifiers: Partial<Omit<TuiKey, "key">> = {}): TuiKey {
    const code = /^[a-z]$/i.test(key)
        ? `Key${key.toUpperCase()}`
        : /^\d$/.test(key)
          ? `Digit${key}`
          : key;
    return { key, code, alt: false, ctrl: false, shift: false, meta: false, ...modifiers };
}

/** A key with its modifiers, as a menu or the status line shows it. */
export interface Shortcut {
    /** KeyboardEvent.key, lower case for a letter */
    key: string;
    alt: boolean;
    ctrl: boolean;
    shift: boolean;
}

/** Other names people write keys by. */
const NAMES: Record<string, string> = {
    esc: "Escape",
    escape: "Escape",
    enter: "Enter",
    tab: "Tab",
    del: "Delete",
    delete: "Delete",
    ins: "Insert",
    insert: "Insert",
    space: " ",
    home: "Home",
    end: "End",
    pgup: "PageUp",
    pgdn: "PageDown",
    up: "ArrowUp",
    down: "ArrowDown",
    left: "ArrowLeft",
    right: "ArrowRight",
};

/** Reads a shortcut as written: "Alt+X", "F10", "Shift+Tab", "Ctrl+Del". */
export function parseShortcut(text: string): Shortcut {
    const parts = text.split("+").map((part) => part.trim());
    const name = parts.pop() ?? "";
    const modifiers = new Set(parts.map((part) => part.toLowerCase()));
    const lower = name.toLowerCase();
    const key = NAMES[lower] ?? (/^f\d{1,2}$/.test(lower) ? name.toUpperCase() : lower);
    return {
        key,
        alt: modifiers.has("alt"),
        ctrl: modifiers.has("ctrl"),
        shift: modifiers.has("shift"),
    };
}

/**
 * Whether a key press is a shortcut. With Alt, a letter or digit is matched by where it is on
 * the keyboard, since Option and a letter types a symbol on a Mac.
 */
export function matchesShortcut(shortcut: Shortcut, key: TuiKey): boolean {
    if (key.alt !== shortcut.alt || key.ctrl !== shortcut.ctrl || key.meta) return false;
    const single = shortcut.key.length === 1;
    // (Shift makes a letter a capital, but it's the same key)
    if (!single && key.shift !== shortcut.shift) return false;
    if (single && shortcut.shift && !key.shift) return false;
    if (key.key.toLowerCase() === shortcut.key.toLowerCase()) return true;
    if (shortcut.alt && single) {
        const code = /\d/.test(shortcut.key)
            ? `Digit${shortcut.key}`
            : `Key${shortcut.key.toUpperCase()}`;
        return key.code === code;
    }
    return false;
}

/** A shortcut as aria-keyshortcuts has it: "Alt+X", "F10", "Shift+Tab". */
export function ariaShortcut(shortcut: Shortcut): string {
    const name =
        shortcut.key === " "
            ? "Space"
            : shortcut.key.length === 1
              ? shortcut.key.toUpperCase()
              : shortcut.key;
    return [shortcut.ctrl && "Control", shortcut.alt && "Alt", shortcut.shift && "Shift", name]
        .filter(Boolean)
        .join("+");
}

/**
 * Which keyboard shortcuts are written for: a Mac's has Option where a PC's has Alt (the same
 * key, matched by place: see matchesShortcut).
 */
export type KeyPlatform = "mac" | "pc";

/** Shorter names for keys, to show. */
const SHOWN: Record<string, string> = {
    Escape: "Esc",
    Delete: "Del",
    Insert: "Ins",
    PageUp: "PgUp",
    PageDown: "PgDn",
    ArrowUp: "Up",
    ArrowDown: "Down",
    ArrowLeft: "Left",
    ArrowRight: "Right",
    " ": "Space",
};

/** A shortcut as people with this keyboard know it: "Alt+X" on a PC, "Opt+X" on a Mac. */
export function shortcutLabel(shortcut: Shortcut, platform: KeyPlatform): string {
    const name =
        SHOWN[shortcut.key] ??
        (shortcut.key.length === 1 ? shortcut.key.toUpperCase() : shortcut.key);
    return [
        shortcut.ctrl && "Ctrl",
        shortcut.alt && (platform === "mac" ? "Opt" : "Alt"),
        shortcut.shift && "Shift",
        name,
    ]
        .filter(Boolean)
        .join("+");
}
