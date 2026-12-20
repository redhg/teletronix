import type { CellStyle } from "../cells/cells.ts";
import type { AccessNode } from "./access.ts";
import type { Rect } from "./geometry.ts";
import type { TuiKey } from "./keys.ts";
import type { Surface } from "./surface.ts";
import type { ThemeRole } from "./theme.ts";
import { Group, type Point, type PointerGrab, type View } from "./view.ts";

/** The theme roles a window draws with: a plain window's, or a dialog's. */
export interface WindowPalette {
    frame: ThemeRole;
    frameActive: ThemeRole;
    icon: ThemeRole;
    /** Inside, and text drawn there (a label's, a static text's) */
    interior: ThemeRole;
    /** A label's hotkey, inside */
    hotkey: ThemeRole;
}

export const WINDOW_PALETTE: WindowPalette = {
    frame: "windowFrame",
    frameActive: "windowFrameActive",
    icon: "windowIcon",
    interior: "windowInterior",
    hotkey: "windowInterior",
};

/** The palette of the window a view's in (a plain window's, if it's in none). */
export function paletteOf(view: View): WindowPalette {
    for (let at: View | null = view; at; at = at.owner) {
        if (at instanceof Window) return at.palette;
    }
    return WINDOW_PALETTE;
}

export interface WindowOptions {
    title: string;
    /** Where it goes on the desktop, frame and all */
    bounds: Rect;
    /** What's in it, placed inside its frame (0, 0 is the first cell inside it) */
    content?: View[];
    /** Called once it's closed */
    onClose?: () => void;
}

/** The frame's characters: an active window's double lines, and the others' single ones. */
const DOUBLE = { tl: "╔", tr: "╗", bl: "╚", br: "╝", h: "═", v: "║" };
const SINGLE = { tl: "┌", tr: "┐", bl: "└", br: "┘", h: "─", v: "│" };

/** The close box, near the top left of an active window's frame */
const CLOSE_AT = 2;
const CLOSE_BOX = "[■]";

/**
 * A window on the desktop: a frame with its title, a close box, a shadow, and views inside.
 * The active one (on top, with the focus) has a double frame; the others, single. Drag its
 * title bar to move it; click it to bring it to the front.
 *
 * For assistive technology it's a group named by its title, which takes the focus while it's
 * active, so its frame and the focus always agree.
 */
export class Window extends Group {
    readonly title: string;
    private readonly onClose: (() => void) | undefined;
    /** Holds what's inside the frame, in its coordinates */
    protected readonly interior: Group;

    /** The theme roles it draws with */
    get palette(): WindowPalette {
        return WINDOW_PALETTE;
    }

    constructor(options: WindowOptions) {
        super(options.bounds);
        this.title = options.title;
        this.onClose = options.onClose;
        this.focusable = true;
        this.shadow = true;
        this.interior = new Group(this.interiorBounds());
        super.insert(this.interior);
        super.focus(this.interior);
        for (const view of options.content ?? []) this.interior.insert(view);
        const first = this.interior.children.find((child) => child.focusable);
        if (first) this.interior.focus(first);
    }

    /** Whether it's the active window: on top, with the focus. */
    get active(): boolean {
        return this.hasFocus;
    }

    /** Closes it: off the desktop, and the next window's active. */
    close(): void {
        const desktop = this.owner;
        if (!desktop) return;
        desktop.remove(this);
        // the window under it is active now
        desktop.focus(desktop.children.findLast((child) => child.focusable) ?? null);
        this.onClose?.();
    }

    /** Brings it to the front, active. */
    select(): void {
        const desktop = this.owner;
        if (!desktop) return;
        desktop.bringToFront(this);
        desktop.focus(this);
    }

    override draw(surface: Surface): void {
        const { width, height } = this.bounds;
        const active = this.active;
        const palette = this.palette;
        const frame = surface.style(active ? palette.frameActive : palette.frame);
        const lines = active ? DOUBLE : SINGLE;
        surface.fill({ x: 0, y: 0, width, height }, " ", surface.style(palette.interior));
        surface.put(0, 0, lines.tl, frame);
        surface.put(width - 1, 0, lines.tr, frame);
        surface.put(0, height - 1, lines.bl, frame);
        surface.put(width - 1, height - 1, lines.br, frame);
        for (let x = 1; x < width - 1; x++) {
            surface.put(x, 0, lines.h, frame);
            surface.put(x, height - 1, lines.h, frame);
        }
        for (let y = 1; y < height - 1; y++) {
            surface.put(0, y, lines.v, frame);
            surface.put(width - 1, y, lines.v, frame);
        }
        this.drawTitle(surface, frame);
        if (active) {
            surface.text(CLOSE_AT, 0, "[", frame);
            surface.put(CLOSE_AT + 1, 0, "■", surface.style(palette.icon));
            surface.text(CLOSE_AT + 2, 0, "]", frame);
        }
        super.draw(surface);
    }

