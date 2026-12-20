import { describe, expect, it, vi } from "vitest";
import { accessNodes } from "./access.ts";
import { TuiApp } from "./app.ts";
import { Button } from "./button.ts";
import { InputLine } from "./input-line.ts";
import { press } from "./keys.ts";
import { ListBox } from "./list-box.ts";
import { wrapText } from "./text.ts";
import { TextView } from "./text-view.ts";
import type { View } from "./view.ts";
import { Window } from "./window.ts";

/** An app with a window, these in it (the window's inside starts at column 1, row 2). */
function inWindow(...views: View[]) {
    const onCommand = vi.fn();
    const app = new TuiApp({ label: "Test", onCommand });
    const window = app.open(
        new Window({
            title: "Test",
            bounds: { x: 0, y: 1, width: 40, height: 12 },
            content: views,
        }),
    );
    return { app, window, onCommand };
}
const row = (app: TuiApp, y: number) => {
    app.paint();
    return app.grid.toString().split("\n")[y] ?? "";
};
const nodes = (app: TuiApp) => [...accessNodes(app.getSnapshot().tree)];
const lines = (n: number) => Array.from({ length: n }, (_, i) => `Line ${i + 1}`);

describe("buttons", () => {
    it("draw their text in the middle, with a shadow, picked out with the focus", () => {
        const ok = new Button({ x: 2, y: 1, text: "~O~K", command: "ok" });
        const { app } = inWindow(ok);
        expect(ok.bounds).toMatchObject({ width: 7, height: 2 });
        expect(row(app, 3).slice(3, 10)).toBe("  OK  ▄");
        expect(row(app, 4).slice(3, 10)).toBe(" ▀▀▀▀▀▀");
        expect(app.grid.get(3, 3)?.style).toMatchObject(app.theme.styles.buttonSelected);
        // the hotkey: underlined
        expect(app.grid.get(3, 5)?.style.underline).toBe(true);
    });

    it("are pressed by Space, Enter or a click, for their command; not when disabled", () => {
        const ok = new Button({ x: 2, y: 1, text: "~O~K", command: "ok" });
        const { app, onCommand } = inWindow(ok);
        app.key(press(" "));
        app.key(press("Enter"));
        app.activate(ok.id);
        expect(onCommand).toHaveBeenCalledTimes(3);
        ok.disabled = true;
        app.activate(ok.id);
        expect(onCommand).toHaveBeenCalledTimes(3);
        expect(nodes(app).find((n) => n.id === ok.id)).toMatchObject({
            role: "button",
            name: "OK",
            disabled: true,
            keyshortcuts: "Alt+O",
        });
    });
});

describe("input lines", () => {
    it("are typed in: the cursor moves, Backspace and Delete take out, Shift selects", () => {
        const onChange = vi.fn();
        const input = new InputLine({ x: 1, y: 1, width: 12, onChange });
        const { app } = inWindow(input);
        for (const key of "hello") app.key(press(key));
        expect(input.value).toBe("hello");
        expect(onChange).toHaveBeenLastCalledWith("hello");
        app.key(press("ArrowLeft"));
        app.key(press("Backspace"));
        expect(input.value).toBe("helo");
        app.key(press("Home"));
        app.key(press("Delete"));
        expect(input.value).toBe("elo");
        app.key(press("End", { shift: true }));
        expect(input.selection).toEqual({ start: 0, end: 3 });
        app.key(press("x"));
        expect(input.value).toBe("x");
        expect(row(app, 3).slice(2, 14)).toBe(" x          ");
        // the cursor, after the x
        expect(app.grid.get(3, 4)?.style).toMatchObject(app.theme.styles.inputCaret);
    });

    it("scroll their text along, with arrows that say there's more", () => {
        const input = new InputLine({ x: 1, y: 1, width: 8, value: "abcdefghij" });
        const { app } = inWindow(input);
        // 6 cells for text: the cursor's at the end, after "fghij"
        expect(row(app, 3).slice(2, 10)).toBe("◄fghij  ");
        app.key(press("Home"));
        expect(row(app, 3).slice(2, 10)).toBe(" abcdef►");
    });

    it("take what the page's text box was given, and no more than their most", () => {
        const input = new InputLine({ x: 1, y: 1, width: 12, maxLength: 4 });
        const { app } = inWindow(input);
        app.edit(input.id, "abcdef", 6, 6);
        expect(input.value).toBe("abcd");
        expect(input.selection).toEqual({ start: 4, end: 4 });
        app.edit(input.id, "abcd", 1, 3);
        expect(nodes(app).find((n) => n.id === input.id)).toMatchObject({
            role: "textbox",
            value: "abcd",
            selectionStart: 1,
            selectionEnd: 3,
            maxLength: 4,
        });
    });

    it("put the cursor where they're clicked, and select as the mouse drags", () => {
        const input = new InputLine({ x: 1, y: 1, width: 12, value: "abcdef" });
        const { app } = inWindow(input);
        // its text starts at column 3 on the screen
        const grab = app.pointerDown(input.id, { x: 4, y: 3 });
        expect(input.selection).toEqual({ start: 1, end: 1 });
        expect(grab).toBe(true);
        app.pointerMove({ x: 7, y: 3 });
        expect(input.selection).toEqual({ start: 1, end: 4 });
    });
});

