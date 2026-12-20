import { describe, expect, it } from "vitest";
import { ariaShortcut, matchesShortcut, parseShortcut, press, shortcutLabel } from "./keys.ts";

describe("shortcuts", () => {
    it("are read as people write them", () => {
        expect(parseShortcut("Alt+X")).toEqual({ key: "x", alt: true, ctrl: false, shift: false });
        expect(parseShortcut("f10")).toEqual({ key: "F10", alt: false, ctrl: false, shift: false });
        expect(parseShortcut("Shift+Tab").key).toBe("Tab");
        expect(parseShortcut("Esc").key).toBe("Escape");
    });

    it("match their keys, and no others", () => {
        const exit = parseShortcut("Alt+X");
        expect(matchesShortcut(exit, press("x", { alt: true }))).toBe(true);
        expect(matchesShortcut(exit, press("x"))).toBe(false);
        expect(matchesShortcut(exit, press("x", { alt: true, ctrl: true }))).toBe(false);
        const f10 = parseShortcut("F10");
        expect(matchesShortcut(f10, press("F10"))).toBe(true);
        expect(matchesShortcut(f10, press("F10", { shift: true }))).toBe(false);
    });

    it("match a letter with Alt by its place on the keyboard (Option types a symbol on a Mac)", () => {
        const file = parseShortcut("Alt+F");
        expect(matchesShortcut(file, { ...press("ƒ", { alt: true }), code: "KeyF" })).toBe(true);
        expect(
            matchesShortcut(parseShortcut("Alt+3"), {
                ...press("£", { alt: true }),
                code: "Digit3",
            }),
        ).toBe(true);
    });

    it("are written for aria-keyshortcuts", () => {
        expect(ariaShortcut(parseShortcut("Alt+X"))).toBe("Alt+X");
        expect(ariaShortcut(parseShortcut("Ctrl+Shift+Del"))).toBe("Control+Shift+Delete");
        expect(ariaShortcut(parseShortcut("F10"))).toBe("F10");
    });
});

describe("shortcuts as shown", () => {
    it("say Opt on a Mac, and Alt on a PC, for the same key", () => {
        const exit = parseShortcut("Alt+X");
        expect(shortcutLabel(exit, "pc")).toBe("Alt+X");
        expect(shortcutLabel(exit, "mac")).toBe("Opt+X");
    });

    it("keep Ctrl, Shift and function keys, and shorten long names", () => {
        expect(shortcutLabel(parseShortcut("Ctrl+Shift+Delete"), "mac")).toBe("Ctrl+Shift+Del");
        expect(shortcutLabel(parseShortcut("F10"), "mac")).toBe("F10");
        expect(shortcutLabel(parseShortcut("Escape"), "pc")).toBe("Esc");
    });
});
