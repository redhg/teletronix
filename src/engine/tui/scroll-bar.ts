// A vertical scroll bar, as Turbo Vision drew them: ▲, a track with a ■ thumb, ▼. The list box
// and the text view have one along their right edge, and a column between it and what they
// show, so its arrows' hit areas can grow to 24 pixels across (WCAG 2.5.8).

import type { AccessNode } from "./access.ts";
import type { Rect } from "./geometry.ts";
import type { Surface } from "./surface.ts";
import type { Point, PointerGrab } from "./view.ts";

/** How far something's scrolled: its first line showing, how many it has, and how many show. */
export interface ScrollState {
    top: number;
    total: number;
    visible: number;
}

/** The furthest down it can be scrolled: its last line at the bottom. */
export const lastTop = ({ total, visible }: ScrollState): number => Math.max(0, total - visible);

/** A scroll bar's parts, by their ids (see scrollBarAccess). */
export const scrollBarIds = (owner: string) => ({
    up: `${owner}-up`,
    bar: `${owner}-bar`,
    down: `${owner}-down`,
});

/** Where the thumb is on the track (0 at its top), which is `length` long. */
function thumbAt(state: ScrollState, length: number): number {
    const most = lastTop(state);
    if (most === 0 || length <= 1) return 0;
    return Math.round((state.top / most) * (length - 1));
}

/** Draws one, `height` high, down column `x`. */
export function drawScrollBar(
    surface: Surface,
    x: number,
    height: number,
    state: ScrollState,
): void {
    const style = surface.style("scrollBar");
    if (height < 3) return;
    surface.put(x, 0, "▲", style);
    surface.put(x, height - 1, "▼", style);
    const length = height - 2;
    const thumb = thumbAt(state, length);
    for (let y = 0; y < length; y++) surface.put(x, 1 + y, y === thumb ? "■" : "▒", style);
}

/**
 * Its parts, for assistive technology and the mouse: the arrows are buttons, and the track a
 * scroll bar (with how far along it is), next to what it scrolls (`controls`), not in it: a
 * list box can only hold its options. `rect` is its column, on the screen.
 */
export function scrollBarAccess(
    owner: string,
    controls: string,
    rect: Rect,
    state: ScrollState,
): AccessNode[] {
    if (rect.height < 3) return [];
    const ids = scrollBarIds(owner);
    const most = lastTop(state);
    return [
        {
            id: ids.up,
            role: "button",
            name: "Scroll up",
            rect: { ...rect, height: 1 },
            target: true,
        },
        {
            id: ids.bar,
            role: "scrollbar",
            controls,
            orientation: "vertical",
            valueNow: most === 0 ? 0 : Math.round((state.top / most) * 100),
            valueMin: 0,
            valueMax: 100,
            rect: { ...rect, y: rect.y + 1, height: rect.height - 2 },
            target: true,
        },
        {
            id: ids.down,
            role: "button",
            name: "Scroll down",
            rect: { ...rect, y: rect.y + rect.height - 1, height: 1 },
            target: true,
        },
    ];
}

/** Where a scroll keeps it: from the top down to its last line at the bottom. */
export const clampTop = (state: ScrollState, top: number): number =>
    Math.max(0, Math.min(lastTop(state), top));

/**
 * A click (or a screen reader's press) on an arrow, by its id: where it scrolls to, a line up
 * or down; or null if the id isn't an arrow's. (The track works by the press: see
 * scrollBarPress.)
 */
export function scrollBarArrow(owner: string, id: string, state: ScrollState): number | null {
    const ids = scrollBarIds(owner);
    if (id === ids.up) return clampTop(state, state.top - 1);
    if (id === ids.down) return clampTop(state, state.top + 1);
    return null;
}

/**
 * A mouse press on the track: on the thumb, it's dragged, and what it scrolls with it; above
 * or below it, a page that way. `bar` is the whole bar's column, on the screen.
 */
export function scrollBarPress(
    state: () => ScrollState,
    bar: Rect,
    at: Point,
    scrollTo: (top: number) => void,
): PointerGrab | null {
    const length = bar.height - 2;
    const track = bar.y + 1;
    const now = state();
    const thumb = thumbAt(now, length);
    const on = at.y - track;
    const page = Math.max(1, now.visible - 1);
    if (on < thumb) scrollTo(clampTop(now, now.top - page));
    else if (on > thumb) scrollTo(clampTop(now, now.top + page));
    if (on !== thumb) return null;
    return {
        move: (to) => {
            const most = lastTop(state());
            const along = Math.max(0, Math.min(length - 1, to.y - track));
            scrollTo(length <= 1 ? 0 : Math.round((along / (length - 1)) * most));
        },
    };
}
