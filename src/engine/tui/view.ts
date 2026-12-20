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

/**
 * Something on the screen: it draws itself in its bounds (in its owner's coordinates), can take
 * keys, and describes itself for assistive technology.
 */
export abstract class View {
    /** Unique on the page: the id of its accessible element */
    readonly id = `tui-${nextId++}`;
    bounds: Rect;
    owner: Group | null = null;
    /** Whether it can take the focus (and keys) */
    focusable = false;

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

    /** What it is, for assistive technology (see AccessNode). */
    access(): AccessNode | null {
        return null;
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

    /** Says it looks different now, so the screen is drawn again. */
    invalidate(): void {
        this.host?.invalidate();
    }
}

/** Views in a stack: later ones are drawn over earlier ones. One of them has the focus. */
export class Group extends View {
    readonly children: View[] = [];
    focused: View | null = null;
    /** For the root of an app: the app */
    viewHost: ViewHost | null = null;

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

    override draw(surface: Surface): void {
        for (const child of this.children) child.draw(surface.within(child.bounds));
    }

    override handleKey(key: TuiKey): boolean {
        return this.focused?.handleKey(key) ?? false;
    }

    override access(): AccessNode | null {
        const children = this.children
            .map((child) => child.access())
            .filter((node): node is AccessNode => node !== null);
        return { id: this.id, role: "group", children };
    }
}

/** Every view under a view (and it), depth first. */
export function* viewsUnder(view: View): Generator<View> {
    yield view;
    if (view instanceof Group) for (const child of view.children) yield* viewsUnder(child);
}
