import { describe, expect, it } from "vitest";
import { readAns } from "../../engine/cells/ans.ts";
import { createTestTerminal, deferred, settle } from "../../engine/runtime/test-helpers.ts";

const ART = readAns(new Uint8Array(240).fill(65));
const run = (reveal: object | undefined, instant = false) => {
    const { terminal, ticker } = createTestTerminal(
        {
            config: { name: "Test", start: "home" },
            screens: {
                home: {
                    ...(reveal ? { reveal: reveal as { type: "baud" } } : {}),
                    content: [{ type: "ansi", src: "data/a.ans", alt: "Art" }, "after"],
                },
            },
        },
        { load: (e) => (e.type === "ansi" ? Promise.resolve(ART) : undefined), instant },
    );
    terminal.start();
    const states = () => terminal.getSnapshot().screen?.states;
    return { terminal, ticker, states };
};

describe("ansi art", () => {
    it("paints in at the modem's speed, then the screen carries on", async () => {
        const { ticker, states, terminal } = run({ type: "baud", rate: 2400 });
        expect(states()).toEqual(["unloaded", "ready"]);
        await settle();
        const seen: number[] = [];
        terminal.getSnapshot().screen?.run.subscribeProgress(0, (p) => seen.push(p));
        // 240 bytes at 240 a second
        ticker.advance(500);
        expect(seen.at(-1)).toBeCloseTo(0.5);
        expect(states()?.[0]).toBe("active");
        ticker.advance(510);
        expect(states()).toEqual(["done", "active"]);
        // text arrives at the same speed: 5 characters in about 21ms
        ticker.advance(20);
        expect(states()).toEqual(["done", "done"]);
    });

    it("paints faster on a screen that types", async () => {
        const { ticker, states } = run(undefined);
        await settle();
        ticker.advance(260);
        expect(states()?.[0]).toBe("done");
    });

    it("shows at once when the screen does, or with reduced motion", async () => {
        for (const [reveal, instant] of [
            [{ type: "instant" }, false],
            [{ type: "baud" }, true],
        ] as const) {
            const { states } = run(reveal, instant);
            await settle();
            expect(states()).toEqual(["done", "done"]);
        }
    });

    it("lets the screen go on if it can't be loaded", async () => {
        const { promise, reject } = deferred();
        const { terminal } = createTestTerminal(
            {
                config: { name: "Test", start: "home", reveal: "baud" },
                screens: { home: { content: [{ type: "ansi", src: "data/a.ans", alt: "Art" }] } },
            },
            { load: () => promise },
        );
        terminal.start();
        reject();
        await settle();
        expect(terminal.getSnapshot().screen?.states).toEqual(["done"]);
    });
});
