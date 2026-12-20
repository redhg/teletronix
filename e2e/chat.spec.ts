import { randomBytes } from "node:crypto";
import { expect, type Page, type Player, type Program, test } from "./fixtures.ts";

const program = (chat: object = {}, config: object = {}): Program =>
    ({
        config: { name: "Chat", start: "home", variables: { door: "SHUT" }, ...config },
        screens: {
            home: {
                content: [
                    "DOOR: {door}",
                    {
                        type: "chat",
                        name: "sysop",
                        speakers: ["Mother Hen", "Charlie"],
                        commands: [{ command: "/q", action: { screen: "menu" } }],
                        onEnd: { screen: "dropped" },
                        ...chat,
                    },
                ],
            },
            menu: {
                content: [
                    "MAIN MENU",
                    { type: "link", text: "> CHAT", action: { screen: "home" } },
                ],
            },
            dropped: { content: ["NO CARRIER"] },
        },
    }) as Program;

interface Message {
    type: string;
    id: string;
    player: string;
    chat: string;
    text: string;
    lines: { id: string; speaker: string | null; text: string }[];
    incomplete: { message: string; seq: number }[];
    last: string | null;
}

/**
 * Whoever answers, simulated: on the relay as a GM is, with nothing of the panel. It sends
 * whatever pieces of replies a test says, and keeps what it hears.
 */
class Responder {
    readonly code: string;
    private readonly secret = randomBytes(16).toString("hex");
    private readonly base: string;
    private socket: WebSocket | null = null;
    heard: Message[] = [];
    private sent = 0;

    constructor(base: string) {
        this.base = base;
        const letters = "BCDFGHJKMNPQRSTVWXYZ";
        const bytes = [...randomBytes(8)];
        this.code =
            bytes
                .slice(0, 4)
                .map((n) => letters[n % letters.length])
                .join("") +
            "-" +
            bytes
                .slice(4)
                .map((n) => n % 10)
                .join("");
    }

    async connect(): Promise<void> {
        const url = new URL(`remote/socket?code=${this.code}`, this.base.replace(/^http/, "ws"));
        const socket = new WebSocket(url);
        this.socket = socket;
        await new Promise<void>((resolve, reject) => {
            socket.onerror = () => reject(new Error("no relay"));
            socket.onopen = () =>
                socket.send(
                    JSON.stringify({ relay: "open", code: this.code, secret: this.secret }),
                );
            socket.onmessage = (event) => {
                const message = JSON.parse(String(event.data));
                if (message.relay === "opened") resolve();
                if (message.data) this.heard.push(message.data);
            };
        });
    }

    leave(): void {
        this.socket?.close();
    }

    private send(data: object): void {
        this.socket?.send(JSON.stringify({ data: { id: `sent-${this.sent++}`, ...data } }));
    }

    reply(text: string, more: object = {}): void {
        this.send({
            type: "chat-reply",
            chat: "sysop",
            message: "m1",
            seq: 0,
            speaker: "Mother Hen",
            text,
            done: true,
            ...more,
        });
    }

    end(): void {
        this.send({ type: "chat-end", chat: "sysop" });
    }

    of(type: string): Message[] {
        return this.heard.filter((message) => message.type === type);
    }
}

const lines = (player: Player) => player.screen.locator('.chat [role="log"] .chat-line');
const arriving = (player: Player) => player.screen.locator(".chat-arriving");

async function say(page: Page, text: string): Promise<void> {
    await page.locator(".screen:not(.outgoing)").getByRole("textbox").fill(text);
    await page.keyboard.press("Enter");
}

