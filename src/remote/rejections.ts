import type { ActionRejected } from "./protocol.ts";

// Actions of the panel's that a player's window wouldn't carry out (see "action-rejected"),
// each kept by the control that sent it, so the panel can say so there.

/** The control an action came from: what kind, and the name of what it changes. */
export interface Place {
    kind: "variable" | "timer" | "dialog" | "screen" | "view";
    name: string;
}

export interface Rejection {
    /** The rejection's message's id */
    id: string;
    place: Place;
    player: string;
    reasons: string[];
}

/** The tab each kind of control is in. */
export const TAB_OF = {
    variable: "variables",
    timer: "variables",
    dialog: "messages",
    screen: "screens",
    view: "media",
} as const satisfies Record<Place["kind"], string>;

/** Where the panel's action came from, by what's in it (null for one that can't be refused). */
export function placeOf(action: object): Place | null {
    const { set, startTimer, stopTimer, resetTimer, dialog, screen, view } = action as Record<
        string,
        unknown
    >;
    const timer = startTimer ?? stopTimer ?? resetTimer;
    if (set && typeof set === "object") {
        return { kind: "variable", name: Object.keys(set)[0] ?? "" };
    }
    if (timer !== undefined) return { kind: "timer", name: String(timer) };
    if (dialog !== undefined) return { kind: "dialog", name: String(dialog) };
    if (screen !== undefined) return { kind: "screen", name: String(screen) };
    if (view !== undefined) return { kind: "view", name: "" };
    return null;
}

const samePlace = (a: Place, b: Place) => a.kind === b.kind && a.name === b.name;

/** The rejections, with one more: once, however often it comes. */
export function addRejection(
    rejections: readonly Rejection[],
    { id, player, rejected }: ActionRejected,
    place: Place,
): readonly Rejection[] {
    if (rejections.some((rejection) => rejection.id === id)) return rejections;
    const reasons = rejected.flatMap((action) => action.reasons);
    return [...rejections, { id, place, player, reasons }];
}

/** The rejections, without a control's (it's been used again). */
export const clearPlace = (rejections: readonly Rejection[], place: Place): readonly Rejection[] =>
    rejections.some((rejection) => samePlace(rejection.place, place))
        ? rejections.filter((rejection) => !samePlace(rejection.place, place))
        : rejections;
