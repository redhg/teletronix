import { expect, type Program, test } from "./fixtures.ts";

const ALT = "AIRLOCK, in big letters over a planet";
const board = (screen: Partial<Program["screens"][string]> = {}): Program => ({
    config: { name: "Board", start: "home", theme: "pc", lineSpacing: 1, columns: 80 },
    screens: {
        home: {
            content: [
                { type: "ansi", src: "data/bbs/welcome.ans", alt: ALT },
                "[yellow on-blue]MAIN MENU[/]",
                {
                    type: "menu",
                    items: [{ text: "[[[white]G[/]]oodbye", key: "g", action: { screen: "bye" } }],
                },
            ],
            ...screen,
        },
        bye: { content: ["NO CARRIER"] },
    },
});

test.describe("text-mode art", () => {
    test("shows in the PC's colors, the size of the text under it", async ({ player }) => {
        await page1440(player.page);
        await player.open(board());
        const art = player.screen.getByRole("img", { name: ALT });
        await expect(art.locator(".cells > div")).toHaveCount(24);
        await expect(art.locator(".cells")).toContainText("THE LAST BOARD BEFORE THE DARK");
        await expect(art.locator(".yellow").first()).toHaveCSS("color", "rgb(255, 255, 85)");
        // as wide as the screen's 80 columns
        const [cells, screen] = [
            await art.locator(".cells-frame").boundingBox(),
            await player.screen.boundingBox(),
        ];
        expect(cells?.width).toBeCloseTo(screen?.width ?? 0, 0);
        await expect(player.screen.locator(".yellow.on-blue")).toHaveCSS(
            "background-color",
            "rgb(0, 0, 170)",
        );
    });

    test("is described to screen readers, not read out", async ({ page, player }) => {
        await player.open(board());
        await expect(player.screen.getByRole("img", { name: ALT })).toBeVisible();
        await expect(page.locator(".cells")).toHaveAttribute("aria-hidden", "true");
    });

    test("shrinks to fit a phone, where text stays readable", async ({ page, player }) => {
        await page.setViewportSize({ width: 390, height: 780 });
        await player.open(board());
        const frame = player.screen.locator(".cells-frame");
        const box = await frame.boundingBox();
        expect(box?.width).toBeLessThanOrEqual(390);
        expect(box?.width).toBeGreaterThan(300);
        const size = await player.screen.evaluate((el) =>
            Number.parseFloat(getComputedStyle(el).fontSize),
        );
        expect(size).toBeGreaterThanOrEqual(16);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
            390,
        );
    });

    test("is worked by a key in the menu, whose text can be colored", async ({ page, player }) => {
        await player.open(board());
        const item = player.screen.getByRole("menuitem");
        await expect(item).toContainText("[G]oodbye");
        await expect(item.locator(".white")).toHaveText("G");
        await page.keyboard.press("g");
        await expect(player.screen).toContainText("NO CARRIER");
    });

    test.describe("with motion", () => {
        test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: "no-preference" }));

        test("paints in at the modem's speed, and a tap finishes it", async ({ player }) => {
            await player.open(board({ reveal: { type: "baud", rate: 4800 } }));
            const rows = player.screen.locator(".cells > div");
            await expect(rows.first()).toBeVisible();
            expect(await rows.count()).toBeLessThan(20);
            await expect(player.screen.getByText("MAIN MENU")).toHaveCount(0);
            await player.tap();
            await expect(rows).toHaveCount(24);
            await expect(player.screen.locator(".yellow.on-blue")).toContainText("MAIN MENU");
        });

        test("glitches in, and settles as it was drawn", async ({ player }) => {
            await player.open(board({ reveal: { type: "glitch", duration: 400 } }));
            await expect(player.screen.locator(".cells")).toContainText(
                "THE LAST BOARD BEFORE THE DARK",
            );
            await expect(player.screen.locator(".cells")).toContainText("your sysop is Mother Hen");
        });
    });

    test("says so if it can't be loaded", async ({ player }) => {
        await player.open(
            board({ content: [{ type: "ansi", src: "data/none.ans", alt: "A ship" }, "AFTER"] }),
        );
        await expect(player.screen).toContainText("[ART UNAVAILABLE: A ship]");
        await expect(player.screen).toContainText("AFTER");
    });
});

const page1440 = (page: import("./fixtures.ts").Page) =>
    page.setViewportSize({ width: 1440, height: 900 });
