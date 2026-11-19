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

  for (const key of ["g", "f", "Space", "f", "u", "r", "c", "Numpad9"])
    await page.keyboard.press(key);

  await page.waitForTimeout(150);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
}
