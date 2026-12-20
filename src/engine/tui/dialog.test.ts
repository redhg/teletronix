import { describe, expect, it, vi } from "vitest";
import { type AccessNode, accessNodes } from "./access.ts";
import { TuiApp } from "./app.ts";
import { Button } from "./button.ts";
import { CANCEL, Dialog } from "./dialog.ts";
import { InputLine } from "./input-line.ts";
import { press } from "./keys.ts";
import { Label } from "./label.ts";
import { ListBox } from "./list-box.ts";
import { Window } from "./window.ts";

const screen = (app: TuiApp) => {
    app.paint();
    return app.grid.toString().split("\n");
};
const nodes = (app: TuiApp) => [...accessNodes(app.getSnapshot().tree)];
const node = (app: TuiApp, id: string) => nodes(app).find((n) => n.id === id);

/** An app with a window (an input line in it), and a dialog to show over it. */
function setUp(onCommand?: (command: string) => boolean | undefined) {
    const onAppCommand = vi.fn();
    const app = new TuiApp({
        label: "Test",
        menus: [{ title: "~F~ile", items: [{ text: "E~x~it", command: "quit" }] }],
        status: [{ key: "Alt+X", text: "Exit", command: "quit" }],
        onCommand: onAppCommand,
    });
    const notes = new InputLine({ x: 1, y: 1, width: 10, label: "Notes" });
    const window = app.open(
        new Window({
            title: "Notes",
            bounds: { x: 2, y: 1, width: 30, height: 8 },
            content: [notes],
        }),
    );
    const name = new InputLine({ x: 10, y: 1, width: 20 });
    const label = new Label({ x: 2, y: 1, text: "~N~ame", for: name });
    const list = new ListBox({ bounds: { x: 2, y: 3, width: 28, height: 4 }, items: ["a", "b"] });
    const ok = new Button({ x: 4, y: 8, text: "~O~K", command: "ok", default: true });
    const cancel = new Button({ x: 16, y: 8, text: "Cancel", command: CANCEL });
    const dialog = new Dialog({
        title: "Ship",
        width: 34,
        height: 12,
        content: [label, name, list, ok, cancel],
        onCommand,
    });
    return { app, window, notes, dialog, name, list, ok, cancel, onAppCommand };
}

