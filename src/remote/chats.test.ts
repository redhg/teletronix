import { describe, expect, it } from "vitest";
import { RelayCore } from "../../relay/core.ts";
import { type ChatLine, parseProgram, type Reach } from "../engine/index.ts";
import { latestLines, relayResponder, replyFrom } from "./chat-responder.ts";
import { type GmChats, receiveChat, rejectInChat } from "./gm-chats.ts";
import type { ActionRejected, ChatMessage } from "./protocol.ts";
import { addRejection, clearPlace, placeOf } from "./rejections.ts";

function setup(reach: Reach = "here") {
    const sent: ChatMessage[] = [];
    const state = { reach, now: 0 };
    const responder = relayResponder({
        player: "p1",
        send: (message) => sent.push(message),
        reach: () => state.reach,
        now: () => state.now,
    });
    return { sent, state, responder };
}

describe("a chat's messages to whoever answers", () => {
    it("say where it's got to, what's said (by its id), and that it's left", () => {
        const { sent, responder } = setup();
        const incomplete = [{ message: "m", seq: 3 }];
        responder.open({ chat: "sysop", lines: [], incomplete, last: "m" });
        responder.say("sysop", { id: "l1", text: "hi" });
        responder.close("sysop");
        expect(sent).toEqual([
            {
                type: "chat-open",
                id: expect.any(String),
                player: "p1",
                chat: "sysop",
                lines: [],
                incomplete,
                last: "m",
            },
            { type: "chat-say", id: "l1", player: "p1", chat: "sysop", text: "hi" },
            { type: "chat-close", id: expect.any(String), player: "p1", chat: "sysop" },
        ]);
    });

    it("send again what may not have been heard, with the same ids", () => {
        const { sent, state, responder } = setup();
        responder.say("sysop", { id: "old", text: "long ago" });
        state.now = 100_000;
        responder.say("sysop", { id: "recent", text: "as it dropped" });
        state.reach = "unreachable";
        responder.say("sysop", { id: "unheard", text: "in the dark" });
        // however long it takes
        state.now = 500_000;
        sent.length = 0;
        responder.resend();
        expect(sent.map(({ id }) => id)).toEqual(["unheard"]);
        // not heard yet: again, and then it has been
        state.reach = "here";
        responder.resend();
        state.now += 100_000;
        responder.resend();
        expect(sent.map(({ id }) => id)).toEqual(["unheard", "unheard"]);
    });

    it("send again what was said just before a drop", () => {
        const { sent, state, responder } = setup();
        responder.say("sysop", { id: "a", text: "A" });
        state.now = 5000;
        responder.resend();
        expect(sent.map(({ id }) => id)).toEqual(["a", "a"]);
        responder.close("sysop");
        sent.length = 0;
        responder.resend();
        expect(sent).toEqual([]);
    });

    it("carry only as much of a transcript as fits", () => {
        const line = (id: number, text: string): ChatLine => ({
            id: String(id),
            speaker: "A",
            text,
        });
        const lines = Array.from({ length: 100 }, (_, i) => line(i, "x".repeat(100)));
        const kept = latestLines(lines, 2000);
        expect(kept.at(-1)?.id).toBe("99");
        expect(kept.length).toBeGreaterThan(5);
        expect(JSON.stringify(kept).length).toBeLessThanOrEqual(2000);
        const [only] = latestLines([line(1, `${"\u0001".repeat(5000)}END`)], 2000);
        expect(only?.text.endsWith("END")).toBe(true);
        expect(JSON.stringify([only]).length).toBeLessThanOrEqual(2000);
        expect(latestLines([])).toEqual([]);
    });
});

const parsed = parseProgram({
    config: { name: "T", variables: { credits: 0, alarm: false } },
    screens: { home: { content: ["HOME"] } },
});
if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
const { program } = parsed;

describe("a reply's pieces", () => {
    const piece = { message: "m", seq: 0, speaker: "HEN", text: "hi", done: true };

    it("are read, with the actions the program can do, in order, and why not the others", () => {
        expect(replyFrom(program, piece)).toEqual({
            piece: { ...piece, actions: [] },
            rejected: [],
        });
        const actions = [
            { set: { credits: 1 } },
            { set: { nobody: 1 } },
            { set: { alarm: { add: 1 } } },
            { screen: "home" },
            { nonsense: true },
        ];
        const read = replyFrom(program, { ...piece, actions });
        expect(read?.piece.actions).toEqual([
            [{ set: [{ variable: "credits", value: 1 }] }],
            [{ screen: "home" }],
        ]);
        expect(read?.rejected).toEqual([
            {
                index: 1,
                reasons: ['Unknown variable "nobody" (declare it in config.variables)'],
            },
            {
                index: 2,
                reasons: ['"alarm" is true or false; only numbers can be added to'],
            },
            { index: 4, reasons: expect.arrayContaining([expect.stringContaining("nonsense")]) },
        ]);
    });

    it("aren't taken malformed", () => {
        for (const wrong of [
            { seq: -1 },
            { seq: 0.5 },
            { seq: undefined },
            { message: "" },
            { text: 5 },
            { done: undefined },
            { speaker: null },
        ]) {
            expect(replyFrom(program, { ...piece, ...wrong })).toBeNull();
        }
    });
});

