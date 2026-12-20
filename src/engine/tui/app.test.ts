import { describe, expect, it, vi } from "vitest";
import { accessNodes } from "./access.ts";
import { TuiApp } from "./app.ts";
import { press } from "./keys.ts";
import { TURBO_VISION, TURBO_VISION_AUTHENTIC } from "./theme.ts";

const STATUS = [
    { key: "Alt+X", text: "Exit", command: "quit" },
    { key: "F10", text: "Menu", command: "menu" },
];

const app = (onCommand = vi.fn()) => ({
    app: new TuiApp({ label: "Test", status: STATUS, onCommand }),
    onCommand,
});

describe("an app", () => {
    it("draws a desktop, and a status line along the bottom", () => {
        const { app: tui } = app();
        expect(tui.paint()).toHaveLength(25);
        const rows = tui.grid.toString().split("\n");
        expect(rows).toHaveLength(25);
        expect(rows[0]).toBe("░".repeat(80));
        expect(rows[24]).toBe("  Alt+X Exit  F10 Menu");
        expect(tui.grid.get(0, 0)?.style).toMatchObject(TURBO_VISION.styles.desktop);
        expect(tui.grid.get(24, 2)?.style).toMatchObject(TURBO_VISION.styles.menuHotkey);
        expect(tui.grid.get(24, 8)?.style).toMatchObject(TURBO_VISION.styles.menu);
        // nothing's changed: nothing to draw again
        expect(tui.paint()).toEqual([]);
    });

    it("shows shortcuts for a Mac's keyboard, which work the same", () => {
        const { app: tui, onCommand } = app();
        tui.setPlatform("mac");
        tui.paint();
        expect(tui.grid.toString().split("\n")[24]).toBe("  Opt+X Exit  F10 Menu");
        // (the same key, Option, which a Mac turns into a symbol)
        expect(tui.key({ ...press("≈", { alt: true }), code: "KeyX" })).toBe(true);
        expect(onCommand).toHaveBeenCalledWith("quit");
        // for assistive technology, it's still Alt (which VoiceOver reads as Option)
        const exit = [...accessNodes(tui.getSnapshot().tree)].find((node) => node.name === "Exit");
        expect(exit?.keyshortcuts).toBe("Alt+X");
    });

    it("has no status line without items", () => {
        const tui = new TuiApp({ label: "Bare" });
        tui.paint();
        expect(tui.grid.toString().split("\n")[24]).toBe("░".repeat(80));
        expect(tui.statusLine).toBeNull();
    });

    it("takes a status line item's key from anywhere, for its command", () => {
        const { app: tui, onCommand } = app();
        expect(tui.key(press("x", { alt: true }))).toBe(true);
        expect(onCommand).toHaveBeenCalledWith("quit");
        expect(tui.key(press("F9"))).toBe(false);
    });

    it("describes its status line as buttons, where their cells are, with their keys", () => {
        const { app: tui, onCommand } = app();
        const buttons = [...accessNodes(tui.getSnapshot().tree)].filter(
            (node) => node.role === "button",
        );
        expect(
            buttons.map(({ name, keyshortcuts, rect, target }) => ({
                name,
                keyshortcuts,
                rect,
                target,
            })),
        ).toEqual([
            {
                name: "Exit",
                keyshortcuts: "Alt+X",
                rect: { x: 1, y: 24, width: 12, height: 1 },
                target: true,
            },
            {
                name: "Menu",
                keyshortcuts: "F10",
                rect: { x: 13, y: 24, width: 10, height: 1 },
                target: true,
            },
        ]);
        // pressing one does what its key does
        tui.activate(buttons[1]?.id ?? "");
        expect(onCommand).toHaveBeenCalledWith("menu");
    });

    it("draws again in another theme, and tells its host", () => {
        const { app: tui } = app();
        tui.paint();
        const listener = vi.fn();
        tui.subscribe(listener);
        const before = tui.getSnapshot();
        tui.setTheme(TURBO_VISION_AUTHENTIC);
        expect(listener).toHaveBeenCalled();
        expect(tui.getSnapshot()).not.toBe(before);
        expect(tui.paint()).toHaveLength(25);
        expect(tui.grid.get(0, 0)?.style).toMatchObject(TURBO_VISION_AUTHENTIC.styles.desktop);
    });
});
