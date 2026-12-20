import type { AccessNode } from "./access.ts";
import type { Rect } from "./geometry.ts";
import {
    ariaShortcut,
    matchesShortcut,
    parseShortcut,
    type Shortcut,
    shortcutLabel,
    type TuiKey,
} from "./keys.ts";
import type { Surface } from "./surface.ts";
import { labelHotkey, labelWidth, plainLabel } from "./text.ts";
import { castShadow, View } from "./view.ts";

export interface MenuItem {
    /** Its label, with its hotkey letter marked: "~N~ew window" */
    text: string;
    /** The command it gives (see TuiApp's onCommand) */
    command: string;
    /** A key that gives it from anywhere, as written: "Alt+X", "F6". Shown beside it. */
    key?: string;
    /** Shown, but can't be chosen */
    disabled?: boolean;
    /**
     * For one of a set of choices (only one of them chosen): whether it's the one. Shown with
     * a check mark, and a radio menu item for assistive technology.
     */
    checked?: boolean;
}

/** A menu's entry: an item, or "-" for a line between them. */
export type MenuEntry = MenuItem | "-";

export interface Menu {
    /** Its name in the menu bar, with its hotkey letter marked: "~F~ile" (and Alt+F opens it) */
    title: string;
    items: readonly MenuEntry[];
}

/** Space either side of a menu's name in the bar */
const PAD = 1;
/** Where the bar's first menu starts */
const START = 1;

/**
 * The top row: menus' names, and their menus dropping down from them. F10 goes to the bar, and
 * Alt and a menu's hotkey letter opens its menu; then the arrow keys go from item to item and
 * menu to menu, Enter (or an item's letter) chooses, and Esc goes back. Items' own keys work
 * from anywhere.
 *
 * For assistive technology it's WAI-ARIA's menu bar: a menubar of menuitems, each opening a
 * menu, with the focus on the item that's picked out.
 */
export class MenuBar extends View {
    private menus: readonly Menu[];
    /** Whether the bar has the keyboard, with a menu's name picked out */
    private active = false;
    /** Whether the picked menu's open */
    private open = false;
    /** The picked menu, and its picked item (an index into its items) */
    private menuAt = 0;
    private itemAt = -1;

    constructor(bounds: Rect, menus: readonly Menu[]) {
        super(bounds);
        this.menus = menus;
    }

    /** Changes the menus (e.g. an item's checked or disabled). */
    setMenus(menus: readonly Menu[]): void {
        this.menus = menus;
        this.menuAt = Math.min(this.menuAt, Math.max(0, menus.length - 1));
        if (this.open) this.itemAt = this.firstItem(this.menuAt);
        this.invalidate();
    }

    /** Whether it has the keyboard (the bar, or an open menu). */
    get isActive(): boolean {
        return this.active;
    }

    /** Goes to the bar (as F10 does): its first menu's name picked out, the menu still shut. */
    enter(): void {
        this.active = true;
        this.open = false;
        this.menuAt = 0;
        this.itemAt = -1;
        this.invalidate();
    }

    /** Leaves the bar and its menus, back to wherever the keyboard was. */
    leave(): void {
        if (!this.active) return;
        this.active = false;
        this.open = false;
        this.itemAt = -1;
        this.invalidate();
    }

    /** Opens a menu, its first item that can be chosen picked out. */
    openMenu(index: number): void {
        if (!this.menus[index]) return;
        this.active = true;
        this.open = true;
        this.menuAt = index;
        this.itemAt = this.firstItem(index);
        this.invalidate();
    }

    // ─── Keys ───────────────────────────────────────────────────────────────

