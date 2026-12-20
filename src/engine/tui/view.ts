import type { AccessNode } from "./access.ts";
import type { Rect } from "./geometry.ts";
import type { KeyPlatform, TuiKey } from "./keys.ts";
import type { Surface } from "./surface.ts";

let nextId = 1;

/** Whatever a view's root has, so a view can reach its app (see TuiApp). */
export interface ViewHost {
    invalidate(): void;
    command(command: string): void;
    /** Which keyboard shortcuts are shown for */
    readonly platform: KeyPlatform;
}

/** A cell on the screen, for the mouse: x across, y down. */
export interface Point {
    x: number;
    y: number;
}

/** What a view does with the mouse while a button's held after pressing on it (e.g. dragging). */
export interface PointerGrab {
    move(at: Point): void;
    up?(at: Point): void;
}

/**
 * Something on the screen: it draws itself in its bounds (in its owner's coordinates), can take
 * keys, and describes itself for assistive technology.
 */
export abstract class View {
    /** Unique on the page: the id of its accessible element. Its parts' ids are it, "-", more. */
    readonly id = `tui-${nextId++}`;
    bounds: Rect;
    owner: Group | null = null;
    /** Whether it can take the focus (and keys) */
    focusable = false;
    /** Whether it casts a shadow (to the right, and below), as windows and menus do */
    shadow = false;
    /** The id of the accessible element that names it (a Label's), if one does */
    labelledBy: string | null = null;

    constructor(bounds: Rect) {
        this.bounds = bounds;
    }

    /** Draws it, on a surface the size of its bounds. */
    abstract draw(surface: Surface): void;

    /** Takes a key, if it has a use for it. Returns whether it did. */
    handleKey(_key: TuiKey): boolean {
        return false;
    }

    /**
     * Does what a click, a tap, or a screen reader's "press" does on its accessible element
     * (and so on its cells): `id` is the element's, its own or a part's (see access).
     */
    activate(_id: string): void {}

    /**
     * A mouse button pressed on its accessible element (`id`, its own or a part's), at a cell
     * on the screen. Returns what to do as the mouse moves until it's let go, if anything.
     */
    pointerDown(_id: string, _at: Point): PointerGrab | null {
        return null;
    }

    /**
     * Its hotkey letter, lower case, for a dialog (Alt and it, or it alone on a button): a
     * button's, a label's.
     */
    hotkey(): string | undefined {
        return undefined;
    }

    /** Does what its hotkey does: a button's is pressed, a label's control takes the focus. */
    pressHotkey(): void {}

    /** The mouse's wheel turned over it: lines to scroll, down (or up, below zero). */
    wheel(_lines: number): boolean {
        return false;
    }

    /**
     * Its accessible element (`id`, its own or a part's) took the page's focus, e.g. from a
     * screen reader: an item of a list is selected.
     */
    focusIn(_id: string): void {}

    /**
     * A text box's real element was edited in the page (typed in, pasted in, its cursor
     * moved): its text now, and what's selected.
     */
    edit(_value: string, _start: number, _end: number): void {}

    /** What it is, for assistive technology (see AccessNode). */
    access(): AccessNode | null {
        return null;
    }

    /** The id of the accessible element that has the focus when it does: its own, or a part's. */
    focusId(): string {
        return this.id;
    }

    /** Where it is on the screen. */
    screenBounds(): Rect {
        let { x, y } = this.bounds;
        for (let owner = this.owner; owner; owner = owner.owner) {
            x += owner.bounds.x;
            y += owner.bounds.y;
        }
        return { x, y, width: this.bounds.width, height: this.bounds.height };
    }

    /** The app it's in (its root's host), if it's in one. */
    protected get host(): ViewHost | null {
        let view: View = this;
        while (view.owner) view = view.owner;
        return view instanceof Group ? view.viewHost : null;
    }

    /** Gives a command: to the groups it's in, inside out, then to the app. */
    giveCommand(command: string): void {
        for (let owner = this.owner; owner; owner = owner.owner) {
            if (owner.takeCommand(command)) return;
        }
        this.host?.command(command);
    }

    /** Says it looks different now, so the screen is drawn again. */
    invalidate(): void {
        this.host?.invalidate();
    }