test.describe("a chat, answered over the relay", () => {
    let gm: Responder;
    test.beforeEach(async ({ baseURL }) => {
        gm = new Responder(baseURL ?? "");
        await gm.connect();
    });
    test.afterEach(() => gm.leave());

    test("sends what's typed, and shows replies, as anyone", async ({ page, player }) => {
        await player.open(program(), `&join=${gm.code}`);
        await expect.poll(() => gm.of("chat-open").length).toBeGreaterThan(0);
        await say(page, "is [alert]anyone[/] there? {door}");
        await expect.poll(() => gm.of("chat-say").length).toBe(1);
        expect(gm.of("chat-say")[0]).toMatchObject({
            chat: "sysop",
            text: "is [alert]anyone[/] there? {door}",
        });
        gm.reply("it's late.");
        gm.reply("[alert]BOO[/]", { message: "m2", speaker: "Charlie" });
        // (shown just as it was said)
        await expect(lines(player)).toHaveText([
            "> is [alert]anyone[/] there? {door}",
            "Mother Hen: it's late.",
            "Charlie: [alert]BOO[/]",
        ]);

        // a command isn't sent: this one leaves, and the chat starts afresh the next time
        await say(page, "/q");
        await expect(player.screen).toContainText("MAIN MENU");
        await expect.poll(() => gm.of("chat-close").length).toBe(1);
        expect(gm.of("chat-say")).toHaveLength(1);
        await player.link("> CHAT").click();
        await expect(player.screen.locator(".chat")).toBeVisible();
        await expect(lines(player)).toHaveCount(0);
    });

    test("runs a reply's actions", async ({ player }) => {
        await player.open(program(), `&join=${gm.code}`);
        await expect.poll(() => gm.of("chat-open").length).toBeGreaterThan(0);
        gm.reply("I'll get the door.", {
            actions: [{ set: { door: "OPEN" } }, { nonsense: true }],
        });
        await expect(player.screen).toContainText("DOOR: OPEN");
        gm.reply("", { message: "m2", actions: [{ screen: "menu" }] });
        await expect(player.screen).toContainText("MAIN MENU");
    });

    test("sends a line said during a reply at once, and shows it after the reply", async ({
        page,
        player,
    }) => {
        await player.open(program(), `&join=${gm.code}`);
        await expect.poll(() => gm.of("chat-open").length).toBeGreaterThan(0);
        // pieces out of order, and one twice
        gm.reply("let me ", { done: false });
        gm.reply("that ", { seq: 2, done: false });
        gm.reply("look ", { seq: 1, done: false });
        gm.reply("look ", { seq: 1, done: false });
        await expect(arriving(player)).toContainText("Mother Hen: let me look that ");

        await say(page, "never mind");
        await expect.poll(() => gm.of("chat-say").length).toBe(1);
        // (heard, and not shown: the reply's still going)
        await expect(lines(player)).toHaveCount(0);
        gm.reply("up.", { seq: 3, done: false });
        await expect(arriving(player)).toContainText("let me look that up.");
        await expect(lines(player)).toHaveCount(0);

        gm.reply(" there.", { seq: 4 });
        await expect(lines(player)).toHaveText([
            "Mother Hen: let me look that up. there.",
            "> never mind",
        ]);
    });

    test("carries on a reply after the connection drops, and sends what was said", async ({
        page,
        player,
    }) => {
        let drop = () => {};
        let down = false;
        await page.routeWebSocket(/remote\/socket/, (socket) => {
            if (down) return void socket.close();
            const server = socket.connectToServer();
            drop = () => {
                down = true;
                server.close();
                socket.close();
            };
        });
        await player.open(program(), `&join=${gm.code}`);
        await expect.poll(() => gm.of("chat-open").length).toBeGreaterThan(0);
        gm.reply("the line is ", { done: false });
        await expect(arriving(player)).toContainText("the line is");

        drop();
        await expect(page.locator(".remote-badge")).toContainText("CONNECTING");
        // lost on the way there, and on the way back
        gm.reply("very ", { seq: 1, done: false });
        await say(page, "hello?");
        gm.heard = [];
        // (longer than a responder that's gone would get)
        await page.waitForTimeout(3500);
        await expect(arriving(player)).toContainText("the line is");
        down = false;

        await expect.poll(() => gm.of("chat-say").length, { timeout: 15_000 }).toBeGreaterThan(0);
        const opened = gm.of("chat-open")[0];
        expect(opened?.incomplete).toEqual([{ message: "m1", seq: 1 }]);
        expect(opened?.last).toBe("m1");
        // the line has the id it had
        expect(gm.of("chat-say")[0]?.id).toBe(opened?.lines.at(-1)?.id);
        gm.reply("very ", { seq: 1, done: false });
        gm.reply("bad.", { seq: 2 });
        await expect(lines(player)).toHaveText(["Mother Hen: the line is very bad.", "> hello?"]);
    });

    test("closes a reply whose responder goes", async ({ player }) => {
        await player.open(program(), `&join=${gm.code}`);
        await expect.poll(() => gm.of("chat-open").length).toBeGreaterThan(0);
        gm.reply("I think the", { done: false });
        await expect(arriving(player)).toContainText("I think the");
        gm.leave();
        await expect(lines(player)).toHaveText(["Mother Hen: I think the"], { timeout: 8000 });
        await expect(arriving(player)).toHaveCount(0);
    });

    test("is ended, and goes where it says", async ({ player }) => {
        await player.open(program(), `&join=${gm.code}`);
        await expect.poll(() => gm.of("chat-open").length).toBeGreaterThan(0);
        gm.end();
        await expect(player.screen).toContainText("NO CARRIER");
    });

    test("without an onEnd, is over, with nothing to type on", async ({ player }) => {
        await player.open(program({ onEnd: undefined }), `&join=${gm.code}`);
        await expect.poll(() => gm.of("chat-open").length).toBeGreaterThan(0);
        gm.reply("bye", { done: false });
        gm.end();
        await expect(lines(player)).toHaveText(["Mother Hen: bye"]);
        await expect(player.screen.getByRole("textbox")).toHaveCount(0);
    });

    test("keeps its transcript through a reload, in a program that saves", async ({
        page,
        player,
    }) => {
        await player.open(program({}, { save: true }), `&join=${gm.code}`);
        await expect.poll(() => gm.of("chat-open").length).toBeGreaterThan(0);
        await say(page, "remember me");
        gm.reply("I will.");
        await expect(lines(player)).toHaveCount(2);
        gm.heard = [];
        await page.reload();
        await expect(lines(player)).toHaveText(["> remember me", "Mother Hen: I will."]);
        await expect.poll(() => gm.of("chat-open").at(-1)?.lines.length).toBe(2);
        await say(page, "/q");
        await player.link("> CHAT").click();
        await expect(player.screen.locator(".chat")).toBeVisible();
        await expect(lines(player)).toHaveCount(0);
    });
});

