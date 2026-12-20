import { describe, expect, it, vi } from "vitest";
import type { TeletronixFile } from "../schema/program.ts";
import { parseProgram } from "../schema/program.ts";
import {
    type ChatOpening,
    type ChatReply,
    type ChatResponder,
    GONE_GRACE,
    REPLY_TIMEOUT,
    type Reach,
} from "./chats.ts";
import { createTestTerminal } from "./test-helpers.ts";

type ChatOptions = Record<string, unknown>;

const program = (chat: ChatOptions = {}, save = false): TeletronixFile =>
    ({
        config: {
            name: "T",
            start: "home",
            reveal: "instant",
            variables: { a: 0, log: "" },
            ...(save ? { save } : {}),
        },
        screens: {
            home: {
                content: [{ type: "chat", name: "sysop", reveal: "instant", ...chat }],
            },
            away: { content: ["AWAY"] },
            over: { content: ["NO CARRIER"] },
        },
    }) as TeletronixFile;

/** A responder that's whatever the test says, and what it's been told. */
function responder(reach: Reach = "here") {
    const state = {
        reach,
        opened: [] as ChatOpening[],
        said: [] as { id: string; text: string }[],
        closed: [] as string[],
    };
    const it: ChatResponder = {
        reach: () => state.reach,
        open: (opening) => state.opened.push(opening),
        say: (_chat, line) => state.said.push(line),
        close: (chat) => state.closed.push(chat),
    };
    return Object.assign(state, { it });
}

function setup(chat: ChatOptions = {}, reach: Reach = "here", saved?: unknown) {
    const { terminal, ticker } = createTestTerminal(program(chat, saved !== undefined));
    if (saved) terminal.restoreState(saved);
    const gm = responder(reach);
    terminal.chats.setResponder(gm.it);
    terminal.start();
    const open = terminal.chats.get("sysop");
    if (!open) throw new Error("no chat");
    const lines = () => open.getSnapshot().lines.map(({ speaker, text }) => [speaker, text]);
    const arriving = () =>
        open
            .getSnapshot()
            .current?.frame.map(({ text }) => text)
            .join("") ?? null;
    const reply = (text: string, more: Partial<ChatReply> = {}) =>
        terminal.chats.receive("sysop", {
            message: "m1",
            seq: 0,
            speaker: "HEN",
            text,
            done: true,
            actions: [],
            ...more,
        });
    return { terminal, ticker, gm, chat: open, lines, arriving, reply };
}

