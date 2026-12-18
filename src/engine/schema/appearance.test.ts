import { describe, expect, it } from "vitest";
import { createTestTerminal } from "../runtime/test-helpers.ts";
import { resolveTheme, THEMES } from "./appearance.ts";
import { lookOf, parseProgram } from "./program.ts";

const parse = (config: object) =>
    parseProgram({ config: { name: "Test", ...config }, screens: { home: { content: ["x"] } } });

describe("appearance", () => {
    it("defaults to the default theme and Departure Mono, at 0.75", () => {
        const result = parse({});
        if (!result.ok) throw new Error(JSON.stringify(result.errors));
        expect(result.program.palette).toEqual(THEMES.default);
        expect(result.program.font).toBe("departure-mono");
        expect(result.program.fontScale).toBe(0.75);
    });

    it("takes a named theme, or custom colors with a default alert color", () => {
        expect(resolveTheme("amber")).toEqual(THEMES.amber);
        expect(resolveTheme({ fg: "#33ff66", bg: "#001100" })).toEqual({
            fg: "#33ff66",
            bg: "#001100",
            alert: "#ff3c00",
            shadow: "glow",
        });
        expect(resolveTheme({ fg: "#000000", bg: "#ffffff", shadow: "ink" }).shadow).toBe("ink");
    });

    it("takes a theme's font and effects, unless the program has its own", () => {
        const vcr = parse({ theme: "vcr" });
        if (!vcr.ok) throw new Error(JSON.stringify(vcr.errors));
        expect(vcr.program.palette).toEqual({
            fg: "#f4f4f4",
            bg: "#1531c9",
            alert: "#ffd23a",
            shadow: "drop",
        });
        expect(vcr.program.font).toBe("home-video");
        expect(vcr.program.themeEffects).toEqual(THEMES.vcr.effects);

        const own = parse({ theme: "vcr", font: "ibm-vga" });
        expect(own.ok && own.program.font).toBe("ibm-vga");
        // a theme of colors only has no look of its own
        const amber = parse({ theme: "amber" });
        expect(amber.ok && [amber.program.font, amber.program.themeEffects]).toEqual([
            "departure-mono",
            undefined,
        ]);
    });

    it("rejects unknown fonts and malformed colors", () => {
        const result = parse({ font: "comic-sans", theme: { fg: "green", bg: "#000000" } });
        expect(result.ok ? [] : result.errors.map((e) => e.path)).toEqual([
            "config.theme.fg",
            "config.font",
        ]);
    });
});

describe("Terminal.setEffects", () => {
    it("replaces the program-wide effects and republishes them", () => {
        const { terminal } = createTestTerminal({
            config: { name: "Test" },
            screens: { home: { effects: { static: true }, content: ["x"] } },
        });
        terminal.start();
        expect(Object.keys(terminal.getSnapshot().effects)).toEqual(["scanlines", "static"]);
        terminal.setEffects({ scanlines: false, bloom: true });
        // the screen's own static stays on
        expect(Object.keys(terminal.getSnapshot().effects)).toEqual(["static", "bloom"]);
    });

    it("lays the program's effects over its theme's", () => {
        const { terminal } = createTestTerminal({
            config: { name: "Test", theme: "vcr", effects: { scanlines: false } },
            screens: { home: { content: ["x"] } },
        });
        terminal.start();
        // the theme's static, but not its scanlines: the program turned them off
        expect(terminal.getSnapshot().effects).toEqual({
            static: { opacity: 0.06, fps: 24, scale: 3 },
        });
        terminal.setEffects(undefined, THEMES.paper.effects);
        expect(Object.keys(terminal.getSnapshot().effects)).toEqual(["vignette"]);
    });

    it("lays a screen's own look over the program's", () => {
        const result = parseProgram({
            config: { name: "Test", theme: "amber", font: "ibm-mda" },
            screens: {
                home: { content: ["x"] },
                tape: { theme: "vcr", columns: 40, content: ["x"] },
                typed: { theme: "vcr", font: "ibm-vga", lineSpacing: 1, content: ["x"] },
            },
        });
        if (!result.ok) throw new Error(JSON.stringify(result.errors));
        const { program } = result;
        const base = {
            theme: program.theme,
            font: program.font,
            fontScale: 0.75,
            lineSpacing: 1.25,
        };
        expect(lookOf(base, program.screens.get("home")?.look)).toBe(base);
        expect(lookOf(base, program.screens.get("tape")?.look)).toEqual({
            ...base,
            theme: "vcr",
            font: "home-video",
            columns: 40,
        });
        expect(lookOf(base, program.screens.get("typed")?.look)).toMatchObject({
            font: "ibm-vga",
            lineSpacing: 1,
        });
    });

    it("uses a screen's theme's effects there, instead of the program's theme's", () => {
        const { terminal } = createTestTerminal({
            config: { name: "Test", theme: "vcr" },
            screens: { home: { content: ["x"] }, page: { theme: "paper", content: ["x"] } },
        });
        terminal.start();
        expect(terminal.getSnapshot().effects.static).toBeDefined();
        terminal.navigate("page");
        const { effects } = terminal.getSnapshot();
        expect(effects.static).toBeUndefined();
        expect(effects.scanlines).toBeUndefined();
        expect(effects.vignette).toBeDefined();
    });
});