    /** Keys while it has the keyboard: all of them. */
    override handleKey(key: TuiKey): boolean {
        if (!this.active) return false;
        const plain = !key.alt && !key.ctrl && !key.meta;
        const count = this.menus.length;
        switch (plain ? key.key : "") {
            case "ArrowLeft":
            case "ArrowRight": {
                const to = (this.menuAt + (key.key === "ArrowLeft" ? -1 : 1) + count) % count;
                if (this.open) this.openMenu(to);
                else this.pick(to);
                return true;
            }
            case "ArrowDown":
            case "ArrowUp":
                if (this.open) this.step(key.key === "ArrowUp" ? -1 : 1);
                else {
                    // (up, from the bar, opens a menu at its last item)
                    this.openMenu(this.menuAt);
                    if (key.key === "ArrowUp") this.itemAt = this.lastItem(this.menuAt);
                }
                return true;
            case "Home":
            case "End":
                if (this.open) {
                    this.itemAt =
                        key.key === "Home"
                            ? this.firstItem(this.menuAt)
                            : this.lastItem(this.menuAt);
                    this.invalidate();
                }
                return true;
            case "Enter":
            case " ":
                if (!this.open) this.openMenu(this.menuAt);
                else this.choose(this.itemAt);
                return true;
            case "Escape":
                // a menu shuts, back to its name in the bar; then the bar's left
                if (this.open) {
                    this.open = false;
                    this.itemAt = -1;
                    this.invalidate();
                } else this.leave();
                return true;
            case "Tab":
            case "F10":
                this.leave();
                return true;
        }
        // Alt and a menu's letter: that menu
        const menu = this.menuForKey(key);
        if (menu !== -1) {
            this.openMenu(menu);
            return true;
        }
        // an open menu's item, by its letter
        if (this.open && plain && key.key.length === 1) {
            const letter = key.key.toLowerCase();
            const index = this.entries(this.menuAt).findIndex(
                (entry) => entry !== "-" && labelHotkey(entry.text) === letter,
            );
            if (index !== -1) this.choose(index);
            return true;
        }
        // (anything else waits, as the menus are open)
        return true;
    }

    /**
     * Keys from anywhere, while it doesn't have the keyboard: F10, Alt and a menu's letter, and
     * items' own keys.
     */
    handleShortcut(key: TuiKey): boolean {
        if (this.active) return false;
        if (key.key === "F10" && !key.alt && !key.ctrl && !key.meta && !key.shift) {
            this.enter();
            return true;
        }
        const menu = this.menuForKey(key);
        if (menu !== -1) {
            this.openMenu(menu);
            return true;
        }
        for (const entry of this.menus.flatMap((menu) => menu.items)) {
            if (entry === "-" || !entry.key || entry.disabled) continue;
            if (matchesShortcut(parseShortcut(entry.key), key)) {
                this.host?.command(entry.command);
                return true;
            }
        }
        return false;
    }

    // ─── Mouse ──────────────────────────────────────────────────────────────

    override activate(id: string): void {
        const menu = this.menus.findIndex((_, index) => this.titleId(index) === id);
        if (menu !== -1) {
            // a menu's name: opens it, or shuts it if it's open
            if (this.open && this.menuAt === menu) this.leave();
            else this.openMenu(menu);
            return;
        }
        const item = this.entries(this.menuAt).findIndex(
            (_, index) => this.itemId(this.menuAt, index) === id,
        );
        if (item !== -1) this.choose(item);
    }

    /** Whether an accessible element's id is the bar's, or one of its menus' or items'. */
    owns(id: string): boolean {
        return id === this.id || id.startsWith(`${this.id}-`);
    }

    // ─── Drawing ────────────────────────────────────────────────────────────

    override draw(surface: Surface): void {
        const normal = surface.style("menu");
        surface.fill({ x: 0, y: 0, width: this.bounds.width, height: 1 }, " ", normal);
        for (const [index, menu] of this.menus.entries()) {
            const { x, width } = this.titleSpan(index);
            const picked = this.active && this.menuAt === index;
            const style = surface.style(picked ? "menuSelected" : "menu");
            const hotkey = surface.style(picked ? "menuSelectedHotkey" : "menuHotkey");
            surface.fill({ x, y: 0, width, height: 1 }, " ", style);
            surface.label(x + PAD, 0, menu.title, style, hotkey);
        }
    }

