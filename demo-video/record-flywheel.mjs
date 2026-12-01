import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.FRONTEND_URL || "http://localhost:5173/";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const run = async () => {
  const EXE =
    process.env.CHROME_PATH ||
    "/home/sirotonini/.cache/ms-playwright/chromium-1223/chrome-linux64/chrome";
  const videoDir = mkdtempSync(join(tmpdir(), "flywheel-rec-"));
  console.log("recording into", videoDir);

  const browser = await chromium.launch({ headless: true, executablePath: EXE });
  // A fresh context with recordVideo. The .webm is finalized on context.close().
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
    recordVideo: { dir: videoDir, size: { width: 1440, height: 900 } },
  });
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") console.log("PAGE-ERR:", m.text());
  });

  // login
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForSelector("text=zetlar · super-admin", { timeout: 15000 });
  await page.getByText("zetlar · super-admin").click();
  await page.waitForSelector('aside [aria-label="Overview"]', { timeout: 15000 });

  // go to Capital Flywheel
  const fly = page.locator('aside [aria-label="Capital Flywheel"]').first();
  await fly.waitFor({ state: "visible", timeout: 10000 });
  await fly.click();
  // park the cursor so the sidebar collapses
  await page.mouse.move(1200, 700);

  await page.waitForSelector("text=/Follow one loan/i", { timeout: 15000 });
  const playBtn = page.locator('button:has-text("Play")').first();
  await playBtn.waitFor({ state: "visible", timeout: 10000 });

  // let the ring + data settle
  await sleep(1200);

  // first cycle
  await playBtn.click();
  console.log("Play #1");
  await sleep(5500);

  // second cycle
  await playBtn.click();
  console.log("Play #2");
  await sleep(5500);

  // close the context so Playwright finalizes the .webm
  const video = page.video();
  await ctx.close();
  await browser.close();

  let webm = video ? await video.path() : null;
  if (!webm) {
    const files = readdirSync(videoDir).filter((f) => f.endsWith(".webm"));
    if (files.length) webm = join(videoDir, files[0]);
  }
  if (!webm) {
    console.error("NO WEBM PRODUCED");
    process.exit(1);
  }
  console.log("WEBM:", webm);
};

run().catch((e) => {
  console.error("RECORD FAILED:", e);
  process.exit(1);
});
