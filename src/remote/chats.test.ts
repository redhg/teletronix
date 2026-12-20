import { describe, expect, it } from "vitest";
import { RelayCore } from "../../relay/core.ts";
import type { ChatLine, Reach } from "../engine/index.ts";
import { latestLines, relayResponder, replyFrom } from "./chat-responder.ts";
import { type GmChats, receiveChat } from "./gm-chats.ts";
import type { ChatMessage } from "./protocol.ts";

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

describe("a reply's pieces", () => {
    const piece = { message: "m", seq: 0, speaker: "HEN", text: "hi", done: true };

    it("are read, with the actions that are valid", () => {
        expect(replyFrom(piece)).toEqual({ ...piece, actions: [] });
        const actions = [{ set: { a: 1 } }, { nonsense: true }, { screen: "x" }];
        expect(replyFrom({ ...piece, actions })?.actions).toHaveLength(2);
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
            expect(replyFrom({ ...piece, ...wrong })).toBeNull();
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
});
