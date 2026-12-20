import type { ChatElement } from "../../modules/chat/definition.ts";
import { chatReveal } from "../../modules/chat/definition.ts";
import type { Random } from "../random.ts";
import { baudTime, createGlitchReveal, type Frame, type Reveal } from "../reveal/index.ts";
import type { Action } from "../schema/common.ts";
import type { Defaults } from "../schema/program.ts";
import type { Cue } from "../schema/sound.ts";

// Live conversations between the player and whoever answers: a chat element's `name`, its
// transcript, and the replies arriving for it. Who answers is a ChatResponder: the engine
// doesn't know whether that's a GM at a panel or something on a server, nor how its words
// travel (src/remote/chat-responder.ts carries them over a session).

/** Nothing more of an unfinished reply after this long (ms), and it's closed as it is. */
export const REPLY_TIMEOUT = 30_000;
/** The responder's gone for this long (ms), and its unfinished replies are closed. */
export const GONE_GRACE = 3000;
/** The most lines a transcript keeps. */
const MAX_LINES = 1000;

/** A line of a conversation, as a responder gets it. */
export interface ChatLine {
    /** The player's line's id, or the reply's message id */
    id: string;
    /** Who said it: null for the player */
    speaker: string | null;
    text: string;
}

/** A line on the player's screen: one of the conversation's, or a notice (no answer). */
export interface ShownLine extends ChatLine {
    notice?: true;
}

/** A piece of a reply (or all of it: seq 0, and done). */
export interface ChatReply {
    /** Which reply it's a piece of */
    message: string;
    /** Its place in the reply, from 0 */
    seq: number;
    speaker: string;
    text: string;
    /** Whether it's the last piece */
    done: boolean;
    /** What happens once the text up to the end of this piece has been revealed */
    actions: readonly Action[];
}

/**
 * Where a chat has got to, for a responder that's new to it, or has been away. `lines` is
 * for catching up only: it's what the player's side says was said.
 */
export interface ChatOpening {
    chat: string;
    lines: ChatLine[];
    /** Replies still arriving, and the first piece missing from each */
    incomplete: { message: string; seq: number }[];
    /** The newest reply any of which has arrived */
    last: string | null;
}

/**
 * Whether there's a responder: "here"; "gone" (nobody's there to answer); or "unreachable"
 * (the player's own connection is down, so there's no knowing).
 */
export type Reach = "here" | "gone" | "unreachable";

/** Whoever answers the player's chats, and the way to them. */
export interface ChatResponder {
    reach(): Reach;
    /** A chat has started, or a responder needs catching up on it */
    open(opening: ChatOpening): void;
    /** The player said something */
    say(chat: string, line: { id: string; text: string }): void;
    /** The player has left the chat */
    close(chat: string): void;
}

/** What a chat shows. A new object whenever any of it changes. */
export interface ChatSnapshot {
    lines: readonly ShownLine[];
    /** The reply being revealed, if there is one */
    current: { id: string; speaker: string; frame: Frame } | null;
    /** Whether the responder has ended it: there's nothing more to say */
    ended: boolean;
}

/** A chat in saved progress. */
export interface ChatMemory {
    lines: ShownLine[];
    last: string | null;
    ended: boolean;
}

/** A reply, as it arrives: its pieces may be repeated, or out of order. */
interface Message {
    id: string;
    speaker: string;
    /** Its pieces so far, up to the first missing */
    text: string;
    /** The first piece missing */
    next: number;
    /** Pieces past the first missing */
    early: Map<number, ChatReply>;
    /** What's still to happen, once this much of the text has been revealed */
    actions: { at: number; action: Action }[];
    /** Complete, or closed as it is */
    done: boolean;
    /** When something of it last arrived */
    heard: number;
}

interface Host {
    defaults: Defaults;
    now(): number;
    /** Whether everything shows at once */
    instant(): boolean;
    dispatch(action: Action): void;
    cue(cue: Cue): void;
    /** Something's to be done in time: keep ticking */
    wake(): void;
    random: Random | undefined;
}

/** One visit's conversation. */
export class Chat {
    readonly element: ChatElement;
    private readonly host: Host;
    private readonly reach: () => Reach;

    private lines: ShownLine[];
    /** Said by the player during a reply, to show after it */
    private held: ShownLine[] = [];
    /** The reply being revealed */
    private current: Message | null = null;
    /** Replies after it, in the order they started */
    private waiting: Message[] = [];
    /** Replies that are over, whose stray pieces are ignored */
    private readonly over: Set<string>;
    private last: string | null;