    /** Whether it has the focus: its owner's focused view, all the way up to an app. */
    get hasFocus(): boolean {
        let view: View = this;
        for (let owner = this.owner; owner; owner = owner.owner) {
            if (owner.focused !== view) return false;
            view = owner;
        }
        return view instanceof Group && view.viewHost !== null;
    }
}

/**
 * Views in a stack: later ones are drawn over earlier ones (their z-order). One of them has the
 * focus, and keys go to it first.
 */
export class Group extends View {
    readonly children: View[] = [];
    focused: View | null = null;
    /** Whether a view that takes the focus comes to the front too (the desktop's windows) */
    raisesFocused = false;
    /** For the root of an app: the app */
    viewHost: ViewHost | null = null;

    /**
     * Takes a command given in it (a button's), before the app does: a dialog's buttons end it.
     * Returns whether it did.
     */
    takeCommand(_command: string): boolean {
        return false;
    }

    /** Adds a view, on top of the others. */
    insert(view: View): void {
        view.owner = this;
        this.children.push(view);
        this.invalidate();
    }

    remove(view: View): void {
        const at = this.children.indexOf(view);
        if (at === -1) return;
        this.children.splice(at, 1);
        view.owner = null;
        if (this.focused === view) this.focused = null;
        this.invalidate();
    }

    /** Puts a view on top of the others. */
    bringToFront(view: View): void {
        const at = this.children.indexOf(view);
        if (at === -1 || at === this.children.length - 1) return;
        this.children.splice(at, 1);
        this.children.push(view);
        this.invalidate();
    }

    /** Puts a view under the others. */
    sendToBack(view: View): void {
        const at = this.children.indexOf(view);
        if (at <= 0) return;
        this.children.splice(at, 1);
        this.children.unshift(view);
        this.invalidate();
    }

    /** Gives a view the focus (among this group's). */
    focus(view: View | null): void {
        if (this.focused === view) return;
        this.focused = view;
        this.invalidate();
    }

    /**
     * Moves the focus to the next view that takes it (or the one before, `back`), round and
     * round, in the order they were added. Returns whether there was one to move to.
     */
    focusNext(back = false): boolean {
        const candidates = this.children.filter((child) => child.focusable);
        if (candidates.length === 0) return false;
        const at = this.focused ? candidates.indexOf(this.focused) : -1;
        const step = back ? -1 : 1;
        const next = candidates[(at + step + candidates.length * 2) % candidates.length] ?? null;
        this.focus(at === -1 && back ? (candidates.at(-1) ?? null) : next);
        return true;
    }

    override draw(surface: Surface): void {
        for (const child of this.children) {
            child.draw(surface.within(child.bounds));
            if (child.shadow) castShadow(surface, child.bounds);
        }
    }

    override handleKey(key: TuiKey): boolean {
        return this.focused?.handleKey(key) ?? false;
    }

    override focusId(): string {
        return this.focused ? this.focused.focusId() : this.id;
    }

    override access(): AccessNode | null {
        const children = this.children
            .map((child) => child.access())
            .filter((node): node is AccessNode => node !== null);
        return { id: this.id, role: "group", children };
    }
}

/** A shadow, as Turbo Vision cast them: two cells to the right of a box, and one below it. */
export function castShadow(surface: Surface, box: Rect): void {
    surface.shadow({ x: box.x + box.width, y: box.y + 1, width: 2, height: box.height });
    surface.shadow({ x: box.x + 2, y: box.y + box.height, width: box.width, height: 1 });
}

/**
 * Gives a view the focus, all the way up: each group it's in focuses it, or what it's in (and
 * brings it to the front, on the desktop).
 */
export function focusView(view: View): void {
    for (let child = view, owner = view.owner; owner; child = owner, owner = owner.owner) {
        if (owner.raisesFocused) owner.bringToFront(child);
        owner.focus(child);
    }
}

/** Whether a view is inside another (or is it). */
export function isInside(view: View, outer: View): boolean {
    for (let at: View | null = view; at; at = at.owner) if (at === outer) return true;
    return false;
}

/** Every view under a view (and it), depth first. */
export function* viewsUnder(view: View): Generator<View> {
    yield view;
    if (view instanceof Group) for (const child of view.children) yield* viewsUnder(child);
}