describe("list boxes", () => {
    it("draw their items, the selected one picked out and marked with the focus", () => {
        const list = new ListBox({ bounds: { x: 1, y: 1, width: 12, height: 3 }, items: lines(5) });
        const { app } = inWindow(list);
        expect(row(app, 3).slice(2, 14)).toBe("►Line 1    ▲");
        expect(row(app, 4).slice(2, 14)).toBe(" Line 2    ■");
        expect(app.grid.get(3, 4)?.style).toMatchObject(app.theme.styles.listSelected);
        expect(app.grid.get(4, 4)?.style).toMatchObject(app.theme.styles.list);
    });

    it("move the selection with the keys, and scroll to it", () => {
        const onChange = vi.fn();
        const list = new ListBox({
            bounds: { x: 1, y: 1, width: 12, height: 3 },
            items: ["Apple", "Banana", "Cherry", "Blueberry", "Date"],
            onChange,
        });
        const { app } = inWindow(list);
        app.key(press("ArrowDown"));
        expect(list.selected).toBe(1);
        expect(onChange).toHaveBeenLastCalledWith(1, "Banana");
        app.key(press("End"));
        expect(list.selected).toBe(4);
        expect(row(app, 5).slice(2, 9)).toBe("►Date  ");
        app.key(press("b"));
        expect(list.selected).toBe(1);
        app.key(press("b"));
        expect(list.selected).toBe(3);
        app.key(press("Home"));
        app.key(press("PageDown"));
        expect(list.selected).toBe(2);
    });

    it("are a listbox of options, the selected one with the focus", () => {
        const list = new ListBox({
            bounds: { x: 1, y: 1, width: 12, height: 3 },
            items: lines(5),
            label: "Lines",
        });
        const { app } = inWindow(list);
        const box = nodes(app).find((n) => n.role === "listbox");
        expect(box).toMatchObject({ name: "Lines", rect: { x: 2, y: 3, width: 10, height: 3 } });
        expect(box?.children).toHaveLength(5);
        expect(box?.children?.[0]).toMatchObject({
            role: "option",
            name: "Line 1",
            selected: true,
            focusable: true,
            target: true,
            rect: { x: 2, y: 3, width: 10, height: 1 },
        });
        // out of sight: no place, and nothing to click
        expect(box?.children?.[4]?.rect).toBeUndefined();
        expect(app.getSnapshot().focus).toBe(box?.children?.[0]?.id);
        // the focus moved to an option (by a screen reader): it's selected
        app.focusIn(box?.children?.[2]?.id ?? "");
        expect(list.selected).toBe(2);
        app.activate(box?.children?.[1]?.id ?? "");
        expect(list.selected).toBe(1);
    });

    it("scroll by their scroll bar: its arrows, its track, its thumb, and the wheel", () => {
        const list = new ListBox({
            bounds: { x: 1, y: 1, width: 12, height: 4 },
            items: lines(20),
        });
        const { app } = inWindow(list);
        const parts = Object.fromEntries(
            nodes(app)
                .filter((n) => n.role === "scrollbar" || n.name?.startsWith("Scroll"))
                .map((n) => [n.name ?? n.role, n]),
        );
        expect(parts["Scroll up"]?.rect).toEqual({ x: 13, y: 3, width: 1, height: 1 });
        expect(parts.scrollbar).toMatchObject({ valueNow: 0, rect: { x: 13, y: 4, height: 2 } });
        const top = () => Number(nodes(app).find((n) => n.role === "scrollbar")?.valueNow);
        app.activate(parts["Scroll down"]?.id ?? "");
        expect(row(app, 3).slice(2, 9)).toBe(" Line 2");
        // the track, below the thumb: a page down
        app.pointerDown(parts.scrollbar?.id ?? "", { x: 13, y: 5 });
        expect(row(app, 3).slice(2, 9)).toBe(" Line 5");
        // the thumb (still at the top of the track), dragged to the bottom and back
        expect(app.pointerDown(parts.scrollbar?.id ?? "", { x: 13, y: 4 })).toBe(true);
        app.pointerMove({ x: 13, y: 5 });
        expect(top()).toBe(100);
        app.pointerMove({ x: 13, y: 4 });
        expect(top()).toBe(0);
        app.pointerUp({ x: 13, y: 4 });
        app.wheel(list.focusId(), 3);
        expect(row(app, 3).slice(2, 9)).toBe(" Line 4");
        // the selection didn't move
        expect(list.selected).toBe(0);
    });

    it("say they're empty", () => {
        const list = new ListBox({ bounds: { x: 1, y: 1, width: 12, height: 3 }, items: [] });
        const { app } = inWindow(list);
        expect(row(app, 3).slice(2, 10)).toBe(" <empty>");
        expect(list.selected).toBe(-1);
        expect(nodes(app).find((n) => n.role === "listbox")?.focusable).toBe(true);
    });
});

