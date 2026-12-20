import type { AccessNode } from "./access.ts";
import type { Rect } from "./geometry.ts";
import type { TuiKey } from "./keys.ts";
import {
    clampTop,
    drawScrollBar,
    type ScrollState,
    scrollBarAccess,
    scrollBarArrow,
    scrollBarIds,
    scrollBarPress,
} from "./scroll-bar.ts";
import type { Surface } from "./surface.ts";
import { type Point, type PointerGrab, View } from "./view.ts";

export interface ListBoxOptions {
    /** Where it goes, its scroll bar included (its last column) */
    bounds: Rect;
    items: readonly string[];
    /** The item selected at first (default: the first) */
    selected?: number;
    /** Its name, for assistive technology, if no Label names it */
    label?: string;
    /** Called when another item's selected */
    onChange?: (index: number, item: string) => void;
}

/**
 * A list to choose one item from, as Turbo Vision's TListBox: black on cyan, the selected item
 * picked out (and marked ► while the list has the focus), with a scroll bar. The arrow keys,
 * Home, End, Page Up and Page Down move the selection, and a letter goes to the next item that
 * starts with it. For assistive technology it's a listbox of options, the selected one with
 * the focus (WAI-ARIA's listbox pattern, single-select, the selection following the focus).
 */
export class ListBox extends View {
    private list: readonly string[];
    private index: number;
    private top = 0;
    private readonly label: string | undefined;
    private readonly onChange: ListBoxOptions["onChange"];

    constructor(options: ListBoxOptions) {
        super(options.bounds);
        this.focusable = true;
        this.list = options.items;
        this.index = Math.max(0, Math.min(options.items.length - 1, options.selected ?? 0));
        this.label = options.label;
        this.onChange = options.onChange;
        this.scrollToSelected();
    }

    get items(): readonly string[] {
        return this.list;
    }

    /** Puts other items in it, the first (or `selected`) selected. */
    setItems(items: readonly string[], selected = 0): void {
        this.list = items;
        this.index = Math.max(0, Math.min(items.length - 1, selected));
        this.top = 0;
        this.scrollToSelected();
        this.invalidate();
    }

    /** The selected item's index (-1 with no items). */
    get selected(): number {
        return this.list.length === 0 ? -1 : this.index;
    }

    /** Selects an item (and scrolls it into sight). */
    select(index: number): void {
        if (this.list.length === 0) return;
        const next = Math.max(0, Math.min(this.list.length - 1, index));
        if (next === this.index) return;
        this.index = next;
        this.scrollToSelected();
        this.invalidate();
        this.onChange?.(next, this.list[next] ?? "");
    }

    /** Scrolls it, its first line showing `top` (as far as it goes). */
    scrollTo(top: number): void {
        const next = clampTop(this.scrollState(), top);
        if (next === this.top) return;
        this.top = next;
        this.invalidate();
    }

    override draw(surface: Surface): void {
        const { width, height } = this.bounds;
        const normal = surface.style("list");
        const selected = surface.style("listSelected");
        surface.fill({ x: 0, y: 0, width: width - 1, height }, " ", normal);
        const room = width - 3;
        if (this.list.length === 0) surface.text(1, 0, "<empty>".slice(0, room), normal);
        for (let y = 0; y < height; y++) {
            const at = this.top + y;
            const item = this.list[at];
            if (item === undefined) break;
            const style = at === this.index ? selected : normal;
            surface.fill({ x: 0, y, width: width - 2, height: 1 }, " ", style);
            surface.text(1, y, Array.from(item).slice(0, room).join(""), style);
            if (at === this.index && this.hasFocus) surface.put(0, y, "►", style);
        }
        drawScrollBar(surface, width - 1, height, this.scrollState());
    }

