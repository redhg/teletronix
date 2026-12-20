import type { AccessNode } from "./access.ts";
import type { TuiKey } from "./keys.ts";
import type { Surface } from "./surface.ts";
import { type Point, type PointerGrab, View } from "./view.ts";

export interface InputLineOptions {
    x: number;
    y: number;
    /** Its width, its arrows' columns included */
    width: number;
    value?: string;
    /** The most characters it takes */
    maxLength?: number;
    /** Its name, for assistive technology, if no Label names it */
    label?: string;
    /** Called when its text changes */
    onChange?: (value: string) => void;
}

/**
 * A line of text to type in, as Turbo Vision's TInputLine: white on blue, with a cursor, and
 * arrows (◄ ►) when there's more than shows. In the page it's a real text box, which does the
 * typing (pasting, a phone's keyboard, a screen reader's echo) and tells the app (see edit);
 * handleKey does the same for an app with no page.
 */
export class InputLine extends View {
    private text: string;
    /** What's selected, from `anchor` (where it started) to `caret`; the cursor, if they're one */
    private anchor: number;
    private caret: number;
    /** The first character showing */
    private first = 0;
    private readonly maxLength: number | undefined;
    private readonly label: string | undefined;
    private readonly onChange: ((value: string) => void) | undefined;

    constructor(options: InputLineOptions) {
        super({ x: options.x, y: options.y, width: options.width, height: 1 });
        this.focusable = true;
        this.maxLength = options.maxLength;
        this.text = this.cut(options.value ?? "");
        this.label = options.label;
        this.onChange = options.onChange;
        this.anchor = this.caret = this.length;
        this.scrollToCaret();
    }

    get value(): string {
        return this.text;
    }

    set value(value: string) {
        this.setText(value, this.length, this.length);
    }

    /** What's selected: from start to end, in characters (the cursor's at end, if they're one). */
    get selection(): { start: number; end: number } {
        return { start: Math.min(this.anchor, this.caret), end: Math.max(this.anchor, this.caret) };
    }

    /** Selects from one character to another (or puts the cursor at `start`). */
    select(start: number, end = start): void {
        const place = (at: number) => Math.max(0, Math.min(this.length, at));
        this.anchor = place(start);
        this.caret = place(end);
        this.scrollToCaret();
        this.invalidate();
    }

    override edit(value: string, start: number, end: number): void {
        this.setText(value, start, end);
    }

    override draw(surface: Surface): void {
        const { width } = this.bounds;
        const room = width - 2;
        const normal = surface.style("input");
        const selected = surface.style("inputSelected");
        surface.fill({ x: 0, y: 0, width, height: 1 }, " ", normal);
        const chars = Array.from(this.text);
        const { start, end } = this.selection;
        const focused = this.hasFocus;
        for (let i = 0; i < room; i++) {
            const at = this.first + i;
            const char = chars[at] ?? " ";
            const style =
                focused && at === this.caret
                    ? surface.style("inputCaret")
                    : at >= start && at < end && focused
                      ? selected
                      : normal;
            surface.put(1 + i, 0, char, style);
        }
        const arrow = surface.style("inputArrow");
        if (this.first > 0) surface.put(0, 0, "◄", arrow);
        if (chars.length > this.first + room) surface.put(width - 1, 0, "►", arrow);
    }

    override handleKey(key: TuiKey): boolean {
        if (key.alt || key.ctrl || key.meta) return false;
        const { start, end } = this.selection;
        const chars = Array.from(this.text);
        const replace = (from: number, to: number, text: string) => {
            const next = [...chars.slice(0, from), ...Array.from(text), ...chars.slice(to)];
            const at = from + Array.from(text).length;
            this.setText(next.join(""), at, at);
        };
        const move = (to: number) => {
            if (key.shift) this.select(this.anchor, to);
            else this.select(to);
        };
        switch (key.key) {
            case "ArrowLeft":
                move(!key.shift && start !== end ? start : this.caret - 1);
                return true;
            case "ArrowRight":
                move(!key.shift && start !== end ? end : this.caret + 1);
                return true;
            case "Home":
                move(0);
                return true;
            case "End":
                move(this.length);
                return true;
            case "Backspace":
                if (start !== end) replace(start, end, "");
                else if (start > 0) replace(start - 1, start, "");
                return true;
            case "Delete":
                if (start !== end) replace(start, end, "");
                else replace(start, start + 1, "");
                return true;
        }
        if (Array.from(key.key).length === 1) {
            replace(start, end, key.key);
            return true;
        }
        return false;
    }

    override pointerDown(id: string, at: Point): PointerGrab | null {
        if (id !== this.id) return null;
        const place = (point: Point) => this.first + point.x - this.screenBounds().x - 1;
        this.select(place(at));
        return { move: (to) => this.select(this.anchor, place(to)) };
    }

    override access(): AccessNode {
        const { start, end } = this.selection;
        return {
            id: this.id,
            role: "textbox",
            name: this.labelledBy ? undefined : this.label,
            labelledBy: this.labelledBy ?? undefined,
            value: this.text,
            selectionStart: start,
            selectionEnd: end,
            maxLength: this.maxLength,
            rect: this.screenBounds(),
            focusable: true,
            // (its cursor, and what's selected)
            focusDrawn: true,
        };
    }

    private get length(): number {
        return Array.from(this.text).length;
    }

    /** Its text, no longer than it takes. */
    private cut(text: string): string {
        const chars = Array.from(text);
        return this.maxLength === undefined ? text : chars.slice(0, this.maxLength).join("");
    }

    private setText(value: string, start: number, end: number): void {
        const text = this.cut(value);
        const changed = text !== this.text;
        this.text = text;
        this.select(start, end);
        if (changed) this.onChange?.(text);
    }

    /** Scrolls the text along, if it has to, for the cursor to show. */
    private scrollToCaret(): void {
        const room = Math.max(1, this.bounds.width - 2);
        if (this.caret < this.first) this.first = this.caret;
        if (this.caret > this.first + room - 1) this.first = this.caret - room + 1;
        this.first = Math.max(0, Math.min(this.first, Math.max(0, this.length - room + 1)));
    }
}
