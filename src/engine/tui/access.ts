// What a view is, for assistive technology: each view describes itself, and the host builds
// the page's accessible elements from that (see src/ui/tui/Mirror.tsx), placed over the view's
// cells. The cells and those elements come from the same views, so they can't disagree.

import type { Rect } from "./geometry.ts";

export interface AccessNode {
    /** The view's id, which the host's element carries */
    id: string;
    /**
     * An ARIA role (WAI-ARIA Authoring Practices' pattern for the kind of view); "none" for
     * no element at all (its children are its owner's), "generic" for one with no role (e.g. a
     * label's text)
     */
    role: string;
    /** Its accessible name */
    name?: string;
    /** Text it shows that isn't its name, e.g. a text view's lines */
    text?: string;
    /** Its cells on the screen, where its element goes: and a click there is a click on it */
    rect?: Rect;
    /** Whether it takes the keyboard's focus (as a real element does) */
    focusable?: boolean;
    /**
     * Whether it shows its own focus in its cells (a window's double frame, a menu item picked
     * out), so the host draws no ring of its own around it
     */
    focusDrawn?: boolean;
    /** Whether a click or tap on it does something (see TuiApp.activate) */
    target?: boolean;
    /** The keys that work it, as aria-keyshortcuts has them: "Alt+X F3" */
    keyshortcuts?: string;
    disabled?: boolean;
    expanded?: boolean;
    selected?: boolean;
    pressed?: boolean;
    /** For a radio or checkbox menu item: whether it's chosen */
    checked?: boolean;
    /** What kind of thing it opens (aria-haspopup), e.g. "menu" */
    hasPopup?: string;
    /** The id of the element it opens or controls (aria-controls) */
    controls?: string;
    /** The id of the element that names it (aria-labelledby), in place of `name` */
    labelledBy?: string;
    /** For a menu bar, a list, a scroll bar: which way its items run */
    orientation?: "horizontal" | "vertical";
    /** For a text box: its text, and what's selected in it (the cursor, if they're the same) */
    value?: string;
    selectionStart?: number;
    selectionEnd?: number;
    /** For a text box: the most characters it takes */
    maxLength?: number;
    /** For a scroll bar: how far along it is, from valueMin to valueMax */
    valueNow?: number;
    valueMin?: number;
    valueMax?: number;
    /** Whether it can't be reached for now (it's behind a modal dialog): HTML's inert */
    inert?: boolean;
    children?: AccessNode[];
}

/** Every node in a tree, depth first. */
export function* accessNodes(node: AccessNode): Generator<AccessNode> {
    yield node;
    for (const child of node.children ?? []) yield* accessNodes(child);
}
