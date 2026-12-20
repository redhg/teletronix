import { describe, expect, it } from "vitest";
import { type Fit, fitCells, fitColumns } from "./fit.ts";

const VGA: Omit<Fit, "width" | "height" | "ratio"> = {
    columns: 80,
    advance: 9 / 16,
    pixelHeight: 16,
    lineSpacing: 1,
};

describe("fitting columns", () => {
    it("uses a whole multiple of a pixel font's size when that fills most of the width", () => {
        const fit = fitColumns({ ...VGA, width: 1600, height: 900, ratio: 1 });
        expect(fit).toEqual({ fontSize: 32, lineHeight: 32 });
    });

    it("otherwise makes characters whole screen pixels wide", () => {
        const fit = fitColumns({ ...VGA, width: 1280, height: 800, ratio: 1 });
        const cell = (fit?.fontSize ?? 0) * VGA.advance;
        expect(cell).toBeCloseTo(Math.round(cell));
        expect(80 * cell).toBeLessThanOrEqual(1280);
        expect(80 * cell).toBeGreaterThan(1100);
        expect(Number.isInteger(fit?.lineHeight)).toBe(true);
    });

    it("leaves 25 lines in a short, wide window", () => {
        const fit = fitColumns({ ...VGA, width: 3000, height: 600, ratio: 1 });
        expect(25 * (fit?.lineHeight ?? 999)).toBeLessThanOrEqual(600);
    });

    it("fits them all on a phone on its side, with fewer lines", () => {
        const fit = fitColumns({ ...VGA, width: 844, height: 390, ratio: 3 });
        expect(fit).toEqual({ fontSize: 16, lineHeight: 16 });
    });

    it("doesn't shrink text past reading on a phone", () => {
        expect(fitColumns({ ...VGA, width: 375, height: 700, ratio: 3 })).toBeNull();
    });
});

describe("fitting cells in a box", () => {
    const SCREEN = { columns: 80, rows: 25, pixelWidth: 9, pixelHeight: 16 };

    it("uses a whole multiple of the font's pixels when that fills most of the room", () => {
        expect(fitCells({ ...SCREEN, width: 1440, height: 900, ratio: 1 })).toEqual({
            width: 18,
            height: 32,
        });
        expect(fitCells({ ...SCREEN, width: 1440, height: 900, ratio: 2 })).toEqual({
            width: 36,
            height: 64,
        });
    });

    it("otherwise as big as fits, in whole screen pixels", () => {
        expect(fitCells({ ...SCREEN, width: 1300, height: 700, ratio: 1 })).toEqual({
            width: 15,
            height: 26,
        });
        // (crisp, a little smaller, when that's most of the room)
        expect(fitCells({ ...SCREEN, width: 1000, height: 700, ratio: 1 })).toEqual({
            width: 9,
            height: 16,
        });
    });

    it("is held to the height in a wide, short room", () => {
        const fit = fitCells({ ...SCREEN, width: 3000, height: 500, ratio: 1 });
        expect(25 * (fit?.height ?? 999)).toBeLessThanOrEqual(500);
        expect(80 * (fit?.width ?? 999)).toBeLessThanOrEqual(3000);
    });

    it("never spills out of the room", () => {
        for (const [width, height, ratio] of [
            [390, 780, 3],
            [800, 600, 1],
            [1280, 720, 1.5],
            [2560, 1440, 2],
        ] as const) {
            const fit = fitCells({ ...SCREEN, width, height, ratio });
            expect(80 * (fit?.width ?? 0)).toBeLessThanOrEqual(width * ratio);
            expect(25 * (fit?.height ?? 0)).toBeLessThanOrEqual(height * ratio);
        }
    });

    it("is never shorter than the smallest, and overflows the room for it", () => {
        const fit = fitCells({ ...SCREEN, width: 640, height: 360, ratio: 1, smallest: 24 });
        expect(fit?.height).toBeGreaterThanOrEqual(24);
        expect(25 * (fit?.height ?? 0)).toBeGreaterThan(360);
        // (it doesn't change a size that's already big enough)
        expect(fitCells({ ...SCREEN, width: 1440, height: 900, ratio: 1, smallest: 24 })).toEqual({
            width: 18,
            height: 32,
        });
        // in CSS pixels, on any screen
        const sharp = fitCells({ ...SCREEN, width: 640, height: 360, ratio: 2, smallest: 24 });
        expect((sharp?.height ?? 0) / 2).toBeGreaterThanOrEqual(24);
    });

    it("scales with a text size, past the room", () => {
        const usual = fitCells({ ...SCREEN, width: 1440, height: 900, ratio: 1 });
        const double = fitCells({ ...SCREEN, width: 1440, height: 900, ratio: 1, scale: 2 });
        expect(double?.width).toBe(2 * (usual?.width ?? 0));
        expect(double?.height).toBe(2 * (usual?.height ?? 0));
    });

    it("has nothing for no room", () => {
        expect(fitCells({ ...SCREEN, width: 0, height: 700, ratio: 1 })).toBeNull();
    });
});
