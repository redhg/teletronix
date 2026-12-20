import {
    type KeyboardEvent,
    type PointerEvent,
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    useSyncExternalStore,
    type WheelEvent,
} from "react";
import { createPortal } from "react-dom";
import type { KeyPlatform, TuiApp, TuiKey } from "../../engine/tui/index.ts";
import { loadFont } from "../appearance.ts";
import { CELL_FONT, CellPainter } from "../cells.ts";
import { Mirror } from "./Mirror.tsx";
import { TARGET_SIZE } from "./targets.ts";
import "../../styles/pc-colors.css";
import "./tui.css";

interface Props {
    app: TuiApp;
    /**
     * A multiple of the cells' size, e.g. the player's own text size (default 1). Cells are
     * never shorter than 24 CSS pixels, before it: a screen that's bigger than the window
     * scrolls, and whatever has the focus is scrolled into view. For an app that fills the
     * window (TuiAppOptions.fill), they're that size, and as many as fit.
     */
    textSize?: number;
}

const MODIFIERS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph"]);

/** Keys a text box takes for itself: typing, and moving along its line */
const EDITING = new Set(["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Home", "End"]);
const editsText = (event: KeyboardEvent) =>
    event.nativeEvent.isComposing ||
    event.key === "Process" ||
    // (the clipboard, undo, select all; Alt or Option, for hotkeys, is the app's)
    ((event.ctrlKey || event.metaKey) && !event.altKey) ||
    (!event.altKey && (EDITING.has(event.key) || Array.from(event.key).length === 1));

/** A key press, as the toolkit takes it. */
export const toTuiKey = (event: KeyboardEvent | globalThis.KeyboardEvent): TuiKey => ({
    key: event.key,
    code: event.code,
    alt: event.altKey,
    ctrl: event.ctrlKey,
    shift: event.shiftKey,
    meta: event.metaKey,
});

/** The player's keyboard: a Mac's (Option), or a PC's (Alt). */
export function detectPlatform(): KeyPlatform {
    const agent = navigator as Navigator & { userAgentData?: { platform?: string } };
    const name = agent.userAgentData?.platform || navigator.platform || "";
    return /mac|iphone|ipad|ipod/i.test(name) ? "mac" : "pc";
}

/**
 * Shows an app over the whole window: its cells, as big as fit, or as many (see textSize), and its
 * accessible elements over them (see Mirror). It passes the app keys and clicks.
 */