    /** Draws the open menu, if one is, over everything else (on the whole screen's surface). */
    drawMenu(surface: Surface): void {
        if (!this.open) return;
        const box = this.menuBox(this.menuAt);
        const normal = surface.style("menu");
        const { x, y, width, height } = box;
        surface.fill(box, " ", normal);
        surface.put(x, y, "┌", normal);
        surface.put(x + width - 1, y, "┐", normal);
        surface.put(x, y + height - 1, "└", normal);
        surface.put(x + width - 1, y + height - 1, "┘", normal);
        for (let column = x + 1; column < x + width - 1; column++) {
            surface.put(column, y, "─", normal);
            surface.put(column, y + height - 1, "─", normal);
        }
        const platform = this.host?.platform ?? "pc";
        for (const [index, entry] of this.entries(this.menuAt).entries()) {
            const row = y + 1 + index;
            if (entry === "-") {
                surface.put(x, row, "├", normal);
                for (let column = x + 1; column < x + width - 1; column++) {
                    surface.put(column, row, "─", normal);
                }
                surface.put(x + width - 1, row, "┤", normal);
                continue;
            }
            surface.put(x, row, "│", normal);
            surface.put(x + width - 1, row, "│", normal);
            const picked = index === this.itemAt;
            const [style, hotkey] = entry.disabled
                ? [picked ? "menuSelectedDisabled" : "menuDisabled"]
                : picked
                  ? ["menuSelected", "menuSelectedHotkey"]
                  : ["menu", "menuHotkey"];
            const look = surface.style(style as "menu");
            const hot = surface.style((hotkey ?? style) as "menu");
            surface.fill({ x: x + 1, y: row, width: width - 2, height: 1 }, " ", look);
            if (entry.checked) surface.put(x + 1, row, "√", look);
            surface.label(x + 2, row, entry.text, look, hot);
            if (entry.key) {
                const label = shortcutLabel(parseShortcut(entry.key), platform);
                surface.text(x + width - 2 - labelWidth(label), row, label, look);
            }
        }
        castShadow(surface, box);
    }

    // ─── For assistive technology ───────────────────────────────────────────

    override access(): AccessNode {
        const screen = this.screenBounds();
        const bar: AccessNode = {
            id: this.id,
            role: "menubar",
            name: "Menu bar",
            keyshortcuts: "F10",
            orientation: "horizontal",
            rect: screen,
            children: this.menus.map((menu, index) => {
                const { x, width } = this.titleSpan(index);
                const hotkey = labelHotkey(menu.title);
                return {
                    id: this.titleId(index),
                    role: "menuitem",
                    name: plainLabel(menu.title),
                    hasPopup: "menu",
                    expanded: this.open && this.menuAt === index,
                    ...(this.open && this.menuAt === index ? { controls: this.menuId(index) } : {}),
                    ...(hotkey ? { keyshortcuts: `Alt+${hotkey.toUpperCase()}` } : {}),
                    rect: { x: screen.x + x, y: screen.y, width, height: 1 },
                    focusable: true,
                    focusDrawn: true,
                    target: true,
                };
            }),
        };
        if (!this.open) return bar;
        // the open menu: beside the bar (a menu can't be inside a menu item), named by its title
        const box = this.menuBox(this.menuAt);
        const menu: AccessNode = {
            id: this.menuId(this.menuAt),
            role: "menu",
            labelledBy: this.titleId(this.menuAt),
            orientation: "vertical",
            rect: box,
            children: this.entries(this.menuAt).map((entry, index): AccessNode => {
                const rect = {
                    x: box.x + 1,
                    y: box.y + 1 + index,
                    width: box.width - 2,
                    height: 1,
                };
                const id = this.itemId(this.menuAt, index);
                if (entry === "-") return { id, role: "separator", rect };
                const shortcut = entry.key ? parseShortcut(entry.key) : undefined;
                return {
                    id,
                    role: entry.checked === undefined ? "menuitem" : "menuitemradio",
                    name: plainLabel(entry.text),
                    ...(entry.checked === undefined ? {} : { checked: entry.checked }),
                    ...(entry.disabled ? { disabled: true } : {}),
                    ...(shortcut ? { keyshortcuts: ariaShortcut(shortcut) } : {}),
                    rect,
                    focusable: true,
                    focusDrawn: true,
                    target: true,
                };
            }),
        };
        return { id: `${this.id}-all`, role: "none", children: [bar, menu] };
    }