describe("text views", () => {
    const text = "The quick brown fox jumps over the lazy dog.\nSecond paragraph.";

    it("break their text into lines to fit, and scroll it", () => {
        const view = new TextView({ bounds: { x: 1, y: 1, width: 15, height: 3 }, text });
        const { app } = inWindow(view);
        expect(row(app, 3).slice(2, 17)).toBe(" The quick    ▲");
        expect(row(app, 4).slice(2, 17)).toBe(" brown fox    ■");
        app.key(press("ArrowDown"));
        expect(row(app, 3).slice(2, 17)).toBe(" brown fox    ▲");
        app.key(press("End"));
        expect(row(app, 5).slice(2, 17)).toBe(" paragraph.   ▼");
        app.key(press("Home"));
        expect(view.scrollTop).toBe(0);
    });

    it("stay at the bottom as text is added, if they were there", () => {
        const view = new TextView({ bounds: { x: 1, y: 1, width: 20, height: 3 } });
        inWindow(view);
        for (const line of lines(5)) view.append(line);
        expect(view.scrollTop).toBe(2);
        view.scrollTo(0);
        view.append("Line 6");
        expect(view.scrollTop).toBe(0);
    });

    it("are documents, with their whole text", () => {
        const view = new TextView({
            bounds: { x: 1, y: 1, width: 15, height: 3 },
            text,
            label: "Log",
        });
        const { app } = inWindow(view);
        expect(nodes(app).find((n) => n.role === "document")).toMatchObject({
            name: "Log",
            text,
            focusable: true,
        });
        expect(nodes(app).find((n) => n.role === "scrollbar")?.controls).toBe(view.focusId());
    });
});

describe("wrapping text", () => {
    it("breaks between words, at line breaks, and inside words too long", () => {
        expect(wrapText("one two three", 7)).toEqual(["one two", "three"]);
        expect(wrapText("a\n\nb", 5)).toEqual(["a", "", "b"]);
        expect(wrapText("abcdefghij", 4)).toEqual(["abcd", "efgh", "ij"]);
    });
});