    /** How many of the current reply's characters are out (not whole, between them) */
    private shown = 0;
    private shownAt = 0;
    /** The current reply's glitch, once all of it has arrived */
    private glitch: { reveal: Reveal; since: number } | null = null;

    /** Since when it's been waiting for anyone to be there, or null */
    private waitingSince: number | null;
    private goneSince: number | null = null;
    private ending = false;
    private ended: boolean;
    private closed = false;

    private readonly listeners = new Set<() => void>();
    private snapshot: ChatSnapshot;

    constructor(element: ChatElement, host: Host, reach: () => Reach, saved: unknown) {
        this.element = element;
        this.host = host;
        this.reach = reach;
        const memory = isChatMemory(saved) ? saved : null;
        this.lines = [...(memory?.lines ?? [])];
        this.last = memory?.last ?? null;
        this.ended = memory?.ended ?? false;
        this.over = new Set(this.lines.map((line) => line.id));
        if (this.last !== null) this.over.add(this.last);
        this.waitingSince = this.ended ? null : host.now();
        this.snapshot = { lines: this.lines, current: null, ended: this.ended };
    }

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    getSnapshot = (): ChatSnapshot => this.snapshot;

    /** Whether there's nothing more to say, or soon won't be. */
    get finishing(): boolean {
        return this.ending || this.ended;
    }

    /** Whether it has something to do as time passes. */
    get busy(): boolean {
        return (
            !this.closed &&
            !this.ended &&
            (this.current !== null ||
                this.waiting.length > 0 ||
                this.waitingSince !== null ||
                this.ending)
        );
    }

    /** Where it's got to, for a responder to catch up with. */
    opening(): ChatOpening {
        const arriving = this.arriving();
        return {
            chat: this.element.name,
            lines: this.everything()
                .filter((line) => !line.notice)
                .map(({ id, speaker, text }) => ({ id, speaker, text })),
            incomplete: arriving
                .filter((message) => !message.done)
                .map((message) => ({ message: message.id, seq: message.next })),
            last: this.last,
        };
    }

    memory(): ChatMemory {
        return {
            lines: this.everything(),
            last: this.last,
            ended: this.finishing,
        };
    }

    /** The player says something. */
    say(line: { id: string; text: string }): void {
        const said: ShownLine = { ...line, speaker: null };
        // (a reply isn't interrupted: the line shows once it's finished)
        if (this.arriving().length > 0) this.held.push(said);
        else this.show(said);
        if (this.reach() !== "here") this.waitingSince ??= this.host.now();
        this.advance(this.host.now());
    }

    /** A piece of a reply arrives. Returns whether it was wanted (not a repeat, or too late). */
    receive(piece: ChatReply): boolean {
        if (this.finishing || this.over.has(piece.message)) return false;
        const now = this.host.now();
        let message = this.arriving().find(({ id }) => id === piece.message);
        if (!message) {
            message = {
                id: piece.message,
                speaker: piece.speaker,
                text: "",
                next: 0,
                early: new Map(),
                actions: [],
                done: false,
                heard: now,
            };
            this.waiting.push(message);
            this.last = piece.message;
        }
        if (message.done || piece.seq < message.next || message.early.has(piece.seq)) {
            return false;
        }
        message.heard = now;
        message.early.set(piece.seq, piece);
        for (;;) {
            const next = message.early.get(message.next);
            if (!next) break;
            message.early.delete(message.next);
            message.next++;
            message.text += next.text;
            for (const action of next.actions) {
                message.actions.push({ at: message.text.length, action });
            }
            if (next.done) {
                close(message);
                break;
            }
        }
        this.advance(now);
        return true;
    }

    /** The responder ends it, once what's been said has been revealed. */
    end(): void {
        if (this.finishing) return;
        this.ending = true;
        this.waitingSince = null;
        for (const message of this.arriving()) close(message);
        this.advance(this.host.now());
    }

    /** Back in touch: what was arriving has its time over again. */
    touch(): void {
        const now = this.host.now();
        for (const message of this.arriving()) message.heard = now;
    }

    /** Reveals all that's arrived. */
    skip(): void {
        if (!this.current) return;
        this.shown = this.current.text.length;
        if (this.glitch) this.glitch.since = Number.NEGATIVE_INFINITY;
        this.advance(this.host.now());
    }

    /** The player has left: nothing more happens here. */
    leave(): void {
        this.closed = true;
    }

