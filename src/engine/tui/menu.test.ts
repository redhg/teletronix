import { describe, expect, it, vi } from "vitest";
import { type AccessNode, accessNodes } from "./access.ts";
import { TuiApp } from "./app.ts";
import { press } from "./keys.ts";
import type { Menu } from "./menu.ts";
import { Window } from "./window.ts";

const MENUS: Menu[] = [
    {
        title: "~F~ile",
        items: [
            { text: "~N~ew", command: "new" },
            { text: "~O~pen…", command: "open", key: "F3", disabled: true },
            "-",
            { text: "E~x~it", command: "quit", key: "Alt+X" },
        ],
    },
    {
        title: "~O~ptions",
        items: [
            { text: "~D~efault colors", command: "default", checked: true },
            { text: "~A~uthentic colors", command: "authentic", checked: false },
        ],
    },
];

function app() {
    const onCommand = vi.fn();
    const tui = new TuiApp({ label: "Test", menus: MENUS, onCommand });
    return { app: tui, onCommand };
}

const rows = (tui: TuiApp) => {
    tui.paint();
    return tui.grid.toString().split("\n");
};
const nodes = (tui: TuiApp) => [...accessNodes(tui.getSnapshot().tree)];
const named = (tui: TuiApp, name: string): AccessNode | undefined =>
    nodes(tui).find((node) => node.name === name);

