import { describe, expect, it } from "vitest";
import { CellGrid, CLEAR } from "../cells/cells.ts";
import { Surface } from "./surface.ts";
import { TURBO_VISION } from "./theme.ts";

describe("a surface", () => {
    it("draws in its own coordinates, and nowhere outside its part", () => {
        const grid = new CellGrid(10, 4);
        const part = new Surface(grid, TURBO_VISION).within({ x: 2, y: 1, width: 4, height: 2 });
        part.fill({ x: -5, y: -5, width: 20, height: 20 }, "#", part.style("menu"));
        expect(grid.toString()).toBe("\n  ####\n  ####\n");
        // and a part of a part, no bigger than it
        part.within({ x: 3, y: 1, width: 5, height: 5 }).text(0, 0, "abc", part.style("menu"));
        expect(grid.toString()).toBe("\n  ####\n  ###a\n");
    });

    it("writes labels with their hotkeys picked out", () => {
        const grid = new CellGrid(10, 1);
        const surface = new Surface(grid, TURBO_VISION);
        const width = surface.label(
            0,
            0,
            "E~x~it",
            surface.style("menu"),
            surface.style("menuHotkey"),
        );
        expect(width).toBe(4);
        expect(grid.toString()).toBe("Exit");
        expect(grid.get(0, 1)?.style).toBe(surface.style("menuHotkey"));
        expect(grid.get(0, 1)?.style.underline).toBe(true);
    });

    it("casts shadows: on cells, their own characters darkened; through, what's behind", () => {
        const grid = new CellGrid(4, 1, CLEAR);
        const surface = new Surface(grid, TURBO_VISION);
        surface.text(0, 0, "ab", surface.style("menu"));
        surface.shadow({ x: 1, y: 0, width: 2, height: 1 });
        expect(grid.get(0, 1)).toEqual({ char: "b", style: surface.style("shadow") });
        expect(grid.get(0, 2)?.style.through).toBe("shade");
        expect(grid.get(0, 0)?.style).toBe(surface.style("menu"));
    });
});
