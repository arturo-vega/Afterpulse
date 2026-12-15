import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

let browser;

try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME,
  });

  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });

  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("http://localhost:5173");
  await page.waitForTimeout(700);
  await page.screenshot({ path: "/tmp/play.png" });
  await page.keyboard.press("Enter");

  for (const key of [
    "m",
    "Escape",
    "i",
    "Shift+Slash",
    "Escape",
    "Escape",
    "x",
    "ArrowRight",
    "x",
  ]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(90);

    if (key === "m" || key === "Shift+Slash" || key === "ArrowRight")
      await page.screenshot({ path: "/tmp/afterpulse-" + key + ".png" });
  }

  for (const key of ["g", "f", "Space", "f", "u", "r", "c", "Numpad9"])
    await page.keyboard.press(key);

  await page.waitForTimeout(150);
  await page.reload();
  await page.keyboard.press("Enter");

  for (const key of [
    "ArrowRight",
    "Numpad3",
    "g",
    "ArrowDown",
    "ArrowDown",
    "Enter",
    "Escape",
    "m",
    "Enter",
  ]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(85);
  }

  await page.screenshot({ path: "/tmp/afterpulse-treatment.png" });

  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
}
