import type { AccessNode } from "./access.ts";
import type { Rect } from "./geometry.ts";
import type { TuiKey } from "./keys.ts";
import {
    clampTop,
    drawScrollBar,
    lastTop,
    type ScrollState,
    scrollBarAccess,
    scrollBarArrow,
    scrollBarIds,
    scrollBarPress,
} from "./scroll-bar.ts";
import type { Surface } from "./surface.ts";
import { wrapText } from "./text.ts";
import { type Point, type PointerGrab, View } from "./view.ts";

export interface TextViewOptions {
    /** Where it goes, its scroll bar included (its last column) */
    bounds: Rect;
    text?: string;
    /** Its name, for assistive technology, if no Label names it */
    label?: string;
}

/**
 * Text to read, longer than shows: broken into lines to fit, with a scroll bar (as Turbo
 * Vision's TScroller, or a log). The arrow keys, Home, End, Page Up and Page Down scroll it.
 * For assistive technology it's a document, its whole text there to be read.
 */
export class TextView extends View {
    private value: string;
    private lines: string[] = [];
    private top = 0;
    private readonly label: string | undefined;

    constructor(options: TextViewOptions) {
        super(options.bounds);
        this.focusable = true;
        this.value = options.text ?? "";
        this.label = options.label;
        this.wrap();
    }

    get text(): string {
        return this.value;
    }

    /** Shows other text, from its top. */
    setText(text: string): void {
        this.value = text;
        this.top = 0;
        this.wrap();
        this.invalidate();
    }

    /**
     * Adds text to the end, on a line of its own (as a log does). If it was scrolled to the
     * bottom, it stays there, to show it.
     */
    append(text: string): void {
        const atEnd = this.top >= lastTop(this.scrollState());
        this.value = this.value === "" ? text : `${this.value}\n${text}`;
        this.wrap();
        if (atEnd) this.top = lastTop(this.scrollState());
        this.invalidate();
    }

    /** Scrolls it, its first line showing line `top` (as far as it goes). */
    scrollTo(top: number): void {
        const next = clampTop(this.scrollState(), top);
        if (next === this.top) return;
        this.top = next;
        this.invalidate();
    }

    /** The first line showing. */
    get scrollTop(): number {
        return this.top;
    }

    override draw(surface: Surface): void {
        const { width, height } = this.bounds;
        const style = surface.style("textView");
        surface.fill({ x: 0, y: 0, width: width - 1, height }, " ", style);
        for (let y = 0; y < height; y++) {
            const line = this.lines[this.top + y];
            if (line === undefined) break;
            surface.text(1, y, line, style);
        }
        drawScrollBar(surface, width - 1, height, this.scrollState());
    }

    override handleKey(key: TuiKey): boolean {
        if (key.alt || key.ctrl || key.meta) return false;
        const page = Math.max(1, this.bounds.height - 1);
        const to: Record<string, number> = {
            ArrowUp: this.top - 1,
            ArrowDown: this.top + 1,
            PageUp: this.top - page,
            PageDown: this.top + page,
            Home: 0,
            End: lastTop(this.scrollState()),
        };
        const top = to[key.key];
        if (top === undefined) return false;
        this.scrollTo(top);
        return true;
    }

    override activate(id: string): void {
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

    override wheel(lines: number): boolean {
        this.scrollTo(this.top + lines);
        return true;
    }

    override focusId(): string {
        return this.textId;
    }

    override access(): AccessNode {
        const screen = this.screenBounds();
        return {
            id: `${this.id}-all`,
            role: "none",
            children: [
                {
                    id: this.textId,
                    role: "document",
                    name: this.labelledBy ? undefined : this.label,
                    labelledBy: this.labelledBy ?? undefined,
                    text: this.value,
                    rect: { ...screen, width: screen.width - 2 },
                    focusable: true,
                },
                ...scrollBarAccess(this.id, this.textId, this.barRect(), this.scrollState()),
            ],
        };
    }

    private get textId(): string {
        return `${this.id}-text`;
    }

    /** The scroll bar's column, on the screen */
    private barRect(): Rect {
        const screen = this.screenBounds();
        return { x: screen.x + screen.width - 1, y: screen.y, width: 1, height: screen.height };
    }

    private scrollState(): ScrollState {
        return { top: this.top, total: this.lines.length, visible: this.bounds.height };
    }

    private wrap(): void {
        // (a column each side: a margin, and the gap before the scroll bar)
        this.lines = wrapText(this.value, this.bounds.width - 3);
        this.top = clampTop(this.scrollState(), this.top);
    }
}
