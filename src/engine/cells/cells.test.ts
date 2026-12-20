import { describe, expect, it } from "vitest";
import { CellGrid, type CellStyle, CLEAR, contrast, PLAIN, SHADE } from "./cells.ts";

const YELLOW_ON_BLUE: CellStyle = { fg: 14, bg: 1, blink: false };

const write = (grid: CellGrid, row: number, column: number, text: string, style = PLAIN) => {
    for (const [i, char] of Array.from(text).entries()) grid.put(row, column + i, char, style);
};

describe("a grid of cells", () => {
    it("grows down to what's drawn, unless it has a set number of rows", () => {
        const growing = new CellGrid(10);
        write(growing, 30, 0, "far");
        expect(growing.rows).toBe(31);

        const screen = new CellGrid(80, 25);
        expect(screen.rows).toBe(25);
        write(screen, 30, 0, "far");
        write(screen, 24, 0, "last");
        expect(screen.rows).toBe(25);
        expect(screen.toString().split("\n").at(-1)).toBe("last");
    });

    it("changes size, emptied", () => {
        const screen = new CellGrid(4, 2);
        write(screen, 0, 0, "abcd");
        screen.resize(6, 3);
        expect([screen.columns, screen.rows]).toEqual([6, 3]);
        expect(screen.toString()).toBe("\n\n");
        write(screen, 2, 0, "abcdefgh");
        expect(screen.toString().split("\n").at(-1)).toBe("abcdef");
        screen.resize(2);
        expect([screen.columns, screen.rows]).toEqual([2, 3]);
    });

    it("reads back what's drawn, and nothing outside it", () => {
        const grid = new CellGrid(4, 2);
        grid.put(1, 2, "╬", YELLOW_ON_BLUE);
        expect(grid.get(1, 2)).toEqual({ char: "╬", style: YELLOW_ON_BLUE });
        expect(grid.get(0, 0)).toEqual({ char: " ", style: PLAIN });
        expect(grid.get(2, 0)).toBeUndefined();
        expect(grid.get(0, 4)).toBeUndefined();
        expect(grid.get(0, -1)).toBeUndefined();
    });

    it("starts blank as it's told: clear, for a grid drawn over something", () => {
        const grid = new CellGrid(3, 1, CLEAR);
        expect(grid.runs(0)).toEqual([
            { text: "   ", fg: 7, bg: 0, blink: false, through: "clear" },
        ]);
        grid.clear();
        expect(grid.rows).toBe(1);
        expect(grid.get(0, 1)?.style).toBe(CLEAR);
    });

    it("runs cells seen through apart from those drawn, and without their characters", () => {
        const grid = new CellGrid(8, 1, CLEAR);
        write(grid, 0, 2, "OK", YELLOW_ON_BLUE);
        grid.put(0, 4, "x", SHADE);
        grid.put(0, 5, "y", SHADE);
        expect(grid.runs(0)).toEqual([
            { text: "  ", fg: 7, bg: 0, blink: false, through: "clear" },
            { text: "OK", fg: 14, bg: 1, blink: false },
            { text: "  ", fg: 7, bg: 0, blink: false, through: "shade" },
            { text: "  ", fg: 7, bg: 0, blink: false, through: "clear" },
        ]);
    });

    describe("copying another", () => {
        it("says which rows changed, and only those", () => {
            const front = new CellGrid(10, 3);
            const back = new CellGrid(10, 3);
            write(back, 1, 0, "hello");
            expect(front.copy(back)).toEqual([1]);
            expect(front.toString()).toBe("\nhello\n");
            // the same again: nothing
            expect(front.copy(back)).toEqual([]);
            // a color alone is a change; an equal style that's another object isn't
            back.put(1, 0, "h", YELLOW_ON_BLUE);
            back.put(2, 0, " ", { ...PLAIN });
            expect(front.copy(back)).toEqual([1]);
            expect(front.get(1, 0)?.style).toEqual(YELLOW_ON_BLUE);
        });

        it("blanks a set number of rows the other doesn't have", () => {
            const front = new CellGrid(5, 2);
            write(front, 1, 0, "old");
            expect(front.copy(new CellGrid(5))).toEqual([1]);
            expect(front.rows).toBe(2);
            expect(front.toString()).toBe("\n");
        });

        it("grows and shrinks to the other, without a set number", () => {
            const front = new CellGrid(5);
            const back = new CellGrid(5);
            write(back, 2, 0, "abc");
            expect(front.copy(back)).toEqual([0, 1, 2]);
            expect(front.rows).toBe(3);
            expect(front.copy(new CellGrid(5))).toEqual([0, 1, 2]);
            expect(front.rows).toBe(0);
        });

        it("only from a grid as wide", () => {
            expect(() => new CellGrid(5).copy(new CellGrid(6))).toThrow();
        });
    });
});

describe("the PC's colors", () => {
    it("contrast as WCAG measures it", () => {
        expect(contrast(0, 15)).toBeCloseTo(21);
        expect(contrast(15, 0)).toBeCloseTo(21);
        expect(contrast(7, 7)).toBe(1);
        // black on gray, and red on gray (too little for text)
        expect(contrast(0, 7)).toBeCloseTo(9.04, 1);
        expect(contrast(4, 7)).toBeCloseTo(3.34, 1);
    });
});

describe("underlined cells", () => {
    it("run apart from the rest", () => {
        const grid = new CellGrid(4, 1);
        grid.put(0, 1, "x", { ...PLAIN, underline: true });
        grid.put(0, 2, "y", PLAIN);
        expect(grid.runs(0).map((run) => [run.text, run.underline ?? false])).toEqual([
            [" ", false],
            ["x", true],
            ["y ", false],
        ]);
        const other = new CellGrid(4, 1);
        expect(other.copy(grid)).toEqual([0]);
        grid.put(0, 1, "x", PLAIN);
        expect(other.copy(grid)).toEqual([0]);
    });
});