test.describe("a chat with nobody there", () => {
    test("says so, and again when the player tries again", async ({ page, player }) => {
        await player.open(program({ wait: 500, noAnswer: "[alert]THE LINE IS DEAD.[/]" }));
        await expect(lines(player)).toHaveText(["THE LINE IS DEAD."]);
        await expect(player.screen.locator(".chat .alert")).toHaveText("THE LINE IS DEAD.");
        await say(page, "hello?");
        await expect(lines(player)).toHaveText([
            "THE LINE IS DEAD.",
            "> hello?",
            "THE LINE IS DEAD.",
        ]);
    });
});

test.describe("the GM's Chats tab", () => {
    test("answers a player's chat as anyone, and ends it", async ({ page, player }) => {
        const file = program();
        await player.open(file);
        const gm = await page.context().newPage();
        await gm.route("**/data/e2e.json", (route) => route.fulfill({ json: file }));
        await gm.goto("./?data=e2e&gm");
        const tab = gm.getByRole("tab", { name: "Chats" });
        // (something to see)
        await expect(tab).toContainText("1");
        await tab.click();
        await expect(tab).toHaveText("Chats");
        const log = gm.getByRole("log");
        await say(page, "anyone there?");
        await expect(log).toContainText("Player 1: anyone there?");

        await expect(gm.getByRole("combobox", { name: "Answer as" })).toHaveValue("Mother Hen");
        await gm.getByRole("textbox", { name: "Reply" }).fill("go to bed.");
        await gm.getByRole("textbox", { name: "Reply" }).press("Enter");
        await gm.getByRole("combobox", { name: "Answer as" }).fill("OUTSIDE");
        await gm.getByRole("textbox", { name: "Reply" }).fill("DON'T.");
        await gm.getByRole("button", { name: "Send" }).click();
        await expect(lines(player)).toHaveText([
            "> anyone there?",
            "Mother Hen: go to bed.",
            "OUTSIDE: DON'T.",
        ]);

        // a panel that's reloaded catches up, with each line once
        await gm.reload();
        await expect(log).toContainText("OUTSIDE: DON'T.");
        await expect(log.locator("> div")).toHaveCount(3);

        await gm.getByRole("button", { name: "End chat" }).click();
        await expect(player.screen).toContainText("NO CARRIER");
        await expect(gm.getByRole("button", { name: /sysop/ })).toContainText("Ended");
    });

    test("shows which of a reply's actions weren't done, and why, by the reply", async ({
        page,
        player,
        browser,
    }) => {
        const file = program();
        const device = await browser.newContext();
        const gm = await device.newPage();
        await gm.route("**/data/e2e.json", (route) => route.fulfill({ json: file }));
        // (the panel has no way to send actions with a reply: they're added on the way)
        const actions = [{ set: { ghost: 1 } }, { set: { door: "OPEN" } }];
        await gm.routeWebSocket(/remote\/socket/, (socket) => {
            const server = socket.connectToServer();
            socket.onMessage((text) => {
                const message = text === "ping" ? null : JSON.parse(String(text));
                if (message?.data?.type !== "chat-reply") return server.send(text);
                server.send(JSON.stringify({ ...message, data: { ...message.data, actions } }));
            });
        });
        await gm.goto("./?data=e2e&gm");
        await gm.getByRole("button", { name: "Start a session" }).click();
        await expect(gm.locator(".gm-pairing")).toContainText("Connected");
        const code = (await gm.locator(".gm-pairing strong").innerText()).trim();

        const warned: string[] = [];
        page.on("console", (message) => {
            if (message.text().includes("carried out")) warned.push(message.text());
        });
        await player.open(file, `&join=${code}`);
        await gm.getByRole("tab", { name: "Chats" }).click();
        await gm.getByRole("textbox", { name: "Reply" }).fill("I'll get the door.");
        await gm.getByRole("button", { name: "Send" }).click();

        await expect(player.screen).toContainText("DOOR: OPEN");
        const reason = 'Unknown variable "ghost" (declare it in config.variables)';
        await expect(gm.getByRole("log").locator("> div")).toHaveText([
            `Mother Hen: I'll get the door.Not done: ${reason}`,
        ]);
        expect(warned).toEqual([
            `Action 1 of a reply in sysop from the GM wasn't carried out: ${reason}`,
        ]);
        await device.close();
    });
});