describe("a chat", () => {
    it("opens with its screen, sends what's said, and shows replies", () => {
        const { terminal, gm, lines, reply } = setup();
        expect(gm.opened).toEqual([{ chat: "sysop", lines: [], incomplete: [], last: null }]);
        terminal.chats.say("sysop", "hello?");
        expect(gm.said.map(({ text }) => text)).toEqual(["hello?"]);
        reply("who's this?");
        expect(lines()).toEqual([
            [null, "hello?"],
            ["HEN", "who's this?"],
        ]);
        terminal.dispatch([{ screen: "away" }]);
        expect(gm.closed).toEqual(["sysop"]);
        // and starts afresh next time
        terminal.dispatch([{ screen: "home" }]);
        expect(terminal.chats.get("sysop")?.getSnapshot().lines).toEqual([]);
    });

    it("reveals replies over a modem unless told otherwise, whatever the screen's reveal", () => {
        const { ticker, lines, arriving, reply } = setup({ reveal: undefined });
        // 2400 baud: 240 characters a second
        reply("x".repeat(240));
        ticker.advance(500, 10);
        expect(arriving()?.length).toBeGreaterThan(100);
        expect(arriving()?.length).toBeLessThan(140);
        expect(lines()).toEqual([]);
        ticker.advance(600, 10);
        expect(lines()).toHaveLength(1);
        expect(ticker.active).toBe(false);
    });

    it("glitches a reply in once all of it has arrived", () => {
        const { ticker, lines, arriving, reply } = setup({
            reveal: { type: "glitch", duration: 100 },
        });
        reply("HALF ", { done: false });
        ticker.advance(1000, 10);
        expect(arriving()).toBe("");
        reply("WHOLE", { seq: 1 });
        ticker.advance(50);
        expect(arriving()).not.toBeNull();
        ticker.advance(100);
        expect(lines()).toEqual([["HEN", "HALF WHOLE"]]);
    });

    it("puts pieces in order, and drops repeats", () => {
        const { lines, arriving, reply } = setup();
        reply("one ", { done: false });
        reply("three", { seq: 2 });
        expect(arriving()).toBe("one ");
        reply("one ", { done: false });
        reply("three", { seq: 2 });
        reply("two ", { seq: 1, done: false });
        expect(lines()).toEqual([["HEN", "one two three"]]);
        // (a stray one, once it's over)
        reply("again");
        expect(lines()).toHaveLength(1);
    });

    it("closes an unfinished reply after a while without more, dropping what's after a gap", () => {
        const { terminal, ticker, lines, arriving, reply } = setup();
        reply("kept", {
            done: false,
            actions: [[{ set: [{ variable: "a", value: 1 }] }]] as never,
        });
        ticker.advance(REPLY_TIMEOUT - 1000);
        // (each piece starts the wait again)
        reply(" lost", {
            seq: 2,
            actions: [[{ set: [{ variable: "a", value: 2 }] }]] as never,
        });
        ticker.advance(REPLY_TIMEOUT - 1000);
        expect(arriving()).toBe("kept");
        ticker.advance(1000);
        expect(lines()).toEqual([["HEN", "kept"]]);
        expect(terminal.variable("a")).toBe(1);
        reply(" late", { seq: 1 });
        expect(lines()).toEqual([["HEN", "kept"]]);
        expect(ticker.active).toBe(false);
    });

    it("closes it soon after the responder goes, but waits out the player's own drop", () => {
        const gone = setup();
        gone.reply("cut", { done: false });
        gone.gm.reach = "gone";
        gone.terminal.chats.reachChanged();
        gone.ticker.advance(GONE_GRACE - 1);
        expect(gone.lines()).toEqual([]);
        gone.ticker.advance(1);
        expect(gone.lines()).toEqual([["HEN", "cut"]]);

        const dropped = setup();
        dropped.reply("on ", { done: false });
        dropped.gm.reach = "unreachable";
        dropped.terminal.chats.reachChanged();
        dropped.ticker.advance(REPLY_TIMEOUT - 1000);
        dropped.gm.reach = "here";
        dropped.terminal.chats.catchUp();
        // where to carry on from
        expect(dropped.gm.opened.at(-1)).toMatchObject({
            incomplete: [{ message: "m1", seq: 1 }],
            last: "m1",
            lines: [{ speaker: "HEN", text: "on " }],
        });
        dropped.ticker.advance(REPLY_TIMEOUT - 1000);
        dropped.reply("it goes", { seq: 1 });
        expect(dropped.lines()).toEqual([["HEN", "on it goes"]]);
    });

    it("sends what's said during a reply at once, and shows it after the reply", () => {
        const { terminal, gm, lines, arriving, reply } = setup();
        reply("well, ", { done: false });
        // (another reply's already waiting)
        reply("SECOND", { message: "m2" });
        terminal.chats.say("sysop", "wait");
        terminal.chats.say("sysop", "hold on");
        expect(gm.said.map(({ text }) => text)).toEqual(["wait", "hold on"]);
        expect(lines()).toEqual([]);
        expect(arriving()).toBe("well, ");
        // a responder catching up hears of them too, last
        terminal.chats.catchUp();
        expect(gm.opened.at(-1)?.lines.map(({ text }) => text)).toEqual([
            "well, ",
            "SECOND",
            "wait",
            "hold on",
        ]);
        reply("as I said", { seq: 1 });
        expect(lines()).toEqual([
            ["HEN", "well, as I said"],
            [null, "wait"],
            [null, "hold on"],
            ["HEN", "SECOND"],
        ]);
    });

    it("runs actions in order, once the text before them is out", () => {
        const { terminal, ticker, lines, reply } = setup({ reveal: { type: "baud", rate: 1000 } });
        // (10 ms a character)
        const set = (value: number) => [{ set: [{ variable: "a", value }] }] as never;
        reply("0123456789", { done: false, actions: [set(1), set(2)] });
        reply("0123456789", { seq: 1, actions: [set(3)] });
        ticker.advance(90, 10);
        expect(terminal.variable("a")).toBe(0);
        ticker.advance(20, 10);
        expect(terminal.variable("a")).toBe(2);
        ticker.advance(100, 10);
        expect(terminal.variable("a")).toBe(3);
        // one of only actions leaves no line; one the program can't do does nothing
        reply("", { message: "m2", actions: [set(4), [{ screen: "nowhere" }] as never, set(5)] });
        expect(terminal.variable("a")).toBe(5);
        expect(lines()).toHaveLength(1);
        reply("", { message: "m3", actions: [[{ screen: "away" }], set(6)] as never });
        expect(terminal.getSnapshot().screen?.run.screen.id).toBe("away");
        expect(terminal.variable("a")).toBe(5);
    });

    it("ends once what's been said is out, then runs onEnd", () => {
        const { terminal, ticker, gm, chat, lines, reply } = setup({
            reveal: { type: "baud", rate: 1000 },
            onEnd: { screen: "over" },
        });
        reply("goodbye", { done: false });
        terminal.chats.say("sysop", "no wait");
        terminal.chats.end("sysop");
        expect(chat.getSnapshot().ended).toBe(true);
        terminal.chats.say("sysop", "too late");
        expect(gm.said).toHaveLength(1);
        ticker.advance(50, 10);
        expect(terminal.getSnapshot().screen?.run.screen.id).toBe("home");
        ticker.advance(50, 10);
        expect(lines()).toEqual([
            ["HEN", "goodbye"],
            [null, "no wait"],
        ]);
        expect(terminal.getSnapshot().screen?.run.screen.id).toBe("over");
    });

    it("says nobody answers, when nobody's there", () => {
        const { terminal, ticker, gm, lines } = setup({ wait: 2000, noAnswer: "NOPE" }, "gone");
        ticker.advance(1999);
        expect(lines()).toEqual([]);
        ticker.advance(1);
        expect(lines()).toEqual([[null, "NOPE"]]);
        expect(ticker.active).toBe(false);
        terminal.chats.say("sysop", "hello?");
        ticker.advance(2000);
        expect(lines().map(([, text]) => text)).toEqual(["NOPE", "hello?", "NOPE"]);
        // somebody comes: the notices aren't part of what was said
        gm.reach = "here";
        terminal.chats.catchUp();
        expect(gm.opened.at(-1)?.lines.map(({ text }) => text)).toEqual(["hello?"]);
        terminal.chats.say("sysop", "ah");
        ticker.advance(5000);
        expect(lines()).toHaveLength(4);
    });

    it("doesn't say so after a reply, if somebody's back by then", () => {
        const { terminal, ticker, gm, lines, reply } = setup({ wait: 1000 });
        reply("hang ", { done: false });
        gm.reach = "unreachable";
        terminal.chats.say("sysop", "hello?");
        ticker.advance(2000);
        gm.reach = "here";
        terminal.chats.catchUp();
        reply("on", { seq: 1 });
        expect(lines()).toEqual([
            ["HEN", "hang on"],
            [null, "hello?"],
        ]);
    });

    it("says so without any responder at all", () => {
        const { terminal, ticker } = createTestTerminal(program());
        terminal.start();
        ticker.advance(5000);
        expect(terminal.chats.get("sysop")?.getSnapshot().lines[0]?.text).toBe("No answer.");
    });

    it("stands still while the program's paused", () => {
        vi.useFakeTimers();
        const { terminal, ticker, lines } = setup({ wait: 1000 }, "gone");
        terminal.pause();
        ticker.advance(5000);
        expect(lines()).toEqual([]);
        terminal.resume();
        ticker.advance(1000);
        expect(lines()).toHaveLength(1);
        vi.useRealTimers();
    });

    it("finishes the text so far at a skip", () => {
        const { terminal, arriving, reply } = setup({ reveal: "teletype" });
        reply("so far", { done: false });
        terminal.skip();
        expect(arriving()).toBe("so far");
    });

    it("carries on from saved progress, closing a reply that was still arriving", () => {
        const before = setup();
        before.terminal.chats.say("sysop", "hi");
        before.reply("half", { done: false });
        const saved = JSON.parse(JSON.stringify(before.terminal.saveState()));
        const after = setup({}, "here", saved);
        expect(after.lines()).toEqual([
            [null, "hi"],
            ["HEN", "half"],
        ]);
        expect(after.gm.opened.at(-1)).toMatchObject({ incomplete: [], last: "m1" });
        after.reply(" more", { seq: 1 });
        expect(after.lines()).toHaveLength(2);
        // leaving clears it, saved or not
        after.terminal.dispatch([{ screen: "away" }]);
        expect(after.terminal.saveState().memory).toEqual({});
    });
});

describe("a chat's schema", () => {
    it("needs a name of its own", () => {
        const file = program();
        const home = file.screens.home as { content: unknown[] };
        home.content.push({ type: "chat", name: "sysop" });
        const result = parseProgram(file);
        expect(result.ok ? [] : result.errors).toEqual([
            {
                path: "screens.home.content[1].name",
                message: 'Another chat is named "sysop" already',
            },
        ]);
    });

    it("checks its actions", () => {
        const result = parseProgram(program({ onEnd: { screen: "gone" } }));
        expect(result.ok ? [] : result.errors.map(({ message }) => message)).toEqual([
            'Unknown screen "gone"',
        ]);
    });
});
