import AxeBuilder from "@axe-core/playwright";
import { type Box, spacingProblems } from "../src/ui/tui/targets.ts";
import { expect, type Page, test } from "./fixtures.ts";

/** Makes the page take its keyboard for a Mac's, or a PC's, whatever the test runs on. */
async function pretendPlatform(page: Page, platform: "mac" | "pc"): Promise<void> {
    await page.addInitScript(
        (name) => {
            Object.defineProperty(navigator, "platform", { get: () => name });
            Object.defineProperty(navigator, "userAgentData", { get: () => ({ platform: name }) });
        },
        platform === "mac" ? "MacIntel" : "Win32",
    );
}

/** Opens the toolkit's demo, once it's drawn: on a PC, unless the test said otherwise. */
async function openDemo(page: Page, platform: "mac" | "pc" = "pc"): Promise<void> {
    await pretendPlatform(page, platform);
    await page.goto("./?tui");
    await expect(page.locator(".cells > div")).toHaveCount(25);
}

const rows = (page: Page) => page.locator(".cells > div");

/** WCAG 2.2 AA, as axe checks it. */
async function expectAccessible(page: Page): Promise<void> {
    const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
    expect(
        results.violations.map(({ id, help, nodes }) => ({ id, help, nodes: nodes.length })),
    ).toEqual([]);
}

/** Every target's hit area (its accessible element) is 24 pixels or more, or spaced as WCAG 2.5.8 allows. */
async function expectTargetsBigEnough(page: Page): Promise<void> {
    const targets = await page
        .locator(".tui-access button, .tui-access [tabindex]")
        .evaluateAll((elements) =>
            elements.map((element, index) => {
                const { left, top, width, height } = element.getBoundingClientRect();
                return {
                    id: element.getAttribute("data-tui-id") ?? String(index),
                    box: { left, top, width, height } as Box,
                };
            }),
        );
    expect(targets.length).toBeGreaterThan(0);
    expect(spacingProblems(targets)).toEqual([]);
}

test.describe("the text-mode toolkit", () => {
    test("draws a desktop, and a status line along the bottom", async ({ page }) => {
        await openDemo(page);
        await expect(rows(page).first()).toHaveText("░".repeat(80));
        await expect(rows(page).first().locator("span").first()).toHaveClass(/\bgray on-blue\b/);
        await expect(rows(page).last()).toContainText("Alt+X Exit  F9 Colors: Default");
        // the hotkeys are underlined, not only colored
        await expect(rows(page).last().locator(".underline").first()).toHaveText("Alt+X");
        await expect(page.getByRole("region", { name: "Turbo Vision demo" })).toBeVisible();
    });

    test("has the keyboard from the start", async ({ page }) => {
        await openDemo(page);
        await page.keyboard.press("F9");
        await expect(rows(page).last()).toContainText("Colors: Authentic (lower contrast)");
    });

    test("status line items are buttons over their cells, worked by a click or their key", async ({
        page,
    }) => {
        await openDemo(page);
        const colors = page.getByRole("button", { name: "Colors: Default" });
        await expect(colors).toHaveAttribute("aria-keyshortcuts", "F9");
        await expect(page.getByRole("button", { name: "Exit" })).toHaveAttribute(
            "aria-keyshortcuts",
            "Alt+X",
        );
        // over its own cells
        const [button, line] = [await colors.boundingBox(), await rows(page).last().boundingBox()];
        expect(button?.y).toBeCloseTo(line?.y ?? -1, 0);
        expect(button?.height).toBeCloseTo(line?.height ?? -1, 0);
        // a click on the cells is a click on the button
        await colors.click();
        await expect(rows(page).last()).toContainText("Colors: Authentic (lower contrast)");
        await expect(
            page.getByRole("button", { name: "Colors: Authentic (lower contrast)" }),
        ).toBeVisible();
        await page.keyboard.press("F9");
        await expect(rows(page).last()).toContainText("Colors: Default");
    });

    test("in the authentic theme, colors as Turbo Vision had them", async ({ page }) => {
        await openDemo(page);
        await page.keyboard.press("F9");
        await expect(rows(page).first().locator("span").first()).toHaveClass(/\bblue on-gray\b/);
    });

    test("shows a Mac's Option key where a PC has Alt, and takes it", async ({ page }) => {
        await openDemo(page, "mac");
        await expect(rows(page).last()).toContainText("Opt+X Exit  F9 Colors: Default");
        await expect(page.getByRole("button", { name: "Exit" })).toHaveAttribute(
            "aria-keyshortcuts",
            "Alt+X",
        );
        await page.keyboard.press("Alt+KeyX");
        await expect(page).not.toHaveURL(/\?tui/);
    });

    test("meets WCAG 2.2 AA, as axe checks it", async ({ page }) => {
        await openDemo(page);
        await expectAccessible(page);
    });

    test("has targets big enough to hit", async ({ page }) => {
        await openDemo(page);
        await expectTargetsBigEnough(page);
    });

    test("keeps its cells big enough when the window is small (or zoomed), and scrolls", async ({
        page,
    }) => {
        await page.setViewportSize({ width: 640, height: 360 });
        await openDemo(page);
        const height = (await rows(page).first().boundingBox())?.height ?? 0;
        expect(height).toBeGreaterThanOrEqual(24);
        const box = page.locator(".tui-box");
        const [scroll, client] = await box.evaluate((element) => [
            element.scrollHeight,
            element.clientHeight,
        ]);
        expect(scroll).toBeGreaterThan(client);
        // the status line is still there to scroll to, and to click
        await page.getByRole("button", { name: "Colors: Default" }).click();
        await expect(rows(page).last()).toContainText("Colors: Authentic (lower contrast)");
        await expectTargetsBigEnough(page);
    });
});
