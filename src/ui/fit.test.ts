import { describe, expect, it } from "vitest";
import { type Fit, fitColumns } from "./fit.ts";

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