    advance(now: number): void {
        if (this.closed || this.ended) return;
        this.checkReach(now);
        // (each turn finishes a reply, and starts the next)
        while (this.reveal(now)) if (this.closed) return;
        if (this.closed) return;
        if (!this.current) {
            this.showHeld();
            if (this.ending) {
                this.ending = false;
                this.ended = true;
                this.publish();
                if (this.element.onEnd) this.host.dispatch(this.element.onEnd);
                return;
            }
        }
        this.publish();
    }

    private checkReach(now: number): void {
        const reach = this.reach();
        this.goneSince = reach === "gone" ? (this.goneSince ?? now) : null;
        const gone = this.goneSince !== null && now - this.goneSince >= GONE_GRACE;
        for (const message of this.arriving()) {
            if (gone || now - message.heard >= REPLY_TIMEOUT) close(message);
        }
        // (somebody's come back before it could be said that nobody was there)
        if (reach === "here" && this.held.some((line) => line.notice)) {
            this.held = this.held.filter((line) => !line.notice);
        }
        if (this.waitingSince === null) return;
        if (reach === "here") {
            this.waitingSince = null;
        } else if (now - this.waitingSince >= this.element.wait) {
            this.waitingSince = null;
            const notice: ShownLine = {
                id: newId(),
                speaker: null,
                text: this.element.noAnswer,
                notice: true,
            };
            if (this.arriving().length > 0) this.held.push(notice);
            else this.show(notice);
        }
    }

    /** Reveals more of the current reply. Returns whether that finished it. */
    private reveal(now: number): boolean {
        if (!this.current) {
            this.current = this.waiting.shift() ?? null;
            if (!this.current) return false;
            this.shown = 0;
            this.shownAt = now;
            this.glitch = null;
        }
        const message = this.current;
        const whole = message.text.length;
        const spec = this.host.instant()
            ? ({ type: "instant" } as const)
            : chatReveal(this.element, this.host.defaults);
        if (spec.type === "glitch") {
            // (a glitch is of the whole text, so it waits for it)
            if (!message.done) return false;
            if (!this.glitch && this.shown < whole) {
                const { duration } = spec;
                const reveal = createGlitchReveal(message.text, {
                    duration,
                    random: this.host.random,
                });
                this.glitch = { reveal, since: now };
                this.host.cue({ type: "glitch", duration });
            }
            if (this.glitch && now - this.glitch.since < this.glitch.reveal.duration) return false;
            this.shown = whole;
        } else {
            const before = Math.floor(this.shown);
            const each =
                spec.type === "instant"
                    ? 0
                    : spec.type === "baud"
                      ? baudTime(1, spec.rate)
                      : spec.speed;
            const passed = Math.max(0, now - this.shownAt);
            this.shown = each === 0 ? whole : Math.min(whole, this.shown + passed / each);
            this.shownAt = now;
            if (spec.type === "teletype" && Math.floor(this.shown) > before) {
                this.host.cue({ type: "key" });
            }
        }
        while (message.actions[0] && message.actions[0].at <= this.shown) {
            const due = message.actions.shift();
            try {
                if (due) this.host.dispatch(due.action);
            } catch {
                // (it named something the program hasn't got: nothing happens)
            }
            if (this.closed) return false;
        }
        if (!message.done || this.shown < whole) return false;
        // (one of only actions, or closed before any of it came, leaves no line)
        if (message.text) this.show(lineOf(message));
        this.over.add(message.id);
        this.current = null;
        this.glitch = null;
        this.showHeld();
        return true;
    }

    /** Replies not yet fully revealed, in order. */
    private arriving(): Message[] {
        return this.current ? [this.current, ...this.waiting] : this.waiting;
    }

    /** Every line there is, shown or not: those held come last. */
    private everything(): ShownLine[] {
        const arriving = this.arriving().flatMap((m) => (m.text ? [lineOf(m)] : []));
        return [...this.lines, ...arriving, ...this.held];
    }

    private showHeld(): void {
        for (const line of this.held) this.show(line);
        if (this.held.length > 0) this.held = [];
    }

    private show(line: ShownLine): void {
        this.lines = [...this.lines, line].slice(-MAX_LINES);
    }