    /** " Title ", in the middle of the top of the frame, cut short to fit between its corners. */
    private drawTitle(surface: Surface, style: Readonly<CellStyle>): void {
        // (clear of the close box, and the corner)
        const room = this.bounds.width - 2 * (CLOSE_AT + CLOSE_BOX.length) - 2;
        if (room < 3) return;
        const chars = Array.from(this.title);
        const text = ` ${chars.length > room - 2 ? `${chars.slice(0, room - 3).join("")}…` : this.title} `;
        const x = Math.floor((this.bounds.width - Array.from(text).length) / 2);
        surface.text(x, 0, text, style);
    }

    override handleKey(key: TuiKey): boolean {
        if (super.handleKey(key)) return true;
        // Tab and Shift+Tab: from control to control, round and round
        if (key.key === "Tab" && !key.alt && !key.ctrl && !key.meta) {
            return this.interior.focusNext(key.shift);
        }
        return false;
    }

    override pointerDown(id: string, at: Point): PointerGrab | null {
        if (id !== this.id) return null;
        this.select();
        const screen = this.screenBounds();
        // the title bar: dragged, it moves the window
        if (at.y !== screen.y) return null;
        const offset = { x: at.x - screen.x, y: at.y - screen.y };
        const start = { x: this.bounds.x, y: this.bounds.y };
        const origin = { x: screen.x - start.x, y: screen.y - start.y };
        return {
            move: (to) => this.moveTo(to.x - offset.x - origin.x, to.y - offset.y - origin.y),
        };
    }

    /** Moves it, keeping its title bar on the desktop (so it can always be dragged back). */
    moveTo(x: number, y: number): void {
        const desktop = this.owner?.bounds;
        const { width } = this.bounds;
        const most = desktop ? { x: desktop.width - 2, y: desktop.height - 1 } : { x, y };
        const placed = {
            x: Math.max(-(width - 2), Math.min(most.x, x)),
            y: Math.max(0, Math.min(most.y, y)),
        };
        if (placed.x === this.bounds.x && placed.y === this.bounds.y) return;
        this.bounds = { ...this.bounds, ...placed };
        this.invalidate();
    }

    /**
     * Moves it into an area (the desktop, in its own cells) as far as it'll go, e.g. once the
     * screen's smaller: what sticks out to the right or below comes in, but never past the
     * top left.
     */
    fitIn(area: Rect): void {
        const { x, y, width, height } = this.bounds;
        // (along one way: in from the far side, if it sticks out there, as far as it goes;
        // partly off the near side, as it was dragged, it stays that way)
        const inside = (at: number, size: number, room: number) =>
            at + size <= room ? at : Math.max(Math.min(at, 0), room - size);
        const placed = { x: inside(x, width, area.width), y: inside(y, height, area.height) };
        if (placed.x === x && placed.y === y) return;
        this.bounds = { ...this.bounds, ...placed };
        this.invalidate();
    }

    override activate(id: string): void {
        if (id === this.closeId) this.close();
        else if (id === this.id) this.select();
    }

    override access(): AccessNode {
        const screen = this.screenBounds();
        const inside = this.interior.access();
        const close: AccessNode[] = this.active
            ? [
                  {
                      id: this.closeId,
                      role: "button",
                      name: "Close",
                      keyshortcuts: "Alt+F3",
                      rect: { x: screen.x + CLOSE_AT, y: screen.y, width: 3, height: 1 },
                      target: true,
                  },
              ]
            : [];
        return {
            id: this.id,
            role: "group",
            name: this.title,
            rect: screen,
            focusable: true,
            focusDrawn: true,
            children: [...close, ...(inside?.children ?? [])],
        };
    }

    override focusId(): string {
        // (the window itself, until something inside it takes the focus)
        const inner = this.interior.focused;
        return inner ? inner.focusId() : this.id;
    }

    /** Adds a view inside it. */
    add(view: View): void {
        this.interior.insert(view);
        if (!this.interior.focused && view.focusable) this.interior.focus(view);
    }

    protected get closeId(): string {
        return `${this.id}-close`;
    }

    private interiorBounds(): Rect {
        const { width, height } = this.bounds;
        return { x: 1, y: 1, width: Math.max(0, width - 2), height: Math.max(0, height - 2) };
    }
}