    override focusId(): string {
        if (this.open && this.itemAt !== -1) return this.itemId(this.menuAt, this.itemAt);
        return this.titleId(this.menuAt);
    }

    // ─── Where things are ───────────────────────────────────────────────────

    /** Where a menu's name is in the bar, padding and all. */
    private titleSpan(index: number): { x: number; width: number } {
        let x = START;
        for (let i = 0; i < index; i++) x += labelWidth(this.menus[i]?.title ?? "") + 2 * PAD;
        return { x, width: labelWidth(this.menus[index]?.title ?? "") + 2 * PAD };
    }

    /** A menu's box on the screen, frame and all, under its name (and on the screen). */
    private menuBox(index: number): Rect {
        const platform = this.host?.platform ?? "pc";
        const entries = this.entries(index);
        let text = 0;
        let keys = 0;
        for (const entry of entries) {
            if (entry === "-") continue;
            text = Math.max(text, labelWidth(entry.text));
            if (entry.key)
                keys = Math.max(keys, shortcutLabel(parseShortcut(entry.key), platform).length);
        }
        // "│√Text  Alt+X │"
        const width = 2 + text + (keys ? 2 + keys : 0) + 2;
        const screen = this.screenBounds();
        const most = Math.max(0, this.bounds.width - width);
        const x = Math.min(screen.x + this.titleSpan(index).x, screen.x + most);
        return { x, y: screen.y + 1, width, height: entries.length + 2 };
    }

    private entries(index: number): readonly MenuEntry[] {
        return this.menus[index]?.items ?? [];
    }

    private pick(index: number): void {
        this.menuAt = index;
        this.invalidate();
    }

    /** Picks the next item (or the one before), round and round, past the lines. */
    private step(by: -1 | 1): void {
        const entries = this.entries(this.menuAt);
        if (entries.every((entry) => entry === "-")) return;
        let at = this.itemAt;
        do at = (at + by + entries.length) % entries.length;
        while (entries[at] === "-");
        this.itemAt = at;
        this.invalidate();
    }

    private firstItem(index: number): number {
        return this.entries(index).findIndex((entry) => entry !== "-");
    }

    private lastItem(index: number): number {
        return this.entries(index).findLastIndex((entry) => entry !== "-");
    }

    /** Chooses an item: its command, once the menus are shut. Disabled ones do nothing. */
    private choose(index: number): void {
        const entry = this.entries(this.menuAt)[index];
        if (!entry || entry === "-" || entry.disabled) return;
        this.leave();
        this.host?.command(entry.command);
    }

    /** The menu whose Alt and letter this is, or -1. */
    private menuForKey(key: TuiKey): number {
        if (!key.alt || key.ctrl || key.meta) return -1;
        return this.menus.findIndex((menu) => {
            const letter = labelHotkey(menu.title);
            return letter !== undefined && matchesShortcut(altOf(letter), key);
        });
    }

    private titleId(index: number): string {
        return `${this.id}-title-${index}`;
    }

    private menuId(index: number): string {
        return `${this.id}-menu-${index}`;
    }

    private itemId(menu: number, index: number): string {
        return `${this.id}-item-${menu}-${index}`;
    }
}

const altOf = (letter: string): Shortcut => ({ key: letter, alt: true, ctrl: false, shift: false });
