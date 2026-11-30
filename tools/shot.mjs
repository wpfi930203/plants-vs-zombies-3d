import { chromium } from "playwright-core";
const [url, out, waitMs] = process.argv.slice(2);
const b = await chromium.launch({ channel: "chrome", headless: true, args: ["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"] });
const page = await b.newPage({ viewport: { width: 1600, height: 900 } });
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(Number(waitMs || 3500));
await page.screenshot({ path: out });
await b.close();
console.log("shot ->", out);
