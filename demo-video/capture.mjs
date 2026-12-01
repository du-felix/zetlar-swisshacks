import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(__dirname, "public", "shots");
const BASE = process.env.FRONTEND_URL || "http://localhost:5173/";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(page, name, opts = {}) {
  const path = join(SHOTS, name);
  await page.screenshot({ path, ...opts });
  console.log("saved", path, opts.fullPage ? "(full)" : "");
}

// Click a sidebar nav item. The redesigned sidebar is an icon rail (labels live
// in the DOM but are visually collapsed); buttons carry an aria-label we target.
// The sidebar expands on hover, so after clicking we move the pointer well into
// the main content and let it collapse back to the rail before screenshotting.
async function nav(page, label) {
  const btn = page.locator(`aside [aria-label="${label}"]`).first();
  await btn.waitFor({ state: "visible", timeout: 10000 });
  await btn.click();
  // Park the cursor away from the sidebar so it collapses.
  await page.mouse.move(1200, 700);
  await sleep(500);
}

const run = async () => {
  const EXE =
    process.env.CHROME_PATH ||
    "/home/sirotonini/.cache/ms-playwright/chromium-1223/chrome-linux64/chrome";
  const browser = await chromium.launch({ headless: true, executablePath: EXE });
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    colorScheme: "light",
  });
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") console.log("PAGE-ERR:", m.text());
  });
  page.on("requestfailed", (r) =>
    console.log("REQ-FAIL:", r.url(), r.failure()?.errorText),
  );

  // 1. login page
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForSelector("text=zetlar · super-admin", { timeout: 15000 });

  // 2. enter the operator cockpit (super-admin)
  await page.getByText("zetlar · super-admin").click();
  await page.waitForSelector('aside [aria-label="Overview"]', { timeout: 15000 });

  // 3. Overview — viewport screenshot (NOT full page)
  await sleep(2200);
  await shot(page, "overview.png");

  // 4. Pipeline — stat tiles + filters + invoice table (viewport only)
  await nav(page, "Pipeline");
  await page
    .waitForSelector("text=/Open exposure/i", { timeout: 15000 })
    .catch(() => console.log("pipeline stat tile not found"));
  await page
    .waitForSelector("text=/INV-20\\d\\d/", { timeout: 15000 })
    .catch(() => console.log("no invoice rows found"));
  await sleep(1400);
  await shot(page, "pipeline.png");

  // 5. Invoice Detail — open a financed deal (INV-2041) from the pipeline. This
  // is now a FULL PAGE (navigate), not a slide-over.
  let opened = false;
  const financedRow = page.locator('button:has-text("INV-2041")').first();
  if (await financedRow.count()) {
    await financedRow.click();
    opened = true;
  } else {
    const firstRow = page.locator('button:has-text("INV-20")').first();
    if (await firstRow.count()) {
      await firstRow.click();
      opened = true;
    }
  }
  if (!opened) console.log("could not open an invoice detail");

  // The underwriting report loads async (getUnderwriting); wait for the verdict
  // to replace the "Loading assessment…" spinner.
  await page
    .waitForSelector("text=/APPROVE|DECLINE|REVIEW/", { timeout: 15000 })
    .catch(() => console.log("underwriting verdict not found"));
  await page.mouse.move(1200, 700);
  await sleep(1600);
  await shot(page, "invoice.png");

  // full Invoice Detail page top-to-bottom (verdict, gates, risk, on-chain trail)
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(400);
  await shot(page, "invoice-full.png", { fullPage: true });
  await page.evaluate(() => window.scrollTo(0, 0));

  // 6. Agent — control + "Armed" + stat tiles + top of activity feed
  await nav(page, "Agent");
  await page
    .waitForSelector("text=/Agent control/i", { timeout: 15000 })
    .catch(() => console.log("agent header selector not found, continuing"));
  await page
    .waitForSelector("text=/Armed|Paused/i", { timeout: 10000 })
    .catch(() => {});
  await sleep(2000);
  await shot(page, "agent.png"); // viewport only — top of the agent page

  // full page incl. whole activity feed + performance table
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(400);
  await shot(page, "agent-feed.png", { fullPage: true });
  await page.evaluate(() => window.scrollTo(0, 0));

  // 7. Capital Flywheel — ring + KPIs + "Follow one loan" + live feed
  await nav(page, "Capital Flywheel");
  await page
    .waitForSelector("text=/Follow one loan/i", { timeout: 15000 })
    .catch(() => console.log("flywheel 'Follow one loan' not found"));
  await page
    .waitForSelector('button:has-text("Play")', { timeout: 10000 })
    .catch(() => console.log("flywheel Play button not found"));
  await page.mouse.move(1200, 700);
  await sleep(1600);
  await shot(page, "flywheel.png");

  await browser.close();
  console.log("DONE");
};

run().catch((e) => {
  console.error("CAPTURE FAILED:", e);
  process.exit(1);
});
