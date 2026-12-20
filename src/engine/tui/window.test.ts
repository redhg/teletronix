import { describe, expect, it, vi } from "vitest";
import { accessNodes } from "./access.ts";
import { TuiApp } from "./app.ts";
import { press } from "./keys.ts";
import { Window } from "./window.ts";

const screen = (app: TuiApp) => {
    app.paint();
    return app.grid.toString().split("\n");
};

/** An app with two windows, the second over the first. */
function twoWindows() {
    const app = new TuiApp({ label: "Test" });
    const notes = app.open(
        new Window({ title: "Notes", bounds: { x: 2, y: 1, width: 20, height: 6 } }),
    );
    const log = app.open(
        new Window({ title: "Log", bounds: { x: 10, y: 4, width: 20, height: 6 } }),
    );
    return { app, notes, log };
}

describe("windows", () => {
    it("are framed, the active one double with a close box, the others single", () => {
        const { app } = twoWindows();
        const rows = screen(app);
        expect(rows[1]?.slice(2, 22)).toBe("┌───── Notes ──────┐");
        expect(rows[4]?.slice(10, 30)).toBe("╔═[■]══ Log ═══════╗");
        expect(rows[9]?.slice(10, 30)).toBe("╚══════════════════╝");
        // the one in front covers the one behind
        expect(rows[5]?.slice(2, 12)).toBe("│       ║ ");
    });

    it("cast a shadow over what's under them", () => {
        const { app } = twoWindows();
        app.paint();
        // to the right, from the second row, and along the bottom
        expect(app.grid.get(5, 30)?.style).toMatchObject(app.theme.styles.shadow);
        expect(app.grid.get(10, 12)?.style).toMatchObject(app.theme.styles.shadow);
        expect(app.grid.get(10, 11)?.style).not.toMatchObject(app.theme.styles.shadow);
    });

    it("take turns in front with F6 and Shift+F6", () => {
        const { app, notes, log } = twoWindows();
        expect(app.activeWindow).toBe(log);
        app.key(press("F6"));
        expect(app.activeWindow).toBe(notes);
        expect(notes.active).toBe(true);
        expect(log.active).toBe(false);
        app.key(press("F6", { shift: true }));
        expect(app.activeWindow).toBe(log);
    });

    it("close with Alt+F3 or the close box, and the next one's active", () => {
        const onClose = vi.fn();
        const app = new TuiApp({ label: "Test" });
        const notes = app.open(
            new Window({ title: "Notes", bounds: { x: 2, y: 1, width: 20, height: 6 } }),
        );
        const log = app.open(
            new Window({ title: "Log", bounds: { x: 10, y: 4, width: 20, height: 6 }, onClose }),
        );
        app.key(press("F3", { alt: true }));
        expect(onClose).toHaveBeenCalled();
        expect(app.windows).toEqual([notes]);
        expect(notes.active).toBe(true);
        const close = [...accessNodes(app.getSnapshot().tree)].find(
            (node) => node.name === "Close",
        );
        app.activate(close?.id ?? "");
        expect(app.windows).toEqual([]);
        expect(log.active).toBe(false);
        expect(app.getSnapshot().focus).toBeNull();
    });

    it("come to the front when clicked, and move when their title bar's dragged", () => {
        const { app, notes } = twoWindows();
        app.pointerDown(notes.id, { x: 15, y: 3 });
        app.pointerUp({ x: 15, y: 3 });
        expect(app.activeWindow).toBe(notes);
        // its title bar is the screen's second row (the desktop starts at the top: no menu bar)
        app.pointerDown(notes.id, { x: 5, y: 1 });
        app.pointerMove({ x: 15, y: 6 });
        app.pointerUp({ x: 15, y: 6 });
        expect(notes.bounds).toMatchObject({ x: 12, y: 6 });
        expect(screen(app)[6]?.slice(12, 32)).toBe("╔═[■]═ Notes ══════╗");
        // not below the desktop, so it can be dragged back
        app.pointerDown(notes.id, { x: 15, y: 6 });
        app.pointerMove({ x: 15, y: 40 });
        expect(notes.screenBounds().y).toBe(24);
    });

    it("are groups named by their titles, the active one holding the focus", () => {
        const { app, notes, log } = twoWindows();
        const nodes = [...accessNodes(app.getSnapshot().tree)];
        const groups = nodes.filter((node) => node.role === "group" && node.name);
        expect(groups.map((node) => [node.name, node.focusable, node.rect])).toEqual([
            ["Notes", true, { x: 2, y: 1, width: 20, height: 6 }],
            ["Log", true, { x: 10, y: 4, width: 20, height: 6 }],
        ]);
        expect(app.getSnapshot().focus).toBe(log.id);
        // only the active one has a close box
        expect(nodes.filter((node) => node.name === "Close")).toHaveLength(1);
        // the page's focus moving to a window (e.g. a screen reader's) brings it to the front
        app.focusIn(notes.id);
        expect(app.activeWindow).toBe(notes);
        expect(app.getSnapshot().focus).toBe(notes.id);
    });
});