export function TuiScreen({ app, textSize = 1 }: Props) {
    const region = useRef<HTMLElement>(null);
    const box = useRef<HTMLDivElement>(null);
    const painter = useRef<CellPainter | null>(null);
    const [frame, setFrame] = useState<HTMLElement | null>(null);
    const [cell, setCell] = useState({ width: 0, height: 0 });
    const snapshot = useSyncExternalStore(app.subscribe, app.getSnapshot);

    useEffect(() => {
        void loadFont(CELL_FONT).catch(() => {});
    }, []);

    // shortcuts as the player's keyboard has them, unless the app was told
    useLayoutEffect(() => {
        if (!app.platformChosen) app.setPlatform(detectPlatform());
    }, [app]);

    // the cells: drawn once now, then again (only the rows that changed) once a frame
    // whenever the app changes
    useLayoutEffect(() => {
        const target = box.current;
        if (!target) return;
        const cells = new CellPainter(target, app.grid, {
            fit: app.fill ? "fill" : "box",
            smallestRow: TARGET_SIZE,
            onResize: setCell,
            onFill: (columns, rows) => app.resize(columns, rows),
        });
        painter.current = cells;
        // (all of it, the first time and at another size)
        let drawn = "";
        const draw = () => {
            const changed = app.paint();
            const size = `${app.columns}×${app.rows}`;
            cells.draw(size === drawn ? changed : Array.from({ length: app.rows }, (_, r) => r));
            drawn = size;
        };
        draw();
        setFrame(cells.frame);
        let frameRequest = 0;
        const stop = app.subscribe(() => {
            if (frameRequest) return;
            frameRequest = requestAnimationFrame(() => {
                frameRequest = 0;
                draw();
            });
        });
        return () => {
            stop();
            cancelAnimationFrame(frameRequest);
            cells.destroy();
            painter.current = null;
            setFrame(null);
        };
    }, [app]);

    useEffect(() => painter.current?.setScale(textSize), [textSize]);

    // the keyboard starts here, and the page's focus follows the app's (scrolled into view, if
    // the screen's bigger than the window): after every change, since an element can lose it
    // as the app's elements are put in another order
    useEffect(() => {
        const id = snapshot.focus;
        const element =
            (id && frame?.querySelector<HTMLElement>(`[data-tui-id="${CSS.escape(id)}"]`)) ||
            region.current;
        if (!element || document.activeElement === element) return;
        // (scrolled in alike in every browser: Firefox shows only a corner of one that's big)
        element.focus({ preventScroll: true });
        element.scrollIntoView({ block: "nearest", inline: "nearest" });
    }, [snapshot, frame]);

    // The mouse: a press on an accessible element goes to its view, with the cell it's on (a
    // window's title bar, to drag); one between them, to the app (e.g. to shut a menu). Clicks
    // on elements are their own (see Mirror).
    const elementId = (target: EventTarget | null) =>
        target instanceof Element
            ? (target.closest<HTMLElement>("[data-tui-id]")?.dataset.tuiId ?? null)
            : null;
    const handlePointerDown = (event: PointerEvent<HTMLElement>) => {
        if (event.button !== 0) return;
        const at = painter.current?.cellAt(event.clientX, event.clientY);
        if (!at) return;
        // (only for a drag: a captured press's click would go to the capturing element, not
        // to the button under it)
        if (app.pointerDown(elementId(event.target), { x: at.column, y: at.row })) {
            event.currentTarget.setPointerCapture(event.pointerId);
        }
    };
    const handlePointerMove = (event: PointerEvent<HTMLElement>) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const at = painter.current?.cellAt(event.clientX, event.clientY);
        if (at) app.pointerMove({ x: at.column, y: at.row });
    };
    const handlePointerUp = (event: PointerEvent<HTMLElement>) => {
        const at = painter.current?.cellAt(event.clientX, event.clientY);
        app.pointerUp(at ? { x: at.column, y: at.row } : null);
    };

    // The wheel: a line at a time, for a mouse's or a trackpad's (in pixels, so added up)
    const wheelPixels = useRef(0);
    const handleWheel = (event: WheelEvent<HTMLElement>) => {
        const line = cell.height || 24;
        wheelPixels.current += event.deltaMode === 1 ? event.deltaY * line : event.deltaY;
        const lines = Math.trunc(wheelPixels.current / line);
        if (lines === 0) return;
        wheelPixels.current -= lines * line;
        app.wheel(elementId(event.target), lines);
    };

    const handleKeyDown = useCallback(
        (event: KeyboardEvent) => {
            if (MODIFIERS.has(event.key)) return;
            // (in a text box, typing and moving about in it are the page's: see Mirror)
            if (event.target instanceof HTMLInputElement && editsText(event)) return;
            const handled = app.key(toTuiKey(event));
            // (Esc is never the browser's: in a modal dialog, it would close it)
            if (handled || event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
            }
        },
        [app],
    );

    return (
        // (a region, named: the keys go to the app's views, whose accessible elements are in it)
        <section
            ref={region}
            className="tui-screen"
            aria-label={app.label}
            tabIndex={-1}
            onKeyDown={handleKeyDown}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => app.pointerUp(null)}
            // (the app says where focus goes, on the press: a raised window's element is moved,
            // and the browser would then focus the screen instead)
            onMouseDown={(event) => event.preventDefault()}
            onWheel={handleWheel}
            onFocus={(event) => {
                const id = elementId(event.target);
                if (id) app.focusIn(id);
            }}
        >
            <div ref={box} className="tui-box" />
            {frame &&
                cell.width > 0 &&
                createPortal(
                    <Mirror
                        tree={snapshot.tree}
                        cell={cell}
                        columns={app.columns}
                        rows={app.rows}
                        focus={snapshot.focus}
                        onActivate={(id) => app.activate(id)}
                        onEdit={(id, value, start, end) => app.edit(id, value, start, end)}
                    />,
                    frame,
                )}
        </section>
    );
}
