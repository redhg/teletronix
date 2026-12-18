import { describe, expect, it } from "vitest";
import { AnsPlayer, readAns } from "./ans.ts";

const bytes = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));
const play = (text: string, columns = 80) => {
    const player = new AnsPlayer(readAns(bytes(text)), columns);
    player.playTo(Number.POSITIVE_INFINITY);
    return player.grid;
};

/** A description, as art programs write at the end of a file. */
const sauce = (columns: number, flags = 0) => {
    const record = new Uint8Array(128);
    record.set(bytes("SAUCE00"));
    record[94] = 1;
    record[95] = 1;
    record[96] = columns;
    record[105] = flags;
    return String.fromCharCode(...record);
};

describe("playing .ans art", () => {
    it("reads the PC's character set", () => {
        expect(play("\xc9\xcd\xbb \xb0\xb1\xb2\xdb \x01 ~\x7f\x80").toString()).toBe(
            "╔═╗ ░▒▓█ ☺ ~⌂Ç",
        );
    });

    it("colors cells, in the PC's order, and bright with bold", () => {
        const grid = play("\x1b[0;1;33;44mHI\x1b[0m!\x1b[31mR\x1b[7mV");
        expect(grid.runs(0).slice(0, 4)).toEqual([
            { text: "HI", fg: 14, bg: 1, blink: false },
            { text: "!", fg: 7, bg: 0, blink: false },
            { text: "R", fg: 4, bg: 0, blink: false },
            { text: "V", fg: 0, bg: 4, blink: false },
        ]);
    });

    it("moves the cursor, and wraps at the edge", () => {
        expect(play("\x1b[2;3HX\x1b[AY\x1b[3D^\x1b[sA\x1b[uB").toString()).toBe(" ^BY\n  X");
        expect(play("abcdef\r\ngh", 4).toString()).toBe("abcd\nef\ngh");
        // a full row, then a new line: only one line down
        expect(play("abcdef", 3).rows).toBe(2);
    });

    it("clears the screen", () => {
        expect(play("gone\r\n\x1b[2Jhere").toString()).toBe("here");
    });

    it("arrives a byte at a time, saying which rows changed", () => {
        const player = new AnsPlayer(readAns(bytes("ab\r\n\x1b[31mcd")));
        expect([...player.playTo(1)]).toEqual([0]);
        expect(player.grid.toString()).toBe("a");
        // (partway through a code, nothing more shows)
        player.playTo(6);
        expect(player.grid.toString()).toBe("ab");
        expect([...player.playTo(11)]).toEqual([1]);
        expect(player.grid.toString()).toBe("ab\ncd");
    });

    it("plays the same in pieces as all at once", () => {
        const text = "\x1b[1;35mone\x1b[5Ctwo\r\n\x1b[0;44m three \x1b[A\x1b[2D!\x1b[40m\x1b[3Bend";
        const pieces = new AnsPlayer(readAns(bytes(text)));
        for (let i = 0; i <= text.length; i++) pieces.playTo(i);
        const whole = play(text);
        expect(pieces.grid.toString()).toBe(whole.toString());
        for (let row = 0; row < whole.rows; row++) {
            expect(pieces.grid.runs(row)).toEqual(whole.runs(row));
        }
    });

    it("leaves out the description at the end, and takes its width and colors", () => {
        const art = readAns(bytes(`\x1b[5;41mX\x1a${sauce(40, 1)}`));
        expect(art.columns).toBe(40);
        const player = new AnsPlayer(art);
        player.playTo(1000);
        expect(player.grid.runs(0)[0]).toEqual({ text: "X", fg: 7, bg: 12, blink: false });
        expect(player.grid.columns).toBe(40);
        expect(play("\x1b[5mX").runs(0)[0]?.blink).toBe(true);
    });

    it("survives damage: rows far away, and codes cut short", () => {
        expect(play("\x1b[99999;1HX").rows).toBe(0);
        expect(play("ok\x1b[12;").toString()).toBe("ok");
        expect(play("").rows).toBe(0);
    });
});