describe("dialogs", () => {
    it("show in the middle, gray, over everything, with the focus on their first control", () => {
        const { app, dialog, name } = setUp();
        void app.showDialog(dialog);
        // the desktop is rows 1 to 23 (23 high): (80 - 34) / 2, (23 - 12) / 2
        expect(dialog.bounds).toMatchObject({ x: 23, y: 5 });
        const rows = screen(app);
        expect(rows[6]?.slice(23, 57)).toBe("╔═[■]═════════ Ship ═════════════╗");
        expect(app.grid.get(7, 30)?.style).toMatchObject(app.theme.styles.dialogInterior);
        // the window behind isn't active
        expect(rows[2]?.slice(2, 3)).toBe("┌");
        expect(name.hasFocus).toBe(true);
        expect(app.getSnapshot().focus).toBe(name.id);
    });

    it("are dialogs for assistive technology, labelled, with everything else inert", () => {
        const { app, dialog, window, name, list } = setUp();
        void app.showDialog(dialog);
        const tree = node(app, dialog.id);
        expect(tree).toMatchObject({ role: "dialog", name: "Ship" });
        expect(tree?.inert).toBeUndefined();
        expect(node(app, window.id)?.inert).toBe(true);
        expect(nodes(app).find((n) => n.role === "menubar")?.inert).toBe(true);
        expect(nodes(app).find((n) => n.name === "Status line")?.inert).toBe(true);
        // a label names its control
        expect(node(app, name.id)?.labelledBy).toBe(nodes(app).find((n) => n.text === "Name")?.id);
        expect(nodes(app).find((n) => n.role === "listbox")).toBeDefined();
        expect(list.focusable).toBe(true);
    });

    it("keep the focus: Tab and Shift+Tab go round their controls", () => {
        const { app, dialog, name, list, ok, cancel } = setUp();
        void app.showDialog(dialog);
        const order = [list, ok, cancel, name, list];
        for (const view of order) {
            expect(app.key(press("Tab"))).toBe(true);
            expect(view.hasFocus).toBe(true);
        }
        app.key(press("Tab", { shift: true }));
        expect(name.hasFocus).toBe(true);
    });

    it("cancel with Esc, and the focus goes back where it was", async () => {
        const { app, dialog, notes } = setUp();
        expect(notes.hasFocus).toBe(true);
        const shown = app.showDialog(dialog);
        expect(notes.hasFocus).toBe(false);
        app.key(press("Escape"));
        await expect(shown).resolves.toBe(CANCEL);
        expect(app.activeDialog).toBeNull();
        expect(notes.hasFocus).toBe(true);
        expect(app.getSnapshot().focus).toBe(notes.id);
        expect(nodes(app).some((n) => n.inert)).toBe(false);
    });

    it("end with their default button on Enter, or the one pressed", async () => {
        const first = setUp();
        const shown = first.app.showDialog(first.dialog);
        first.app.key(press("Enter"));
        await expect(shown).resolves.toBe("ok");

        const second = setUp();
        const again = second.app.showDialog(second.dialog);
        second.app.activate(second.cancel.id);
        await expect(again).resolves.toBe(CANCEL);
    });

    it("can keep themselves open, taking a button's command", async () => {
        const taken = vi.fn(() => true);
        const { app, dialog } = setUp(taken);
        void app.showDialog(dialog);
        app.key(press("Enter"));
        expect(taken).toHaveBeenCalledWith("ok");
        expect(app.activeDialog).toBe(dialog);
    });

    it("take hotkeys: Alt and a letter, or a letter alone on a button", async () => {
        const { app, dialog, name, list, cancel } = setUp();
        const shown = app.showDialog(dialog);
        app.focusIn(list.focusId());
        expect(list.hasFocus).toBe(true);
        app.key(press("n", { alt: true, code: "KeyN" }));
        expect(name.hasFocus).toBe(true);
        app.focusIn(cancel.id);
        app.key(press("o"));
        await expect(shown).resolves.toBe("ok");
    });

    it("have the keys and the mouse: the menus, the status line and the windows don't", () => {
        const { app, dialog, window, onAppCommand } = setUp();
        void app.showDialog(dialog);
        app.key(press("F10"));
        expect(app.menuBar?.isActive).toBe(false);
        app.key(press("x", { alt: true, code: "KeyX" }));
        app.key(press("F6"));
        expect(onAppCommand).not.toHaveBeenCalled();
        expect(app.pointerDown(window.id, { x: 3, y: 2 })).toBe(false);
        app.activate(app.statusLine?.access()?.children?.[0]?.id ?? "");
        expect(onAppCommand).not.toHaveBeenCalled();
        expect(app.activeDialog).toBe(dialog);
    });

    it("close with their close box", async () => {
        const { app, dialog } = setUp();
        const shown = app.showDialog(dialog);
        const close = node(app, dialog.id)?.children?.find((n: AccessNode) => n.name === "Close");
        app.activate(close?.id ?? "");
        await expect(shown).resolves.toBe(CANCEL);
    });

    it("aren't windows: F6 doesn't count them", () => {
        const { app, dialog, window } = setUp();
        void app.showDialog(dialog);
        expect(app.windows).toEqual([window]);
    });
});

describe("a dialog's host", () => {
    it("is told of it with everything in place: what it says has the dialog in it", () => {
        const { app, dialog, name } = setUp();
        const seen: (string | null)[] = [];
        app.subscribe(() => seen.push(app.getSnapshot().focus));
        void app.showDialog(dialog);
        expect(seen.length).toBeGreaterThan(0);
        expect(seen.every((focus) => focus === name.id)).toBe(true);
    });
});
