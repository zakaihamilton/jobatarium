import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { chromium } from "@playwright/test";

test("metric borders follow the grid columns at each breakpoint", async () => {
  const css = (
    await readFile(new URL("../../src/app/globals.css", import.meta.url), "utf8")
  ).replace(/^@import[^;]+;/gm, "");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const [width, left, top] of [
      [1440, [0, 1, 1, 1, 0, 1, 1], [0, 0, 0, 0, 1, 1, 1]],
      [800, [0, 1, 1, 0, 1, 1, 0], [0, 0, 0, 1, 1, 1, 1]],
      [390, [0, 1, 0, 1, 0, 1, 0], [0, 0, 1, 1, 1, 1, 1]],
    ]) {
      await page.setViewportSize({ width, height: 900 });
      await page.setContent(
        `<style>${css}</style><div class="preview-metrics">${'<div class="preview-metric">Metric</div>'.repeat(7)}</div>`,
      );
      const borders = await page.locator(".preview-metric").evaluateAll((elements) =>
        elements.map((element) => {
          const style = getComputedStyle(element);
          return [parseFloat(style.borderLeftWidth), parseFloat(style.borderTopWidth)];
        }),
      );
      assert.deepEqual(
        borders.map(([value]) => value),
        left,
        `left borders at ${width}px`,
      );
      assert.deepEqual(
        borders.map(([, value]) => value),
        top,
        `top borders at ${width}px`,
      );
    }
  } finally {
    await browser.close();
  }
});