    override handleKey(key: TuiKey): boolean {
        if (key.alt || key.ctrl || key.meta) return false;
        const page = Math.max(1, this.bounds.height - 1);
        switch (key.key) {
            case "ArrowUp":
                this.select(this.index - 1);
                return true;
            case "ArrowDown":
                this.select(this.index + 1);
                return true;
            case "Home":
                this.select(0);
                return true;
            case "End":
                this.select(this.list.length - 1);
                return true;
            case "PageUp":
                this.select(this.index - page);
                return true;
            case "PageDown":
                this.select(this.index + page);
                return true;
        }
        if (Array.from(key.key).length === 1 && key.key !== " ") {
            // (type-ahead: the next item that starts with it, round and round)
            const letter = key.key.toLowerCase();
            const count = this.list.length;
            for (let step = 1; step <= count; step++) {
                const at = (this.index + step) % count;
                if (this.list[at]?.toLowerCase().startsWith(letter)) {
                    this.select(at);
                    break;
                }
            }
            return true;
        }
        return false;
    }

    override activate(id: string): void {
        const option = this.optionIndex(id);
        if (option !== null) {
            this.select(option);
            return;
        }
        const top = scrollBarArrow(this.id, id, this.scrollState());
        if (top !== null) this.scrollTo(top);
    }

    override pointerDown(id: string, at: Point): PointerGrab | null {
        if (id !== scrollBarIds(this.id).bar) return null;
        return scrollBarPress(
            () => this.scrollState(),
            this.barRect(),
            at,
            (top) => this.scrollTo(top),
        );
    }

    override focusIn(id: string): void {
        const option = this.optionIndex(id);
        if (option !== null) this.select(option);
    }

    override wheel(lines: number): boolean {
        this.scrollTo(this.top + lines);
        return true;
    }

    override focusId(): string {
        return this.list.length === 0 ? this.listId : this.optionId(this.index);
    }

    override access(): AccessNode {
        const screen = this.screenBounds();
        const options: AccessNode[] = this.list.map((item, at) => {
            const shown = at >= this.top && at < this.top + screen.height;
            // (the selected one has the focus, so it has a place even scrolled out of sight)
            const placed = shown || at === this.index;
            return {
                id: this.optionId(at),
                role: "option",
                name: item,
                selected: at === this.index,
                rect: placed
                    ? {
                          x: screen.x,
                          y: screen.y + at - this.top,
                          width: screen.width - 2,
                          height: 1,
                      }
                    : undefined,
                focusable: at === this.index,
                focusDrawn: true,
                target: shown,
            };
        });
        return {
            id: `${this.id}-all`,
            role: "none",
            children: [
                {
                    id: this.listId,
                    role: "listbox",
                    name: this.labelledBy ? undefined : this.label,
                    labelledBy: this.labelledBy ?? undefined,
                    rect: { ...screen, width: screen.width - 2 },
                    // (with no options to take the focus, it does)
                    focusable: this.list.length === 0,
                    children: options,
                },
                ...scrollBarAccess(this.id, this.listId, this.barRect(), this.scrollState()),
            ],
        };
    }

    private get listId(): string {
        return `${this.id}-list`;
    }

    private optionId(index: number): string {
        return `${this.id}-option-${index}`;
    }

    private optionIndex(id: string): number | null {
        const prefix = `${this.id}-option-`;
        if (!id.startsWith(prefix)) return null;
        const index = Number(id.slice(prefix.length));
        return Number.isInteger(index) ? index : null;
    }

    /** The scroll bar's column, on the screen */
    private barRect(): Rect {
        const screen = this.screenBounds();
        return { x: screen.x + screen.width - 1, y: screen.y, width: 1, height: screen.height };
    }

    private scrollState(): ScrollState {
        return { top: this.top, total: this.list.length, visible: this.bounds.height };
    }

    private scrollToSelected(): void {
        const { height } = this.bounds;
        if (this.index < this.top) this.top = this.index;
        if (this.index >= this.top + height) this.top = this.index - height + 1;
        this.top = clampTop(this.scrollState(), this.top);
    }
}
