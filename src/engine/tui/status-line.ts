import type { AccessNode } from "./access.ts";
import {
    ariaShortcut,
    matchesShortcut,
    parseShortcut,
    type Shortcut,
    type TuiKey,
} from "./keys.ts";
import type { Surface } from "./surface.ts";
import { labelWidth } from "./text.ts";
import { View } from "./view.ts";

export interface StatusItem {
    /** The key that works it, as written: "Alt+X", "F10". Shown before its text. */
    key: string;
    /** What it does, in a few words: "Exit" */
    text: string;
    /** The command it gives (see TuiApp's onCommand) */
    command: string;
}

/** Space between items, and at the start of the line. */
const GAP = 1;

/**
 * The bottom line: keys and what they do, from anywhere ("Alt+X Exit"). Each item is a button
 * too, for a click, a tap, or a screen reader.
 */
export class StatusLine extends View {
    private items: { item: StatusItem; shortcut: Shortcut; x: number; width: number }[] = [];

    constructor(bounds: StatusLine["bounds"], items: readonly StatusItem[]) {
        super(bounds);
        this.setItems(items);
    }

    /** Changes the items (e.g. for whatever has the focus). */
    setItems(items: readonly StatusItem[]): void {
        let x = GAP;
        this.items = items.map((item) => {
            // " Alt+X Exit "
            const width = labelWidth(item.key) + 1 + labelWidth(item.text) + 2;
            const placed = { item, shortcut: parseShortcut(item.key), x, width };
            x += width + GAP - 1;
            return placed;
        });
        this.invalidate();
    }

    override draw(surface: Surface): void {
        const normal = surface.style("menu");
        const hotkey = surface.style("menuHotkey");
        surface.fill({ x: 0, y: 0, width: this.bounds.width, height: 1 }, " ", normal);
        for (const { item, x } of this.items) {
            const at = x + 1 + surface.text(x + 1, 0, item.key, hotkey);
            surface.text(at + 1, 0, item.text, normal);
        }
    }

    override handleKey(key: TuiKey): boolean {
        const found = this.items.find(({ shortcut }) => matchesShortcut(shortcut, key));
        if (!found) return false;
        this.host?.command(found.item.command);
        return true;
    }

    /** Clicking an item (see access): the item's command. */
    override activate(id: string): void {
        const found = this.items.find((_, index) => this.itemId(index) === id);
        if (found) this.host?.command(found.item.command);
    }

    override access(): AccessNode {
        const screen = this.screenBounds();
        return {
            id: this.id,
            role: "group",
            name: "Status line",
            rect: screen,
            children: this.items.map(({ item, shortcut, x, width }, index) => ({
                id: this.itemId(index),
                role: "button",
                name: item.text,
                keyshortcuts: ariaShortcut(shortcut),
                rect: { x: screen.x + x, y: screen.y, width, height: 1 },
                target: true,
            })),
        };
    }

    /** The id of an item's accessible element. */
    private itemId(index: number): string {
        return `${this.id}-${index}`;
    }
}
