import { describe, expect, it } from "vitest";
import { parseAction, parseProgram } from "./program.ts";

const file = (action?: object) => ({
    config: {
        name: "T",
        start: "home",
        variables: { credits: 0, alarm: false, handle: "GUEST" },
        timers: { clock: { from: 10 } },
    },
    screens: {
        home: { content: action ? [{ type: "link", text: "GO", action }] : ["HOME"] },
        away: { content: ["AWAY"] },
    },
    dialogs: { help: { type: "alert", content: "HELP" } },
});

const parsed = parseProgram(file());
if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
const { program } = parsed;

const reasons = (action: unknown) => {
    const result = parseAction(program, action);
    return result.ok ? [] : result.reasons;
};

describe("an action from outside the program", () => {
    it("is taken when it keeps to what the program declares", () => {
        for (const action of [
            { set: { credits: 5, alarm: true, handle: "RIPLEY" } },
            { set: { credits: { add: -10 } } },
            { set: { credits: { random: [1, 6] } } },
            { set: { handle: { pick: ["A", "B"] } } },
            { screen: "away" },
            { dialog: "help", set: { alarm: true } },
            { startTimer: "clock" },
            { back: true },
            [{ if: { clock: { atMost: 5 } }, screen: "away" }, { restart: true }],
        ]) {
            expect(reasons(action)).toEqual([]);
        }
    });

    it("isn't for variables the program hasn't declared", () => {
        const unknown = 'Unknown variable "ghost" (declare it in config.variables)';
        expect(reasons({ set: { ghost: 1 } })).toEqual([unknown]);
        expect(reasons({ set: { ghost: { add: 1 } } })).toEqual([unknown]);
        expect(reasons({ if: { ghost: true }, screen: "away" })).toEqual([unknown]);
        // (a timer isn't a variable to set)
        expect(reasons({ set: { clock: 5 } })).toHaveLength(1);
        // one bad case, or one bad name, and none of it's taken
        expect(reasons([{ if: { alarm: true }, screen: "away" }, { set: { ghost: 1 } }])).toEqual([
            unknown,
        ]);
        expect(reasons({ set: { credits: 1, ghost: 1 } })).toEqual([unknown]);
    });

    it("isn't for values of the wrong type", () => {
        expect(reasons({ set: { credits: "5" } })).toEqual([
            '"credits" is a number, so it can\'t be set to "5"',
        ]);
        expect(reasons({ set: { alarm: 1 } })).toEqual([
            '"alarm" is true or false, so it can\'t be set to 1',
        ]);
        expect(reasons({ set: { handle: { add: 1 } } })).toEqual([
            '"handle" is text; only numbers can be added to',
        ]);
        expect(reasons({ set: { alarm: { random: [1, 2] } } })).toHaveLength(1);
        expect(reasons({ set: { credits: { pick: [1, "two"] } } })).toHaveLength(1);
    });

    it("isn't when it's malformed, and says how", () => {
        expect(reasons({ nonsense: true }).join()).toContain("nonsense");
        expect(reasons({ set: { credits: { add: "lots" } } }).join()).toContain("set.credits");
        expect(reasons(undefined)).not.toEqual([]);
        expect(reasons("home")).not.toEqual([]);
    });

    it("is held to just what the program's own are, in the same words", () => {
        for (const action of [
            { set: { ghost: 1 } },
            { set: { handle: { add: 1 } } },
            { screen: "nowhere" },
            { dialog: "nothing" },
            { stopTimer: "stopwatch" },
            { sound: "silence" },
            { screen: "away", frame: "window" },
            { view: { src: "a.mp4", onEnd: { set: { ghost: 1 } } } },
        ]) {
            const loaded = parseProgram(file(action));
            expect(loaded.ok).toBe(false);
            expect(reasons(action)).toEqual(
                loaded.ok ? null : loaded.errors.map(({ message }) => message),
            );
        }
    });
});