describe("the menu bar", () => {
    it("runs along the top, with the desktop under it", () => {
        const { app: tui } = app();
        const screen = rows(tui);
        expect(screen[0]).toBe("  File  Options");
        expect(screen[1]).toBe("░".repeat(80));
        expect(tui.desktop.bounds).toMatchObject({ y: 1, height: 24 });
    });

    it("opens a menu with Alt and its letter, under its name", () => {
        const { app: tui } = app();
        expect(tui.key(press("f", { alt: true }))).toBe(true);
        const screen = rows(tui);
        expect(screen[1]?.slice(1, 17)).toBe("┌──────────────┐");
        expect(screen[2]?.slice(1, 17)).toBe("│ New          │");
        expect(screen[3]?.slice(1, 17)).toBe("│ Open…     F3 │");
        expect(screen[4]?.slice(1, 17)).toBe("├──────────────┤");
        expect(screen[5]?.slice(1, 17)).toBe("│ Exit   Alt+X │");
        // its first item picked out
        expect(tui.grid.get(2, 4)?.style).toMatchObject(tui.theme.styles.menuSelected);
        expect(tui.getSnapshot().focus).toBe(named(tui, "New")?.id);
    });

    it("goes from item to item with the arrow keys, past the lines, round and round", () => {
        const { app: tui } = app();
        tui.key(press("F10"));
        // F10: the bar, its first name picked out, no menu yet
        expect(tui.getSnapshot().focus).toBe(named(tui, "File")?.id);
        expect(rows(tui)[1]).toBe("░".repeat(80));
        tui.key(press("ArrowDown"));
        expect(tui.getSnapshot().focus).toBe(named(tui, "New")?.id);
        tui.key(press("ArrowDown"));
        // a disabled item can be picked out (and is read out as disabled), but not chosen
        expect(tui.getSnapshot().focus).toBe(named(tui, "Open…")?.id);
        tui.key(press("ArrowDown"));
        expect(tui.getSnapshot().focus).toBe(named(tui, "Exit")?.id);
        tui.key(press("ArrowDown"));
        expect(tui.getSnapshot().focus).toBe(named(tui, "New")?.id);
        tui.key(press("ArrowUp"));
        expect(tui.getSnapshot().focus).toBe(named(tui, "Exit")?.id);
        tui.key(press("Home"));
        expect(tui.getSnapshot().focus).toBe(named(tui, "New")?.id);
    });

    it("goes from menu to menu with left and right", () => {
        const { app: tui } = app();
        tui.key(press("f", { alt: true }));
        tui.key(press("ArrowRight"));
        expect(named(tui, "Options")?.expanded).toBe(true);
        expect(named(tui, "File")?.expanded).toBe(false);
        expect(tui.getSnapshot().focus).toBe(named(tui, "Default colors")?.id);
        tui.key(press("ArrowRight"));
        expect(named(tui, "File")?.expanded).toBe(true);
    });

    it("chooses with Enter, or an item's letter, and gives its command", () => {
        const { app: tui, onCommand } = app();
        tui.key(press("f", { alt: true }));
        tui.key(press("Enter"));
        expect(onCommand).toHaveBeenLastCalledWith("new");
        expect(tui.menuBar?.isActive).toBe(false);
        tui.key(press("f", { alt: true }));
        tui.key(press("x"));
        expect(onCommand).toHaveBeenLastCalledWith("quit");
        // a disabled item does nothing
        tui.key(press("f", { alt: true }));
        tui.key(press("o"));
        expect(onCommand).toHaveBeenCalledTimes(2);
    });

    it("steps back with Esc: the menu shuts, then the bar's left", () => {
        const { app: tui } = app();
        tui.open(new Window({ title: "Notes", bounds: { x: 2, y: 2, width: 20, height: 6 } }));
        const window = tui.activeWindow;
        tui.key(press("f", { alt: true }));
        tui.key(press("Escape"));
        expect(tui.menuBar?.isActive).toBe(true);
        expect(tui.getSnapshot().focus).toBe(named(tui, "File")?.id);
        tui.key(press("Escape"));
        expect(tui.menuBar?.isActive).toBe(false);
        // back where the keyboard was
        expect(tui.getSnapshot().focus).toBe(window?.id);
    });

    it("takes items' own keys from anywhere, but not disabled ones'", () => {
        const { app: tui, onCommand } = app();
        expect(tui.key(press("x", { alt: true }))).toBe(true);
        expect(onCommand).toHaveBeenLastCalledWith("quit");
        expect(tui.key(press("F3"))).toBe(false);
    });

    it("is clicked: a name opens its menu, an item's chosen, anywhere else shuts it", () => {
        const { app: tui, onCommand } = app();
        tui.activate(named(tui, "Options")?.id ?? "");
        expect(named(tui, "Options")?.expanded).toBe(true);
        tui.activate(named(tui, "Authentic colors")?.id ?? "");
        expect(onCommand).toHaveBeenLastCalledWith("authentic");
        tui.activate(named(tui, "File")?.id ?? "");
        tui.pointerDown(null, { x: 50, y: 20 });
        expect(tui.menuBar?.isActive).toBe(false);
        expect(onCommand).toHaveBeenCalledTimes(1);
    });

    it("is WAI-ARIA's menu bar, with a menu beside it for the open one", () => {
        const { app: tui } = app();
        const bar = nodes(tui).find((node) => node.role === "menubar");
        expect(
            bar?.children?.map(({ role, name, hasPopup, expanded, keyshortcuts }) => ({
                role,
                name,
                hasPopup,
                expanded,
                keyshortcuts,
            })),
        ).toEqual([
            {
                role: "menuitem",
                name: "File",
                hasPopup: "menu",
                expanded: false,
                keyshortcuts: "Alt+F",
            },
            {
                role: "menuitem",
                name: "Options",
                hasPopup: "menu",
                expanded: false,
                keyshortcuts: "Alt+O",
            },
        ]);
        expect(nodes(tui).some((node) => node.role === "menu")).toBe(false);
        tui.key(press("o", { alt: true }));
        const menu = nodes(tui).find((node) => node.role === "menu");
        expect(menu?.labelledBy).toBe(named(tui, "Options")?.id);
        expect(named(tui, "Options")?.controls).toBe(menu?.id);
        expect(menu?.children?.map(({ role, name, checked }) => [role, name, checked])).toEqual([
            ["menuitemradio", "Default colors", true],
            ["menuitemradio", "Authentic colors", false],
        ]);
        tui.key(press("f", { alt: true }));
        const file = nodes(tui).find((node) => node.role === "menu");
        expect(
            file?.children?.map((node) => [node.role, node.disabled, node.keyshortcuts]),
        ).toEqual([
            ["menuitem", undefined, undefined],
            ["menuitem", true, "F3"],
            ["separator", undefined, undefined],
            ["menuitem", undefined, "Alt+X"],
        ]);
    });

    it("shows a radio item's choice with a check mark", () => {
        const { app: tui } = app();
        tui.key(press("o", { alt: true }));
        expect(rows(tui)[2]?.slice(7, 10)).toBe("│√D");
    });
});
