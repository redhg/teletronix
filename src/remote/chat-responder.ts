import {
    type Action,
    type ChatLine,
    type ChatReply,
    type ChatResponder,
    type Program,
    parseAction,
    type Reach,
} from "../engine/index.ts";
import { randomId } from "./codes.ts";
import type { ChatMessage, RejectedAction } from "./protocol.ts";

// The players' side of a chat with whoever's at the other end of the session (or of this
// browser's channel): a GM's panel, or anything that answers as one. The engine's chats
// (engine/runtime/chats.ts) don't know about any of this.

/** The most of a transcript a "chat-open" carries, in bytes (a message's limit is 64 KB). */
const MAX_LINES = 48 * 1024;
/** Lines said this lately (ms) when a connection drops may have been lost: they're sent again. */
const MAYBE_LOST = 60_000;
/** The most lines kept to send again. */
const MAX_KEPT = 100;

interface Sent {
    chat: string;
    id: string;
    text: string;
    at: number;
    /** Said while there was nobody to hear it */
    unheard: boolean;
}

export function relayResponder({
    player,
    send,
    reach,
    now = Date.now,
}: {
    /** This window's id */
    player: string;
    send: (message: ChatMessage) => void;
    reach: () => Reach;
    now?: () => number;
}): ChatResponder & {
    /** Sends what the player said that may not have been heard, as it was (with its ids). */
    resend(): void;
} {
    let sent: Sent[] = [];
    const say = ({ chat, id, text }: Sent) => send({ type: "chat-say", id, player, chat, text });
    return {
        reach,
        open: ({ chat, lines, incomplete, last }) =>
            send({
                type: "chat-open",
                id: randomId(),
                player,
                chat,
                lines: latestLines(lines),
                incomplete,
                last,
            }),
        say: (chat, { id, text }) => {
            const line = { chat, id, text, at: now(), unheard: reach() !== "here" };
            sent = [...sent, line].slice(-MAX_KEPT);
            say(line);
        },
        close: (chat) => {
            sent = sent.filter((line) => line.chat !== chat);
            send({ type: "chat-close", id: randomId(), player, chat });
        },
        resend: () => {
            const at = now();
            sent = sent.filter((line) => line.unheard || at - line.at < MAYBE_LOST);
            const heard = reach() === "here";
            for (const line of sent) {
                say(line);
                if (line.unheard && heard) {
                    line.unheard = false;
                    line.at = at;
                }
            }
        },
    };
}

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

/** As many of the latest lines as fit: if even the last doesn't, the end of it. */
export function latestLines(lines: ChatLine[], max = MAX_LINES): ChatLine[] {
    let size = 2;
    let from = lines.length;
    while (from > 0) {
        size += bytes(lines[from - 1]) + 1;
        if (size > max) break;
        from--;
    }
    const last = lines.at(-1);
    if (last && from === lines.length) {
        // (a character is six bytes at most, escaped in JSON)
        return [{ ...last, text: last.text.slice(-Math.floor(max / 8)) }];
    }
    return lines.slice(from);
}

/** Actions as sent, by the program's own rules: those to run, in order, and those not. */
export function readActions(
    program: Program,
    sent: unknown,
): { actions: Action[]; rejected: RejectedAction[] } {
    const actions: Action[] = [];
    const rejected: RejectedAction[] = [];
    (Array.isArray(sent) ? sent : []).forEach((input, index) => {
        const read = parseAction(program, input);
        if (read.ok) actions.push(read.action);
        else rejected.push({ index, reasons: read.reasons });
    });
    return { actions, rejected };
}

/**
 * A piece of a reply, from a "chat-reply" as received, with the actions the program can't do
 * left out (and told apart): null if it isn't one.
 */
export function replyFrom(
    program: Program,
    message: unknown,
): { piece: ChatReply; rejected: RejectedAction[] } | null {
    const { message: id, seq, speaker, text, done, actions } = message as Record<string, unknown>;
    if (typeof id !== "string" || id === "" || typeof speaker !== "string") return null;
    if (typeof text !== "string" || typeof done !== "boolean") return null;
    if (typeof seq !== "number" || !Number.isInteger(seq) || seq < 0) return null;
    const read = readActions(program, actions);
    return {
        piece: { message: id, seq, speaker, text, done, actions: read.actions },
        rejected: read.rejected,
    };
}