describe("chats through the relay", () => {
    it("pass to the GM, and the GM's replies to that player alone", () => {
        const relay = new RelayCore();
        const connect = () => {
            const got: { data?: unknown }[] = [];
            const handler = relay.accept(
                { send: (text) => got.push(JSON.parse(text)), close: () => {} },
                "10.0.0.1",
            );
            return {
                say: (message: object) => handler.receive(JSON.stringify(message)),
                data: () => got.flatMap((message) => ("data" in message ? [message.data] : [])),
            };
        };
        const gm = connect();
        gm.say({ relay: "open", code: "BCDF-1234", secret: "a1b2c3d4e5f6g7h8i9j0k1l2m3" });
        const [one, two] = [connect(), connect()];
        one.say({ relay: "join", code: "BCDF-1234", player: "p1" });
        two.say({ relay: "join", code: "BCDF-1234", player: "p2" });
        const said = { type: "chat-say", id: "l1", player: "p1", chat: "sysop", text: "hi" };
        one.say({ data: said });
        expect(gm.data()).toEqual([said]);
        const reply = { type: "chat-reply", id: "r", to: "p1", chat: "sysop", message: "m" };
        gm.say({ data: reply, to: "p1" });
        expect(one.data()).toEqual([reply]);
        expect(two.data()).toEqual([]);
    });
});

describe("the GM's side of the chats", () => {
    const base = { player: "p1", chat: "sysop" };
    const open = (lines: ChatLine[] = []): ChatMessage => ({
        ...base,
        type: "chat-open",
        id: "o",
        lines,
        incomplete: [],
        last: null,
    });
    const say = (id: string, text: string): ChatMessage => ({
        ...base,
        type: "chat-say",
        id,
        text,
    });
    const chatAfter = (...messages: ChatMessage[]) =>
        messages.reduce<GmChats>(receiveChat, new Map()).get("p1/sysop");

    it("keeps each line once, however often it comes", () => {
        const line = { id: "a", speaker: null, text: "A" };
        expect(chatAfter(open(), say("a", "A"), say("a", "A"))?.lines).toEqual([line]);
        // (a panel that's been reloaded catches up, then gets it again)
        expect(chatAfter(open([line]), say("a", "A"))?.lines).toEqual([line]);
    });

    it("is left, and opened again afresh", () => {
        const close: ChatMessage = { ...base, type: "chat-close", id: "c" };
        expect(chatAfter(open(), say("a", "A"), close)).toMatchObject({
            status: "left",
            unread: false,
        });
        expect(chatAfter(open(), say("a", "A"), close, open())).toMatchObject({
            status: "open",
            lines: [],
            unread: true,
        });
    });

    it("notes a reply's rejected actions by the reply, once, until the chat starts afresh", () => {
        const rejection: ActionRejected = {
            type: "action-rejected",
            id: "r1",
            player: "p1",
            of: "sent",
            reply: { chat: "sysop", message: "m1", seq: 0 },
            rejected: [{ index: 1, reasons: ["NO"] }],
        };
        const opened = receiveChat(new Map(), open());
        const noted = rejectInChat(rejectInChat(opened, rejection), rejection);
        expect(noted.get("p1/sysop")?.rejected).toEqual([
            { id: "r1", message: "m1", reasons: ["NO"] },
        ]);
        // (a catch-up keeps it)
        expect(receiveChat(noted, open()).get("p1/sysop")?.rejected).toHaveLength(1);
        const left = receiveChat(noted, { ...base, type: "chat-close", id: "c" });
        expect(receiveChat(left, open()).get("p1/sysop")?.rejected).toEqual([]);
    });
});

describe("the panel's rejected actions", () => {
    it("are kept by the control they came from, until it's used again", () => {
        expect(placeOf({ set: { credits: 1 } })).toEqual({ kind: "variable", name: "credits" });
        expect(placeOf({ stopTimer: "clock" })).toEqual({ kind: "timer", name: "clock" });
        expect(placeOf({ dialog: "help" })).toEqual({ kind: "dialog", name: "help" });
        expect(placeOf({ screen: "home" })).toEqual({ kind: "screen", name: "home" });
        expect(placeOf({ back: true })).toBeNull();

        const credits = { kind: "variable", name: "credits" } as const;
        const rejection: ActionRejected = {
            type: "action-rejected",
            id: "r1",
            player: "p1",
            of: "sent",
            rejected: [{ index: 0, reasons: ["NO"] }],
        };
        const once = addRejection([], rejection, credits);
        expect(once).toEqual([{ id: "r1", player: "p1", place: credits, reasons: ["NO"] }]);
        expect(addRejection(once, rejection, credits)).toBe(once);
        expect(clearPlace(once, { kind: "variable", name: "alarm" })).toBe(once);
        expect(clearPlace(once, credits)).toEqual([]);
    });
});
