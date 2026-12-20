import {
    type KeyboardEvent,
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    useSyncExternalStore,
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
     * scrolls, and whatever has the focus is scrolled into view.
     */
    textSize?: number;
}

const MODIFIERS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph"]);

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
 * Shows an app over the whole window: its cells, as big as fit (see textSize), and its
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
            fit: "box",
            smallestRow: TARGET_SIZE,
            onResize: setCell,
        });
        painter.current = cells;
        app.paint();
        cells.draw(Array.from({ length: app.rows }, (_, row) => row));
        setFrame(cells.frame);
        let frameRequest = 0;
        const stop = app.subscribe(() => {
            if (frameRequest) return;
            frameRequest = requestAnimationFrame(() => {
                frameRequest = 0;
                cells.draw(app.paint());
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

    // the keyboard starts here, and the focus follows the app's (scrolled into view, if the
    // screen's bigger than the window)
    useEffect(() => {
        const id = snapshot.focus;
        const element = id
            ? frame?.querySelector<HTMLElement>(`[data-tui-id="${CSS.escape(id)}"]`)
            : null;
        (element ?? region.current)?.focus();
    }, [snapshot.focus, frame]);

    const handleKeyDown = useCallback(
        (event: KeyboardEvent) => {
            if (MODIFIERS.has(event.key)) return;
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
                        onActivate={(id) => app.activate(id)}
                    />,
                    frame,
                )}
        </section>
    );
}