    private publish(): void {
        const { current, snapshot } = this;
        let frame: Frame = [];
        if (current && this.glitch) {
            frame = this.glitch.reveal.frame(this.host.now() - this.glitch.since);
        } else if (current && chatReveal(this.element, this.host.defaults).type !== "glitch") {
            frame = [{ kind: "visible", text: current.text.slice(0, Math.floor(this.shown)) }];
        } else if (current && this.host.instant()) {
            frame = [{ kind: "visible", text: current.text }];
        }
        const same =
            snapshot.lines === this.lines &&
            snapshot.ended === this.finishing &&
            snapshot.current?.id === current?.id &&
            (snapshot.current?.frame === frame ||
                textOf(snapshot.current?.frame) === textOf(frame));
        if (same) return;
        this.snapshot = {
            lines: this.lines,
            current: current && { id: current.id, speaker: current.speaker, frame },
            ended: this.finishing,
        };
        for (const listener of this.listeners) listener();
    }
}

/** The chats on the screen, by name, and whoever answers them. */
export class Chats {
    private readonly host: Host;
    private readonly chats = new Map<string, Chat>();
    private responder: ChatResponder | null = null;

    constructor(host: Host) {
        this.host = host;
    }

    /** Who answers, from now on: null for nobody. */
    setResponder(responder: ChatResponder | null): void {
        this.responder = responder;
        this.catchUp();
    }

    get(name: string): Chat | undefined {
        return this.chats.get(name);
    }

    /** The player says something, in an open chat. */
    say(name: string, text: string): void {
        const chat = this.chats.get(name);
        if (!chat || chat.finishing || !text.trim()) return;
        const line = { id: newId(), text };
        chat.say(line);
        this.responder?.say(name, line);
        this.host.wake();
    }

    /** From the responder: a piece of a reply. Returns whether it was wanted (see Chat). */
    receive(name: string, piece: ChatReply): boolean {
        const wanted = this.chats.get(name)?.receive(piece) ?? false;
        this.host.wake();
        return wanted;
    }

    /** From the responder: it ends the chat. */
    end(name: string): void {
        this.chats.get(name)?.end();
        this.host.wake();
    }

    /**
     * Tells the responder where every chat has got to: it's just arrived, or come back, or
     * the player's own connection has.
     */
    catchUp(): void {
        for (const chat of this.chats.values()) {
            if (chat.finishing) continue;
            chat.touch();
            this.responder?.open(chat.opening());
        }
        this.host.wake();
    }

    /** The responder may have come or gone. */
    reachChanged(): void {
        this.advance(this.host.now());
        this.host.wake();
    }

    // ─── The terminal's side ────────────────────────────────────────────────

    /** A chat element has appeared: its chat starts (or carries on, from saved progress). */
    open(element: ChatElement, saved: unknown): void {
        if (this.chats.has(element.name)) return;
        const chat = new Chat(element, this.host, () => this.responder?.reach() ?? "gone", saved);
        this.chats.set(element.name, chat);
        if (!chat.finishing) this.responder?.open(chat.opening());
    }

    /** The player leaves every chat, or those of one screen (by the start of their ids). */
    close(prefix = ""): void {
        for (const [name, chat] of [...this.chats]) {
            if (!chat.element.id.startsWith(prefix)) continue;
            chat.leave();
            this.chats.delete(name);
            this.responder?.close(name);
        }
    }

    get busy(): boolean {
        return [...this.chats.values()].some((chat) => chat.busy);
    }

    advance(now: number): void {
        for (const chat of [...this.chats.values()]) chat.advance(now);
    }

    skip(): void {
        for (const chat of [...this.chats.values()]) chat.skip();
    }

    /** For saved progress: each open chat, by its element's id. */
    memory(): Record<string, ChatMemory> {
        return Object.fromEntries(
            [...this.chats.values()].map((chat) => [chat.element.id, chat.memory()]),
        );
    }
}

/** No more of a reply: what came after a gap is dropped, and its actions with it. */
function close(message: Message): void {
    message.done = true;
    message.early.clear();
}

const lineOf = ({ id, speaker, text }: Message): ShownLine => ({ id, speaker, text });

const textOf = (frame: Frame | undefined) => frame?.map((segment) => segment.text).join("");

const newId = () =>
    Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12);

/** Whether something from saved progress is a chat's. */
function isChatMemory(saved: unknown): saved is ChatMemory {
    if (typeof saved !== "object" || saved === null) return false;
    const memory = saved as Partial<ChatMemory>;
    return (
        typeof memory.ended === "boolean" &&
        (memory.last === null || typeof memory.last === "string") &&
        Array.isArray(memory.lines) &&
        memory.lines.every(
            (line: Partial<ShownLine> | null) =>
                typeof line?.id === "string" &&
                typeof line.text === "string" &&
                (line.speaker === null || typeof line.speaker === "string"),
        )
    );
}
