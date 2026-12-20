import { AudioSpy, expect, test } from "./fixtures.ts";

test.describe("the bulletin board", () => {
    test("is dialed, answered, read and hung up on, by key", async ({ page, player }) => {
        await player.open("airlock");
        await player.screen.getByRole("textbox").fill("dial");
        await page.keyboard.press("Enter");
        await expect(player.screen).toContainText("ATDT 555-0199");
        await expect(player.screen.getByRole("img", { name: /^AIRLOCK/ })).toBeVisible({
            timeout: 15_000,
        });
        await player.screen.getByRole("textbox").fill("Ripley");
        await page.keyboard.press("Enter");
        await expect(player.screen).toContainText("Welcome aboard, Ripley");
        await expect(page.locator(".bar-footer")).toContainText("Ripley");
        await page.keyboard.press("x");
        await expect(player.screen).toContainText("[M]essage base");
        await page.keyboard.press("m");
        await page.keyboard.press("4");
        await expect(player.screen).toContainText("HELLO Ripley");
        await page.keyboard.press("q");
        await page.keyboard.press("g");
        await expect(player.screen).toContainText("NO CARRIER");
        await expect(player.screen).toContainText("REDIAL");
        await page.keyboard.press("q");
        await expect(player.screen).toContainText("C:\\>");
    });

    test("pages the sysop, who needn't be in", async ({ page, player }) => {
        await player.open("airlock", "#main");
        await page.keyboard.press("p");
        await expect(player.screen).toContainText("The sysop isn't answering", {
            timeout: 10_000,
        });
        await player.screen.getByRole("textbox").fill("/q");
        await page.keyboard.press("Enter");
        await expect(player.screen).toContainText("[P]age the sysop");
    });

    test("quits to DOS, where only TERM does anything", async ({ page, player }) => {
        await player.open("airlock");
        const input = player.screen.getByRole("textbox");
        await input.fill("quit");
        await page.keyboard.press("Enter");
        await expect(player.screen).not.toContainText("AIRTERM");
        // typed in lowercase, shown in capitals
        await input.fill("dir");
        await expect(player.screen.locator(".prompt-echo")).toHaveCSS(
            "text-transform",
            "uppercase",
        );
        await expect(player.screen).toContainText("C:\\>");
        await page.keyboard.press("Enter");
        await expect(player.screen).toContainText("Bad command or file name");
        await input.fill("term");
        await page.keyboard.press("Enter");
        await expect(player.screen).toContainText("AIRTERM 2.1");
    });

    test("screeches as the modems connect, and not after a skip", async ({ page, player }) => {
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await page.addInitScript(AudioSpy.install);
        const audio = new AudioSpy(page);
        await player.open({
            config: { name: "Call", start: "home", reveal: "instant" },
            screens: {
                home: { content: [{ type: "link", text: "DIAL", action: { screen: "dial" } }] },
                dial: { preset: { type: "modem", init: false, dialing: false } },
            },
        });
        await player.link("DIAL").click();
        // the dial tone, seven digits and a ring are two tones each; the handshake has more
        await expect.poll(async () => (await audio.counts()).loops).toBeGreaterThan(0);
        expect((await audio.counts()).oscillators).toBeGreaterThan(18);
        await player.tap();
        await expect(player.screen).toContainText("CONNECT 2400");
    });
});
