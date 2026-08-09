/**
 * mmallcar.com title scraper for the Telegram title pool.
 * Uses Playwright when installed locally/VPS — not available on Cloudflare Workers.
 *
 * Install locally: npm run titles:sync-deps
 */

type PlaywrightModule = {
  chromium: {
    launch: (options?: {
      headless?: boolean;
      args?: string[];
    }) => Promise<Browser>;
  };
};

type Browser = {
  newContext: (options?: Record<string, unknown>) => Promise<BrowserContext>;
  close: () => Promise<void>;
};

type BrowserContext = {
  addCookies: (cookies: Array<Record<string, unknown>>) => Promise<void>;
  newPage: () => Promise<Page>;
};

type Page = {
  setDefaultTimeout: (ms: number) => void;
  goto: (url: string, options?: Record<string, unknown>) => Promise<unknown>;
  waitForTimeout: (ms: number) => Promise<void>;
  waitForSelector: (selector: string, options?: Record<string, unknown>) => Promise<unknown>;
  getByRole: (
    role: string,
    options?: { name?: string | RegExp },
  ) => { first: () => Locator };
  locator: (
    selector: string,
  ) => {
    filter: (opts: { hasText?: RegExp }) => {
      first: () => Locator;
      count: () => Promise<number>;
      nth: (i: number) => Locator;
    };
  };
  evaluate: <T>(fn: () => T | Promise<T>) => Promise<T>;
};

type Locator = {
  isVisible: () => Promise<boolean>;
  click: (options?: Record<string, unknown>) => Promise<void>;
};

const SOURCE_URL = "https://mmallcar.com/";
const MYANMAR_RE = /[\u1000-\u109F]/;
const SKIP_TITLES = new Set([
  "mmallcar",
  "vpn ပိတ်ပါ",
  "ကြည့်ရှုရန် နှိပ်ပါ",
  "အမျိုးအစားရွေးချယ်ရန်",
]);

export type MmallcarScrapeResult = {
  titles: string[];
  pagesVisited: number;
  sourceUrl: string;
  durationMs: number;
};

function normalizeTitle(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

function isUsableBurmeseTitle(title: string): boolean {
  if (!title || title.length < 2 || title.length > 500) return false;
  if (!MYANMAR_RE.test(title)) return false;
  if (SKIP_TITLES.has(title.toLowerCase())) return false;
  if (/\(\s*[\d,]+\s*\)\s*$/.test(title) && title.length < 40) return false;
  return true;
}

async function loadPlaywright(): Promise<PlaywrightModule> {
  // Avoid static/dynamic import literals so OpenNext/webpack do not bundle Playwright.
  try {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval, no-new-func
    const loader = new Function("return import('playwright')") as () => Promise<PlaywrightModule>;
    return await loader();
  } catch {
    throw new Error(
      "Playwright is not installed in this environment. On a local/VPS host run: npm run titles:sync-deps. Title sync is not supported on Cloudflare Workers.",
    );
  }
}

async function dismissGates(page: Page): Promise<void> {
  for (const label of ["ကြည့်ရှုရန် နှိပ်ပါ", "I am 18", "Enter"]) {
    const btn = page.getByRole("button", { name: label }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click({ timeout: 3000 }).catch(() => undefined);
      await page.waitForTimeout(400);
    }
  }

  const vpnBtn = page.getByRole("button", { name: /VPN ပိတ်ပြီးပါက နှိပ်ပါ/i }).first();
  if (await vpnBtn.isVisible().catch(() => false)) {
    await vpnBtn.click({ timeout: 3000 }).catch(() => undefined);
    await page.waitForTimeout(400);
  }

  const overlayButtons = page.locator("button, a, div[role='button']").filter({
    hasText: /VPN ပိတ်ပြီးပါက|ကြည့်ရှုရန် နှိပ်ပါ/,
  });
  const count = await overlayButtons.count();
  for (let i = 0; i < Math.min(count, 3); i += 1) {
    const el = overlayButtons.nth(i);
    if (await el.isVisible().catch(() => false)) {
      await el.click({ timeout: 2000 }).catch(() => undefined);
    }
  }
}

async function collectTitlesFromDom(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const texts: string[] = [];
    const selectors = [
      ".video-card h3",
      ".video-card .video-title",
      ".video-card h2",
      "h3.video-title",
      ".grid h3",
      "article h3",
      "a h3",
    ];
    for (const selector of selectors) {
      for (const node of Array.from(document.querySelectorAll(selector))) {
        const text = (node.textContent || "").replace(/\s+/g, " ").trim();
        if (text) texts.push(text);
      }
    }
    return texts;
  });
}

async function scrollAndCollect(page: Page, maxRounds = 40): Promise<string[]> {
  const seen = new Set<string>();
  let staleRounds = 0;

  for (let round = 0; round < maxRounds; round += 1) {
    const batch = await collectTitlesFromDom(page);
    let added = 0;
    for (const raw of batch) {
      const title = normalizeTitle(raw);
      if (!isUsableBurmeseTitle(title)) continue;
      if (seen.has(title)) continue;
      seen.add(title);
      added += 1;
    }

    await page.evaluate(() => window.scrollBy(0, Math.max(window.innerHeight, 800)));
    await page.waitForTimeout(700);

    const more = page
      .locator("button, a")
      .filter({ hasText: /ပိုမို|နောက်ထပ်|Load more|Next|More/i })
      .first();
    if (await more.isVisible().catch(() => false)) {
      await more.click({ timeout: 2000 }).catch(() => undefined);
      await page.waitForTimeout(900);
    }

    if (added === 0) {
      staleRounds += 1;
      if (staleRounds >= 4) break;
    } else {
      staleRounds = 0;
    }
  }

  return [...seen];
}

/**
 * Headless scrape of mmallcar.com listing titles for the Telegram title pool.
 */
export async function scrapeMmallcarTitles(options?: {
  maxRounds?: number;
  timeoutMs?: number;
}): Promise<MmallcarScrapeResult> {
  const started = Date.now();
  const timeoutMs = options?.timeoutMs ?? 90_000;
  const maxRounds = options?.maxRounds ?? 40;

  let browser: Browser | null = null;
  try {
    const { chromium } = await loadPlaywright();
    browser = await chromium.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
    const context = await browser.newContext({
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
      locale: "my-MM",
      viewport: { width: 1280, height: 900 },
    });
    await context.addCookies([
      {
        name: "adult_consent",
        value: "accepted",
        domain: "mmallcar.com",
        path: "/",
      },
    ]);

    const page = await context.newPage();
    page.setDefaultTimeout(timeoutMs);
    await page.goto(SOURCE_URL, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    await page.waitForTimeout(1200);
    await dismissGates(page);

    await page
      .waitForSelector(".video-card, h3, .grid", { timeout: 20_000 })
      .catch(() => undefined);
    await dismissGates(page);

    const titles = await scrollAndCollect(page, maxRounds);

    return {
      titles,
      pagesVisited: 1,
      sourceUrl: SOURCE_URL,
      durationMs: Date.now() - started,
    };
  } finally {
    await browser?.close().catch(() => undefined);
  }
}
