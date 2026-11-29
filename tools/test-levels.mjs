// 用 playwright-core 驱动本机 Chrome（CDP），不依赖 --screenshot / --dump-dom
// 用法：node tools/test-levels.mjs [level=320] [level=300] ...
import { chromium } from 'playwright-core';

const BASE = 'http://127.0.0.1:8123/';
const args = process.argv.slice(2);
const jobs = [];
if (args.length === 0) {
  for (const lv of [2, 6, 4, 5, 1, 3]) jobs.push({ level: lv, t: 320 });
} else {
  for (const a of args) {
    const [lv, t] = a.split('=');
    jobs.push({ level: Number(lv), t: Number(t || 320) });
  }
}

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});

let fails = 0;
for (const job of jobs) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const url = `${BASE}?level=${job.level}&autostart=1&debug=1&demo=1&t=${job.t}`;
  let text = '';
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(
      () => document.querySelector('#debug') && document.querySelector('#debug').textContent.includes('state='),
      null,
      { timeout: 90000 },
    );
    text = await page.textContent('#debug');
  } catch (e) {
    const errBox = await page.$('#error');
    const errText = errBox ? (await errBox.textContent()).slice(0, 300) : '';
    console.log(`L${job.level}: TIMEOUT/ERROR ${e.message.slice(0, 120)} ${errText ? '| err: ' + errText : ''}`);
    fails += 1;
    await page.close();
    continue;
  }
  const m = text.match(/t=([\d.]+)s\s+wave=(\d+)\/(\d+)\s+zombies=(\d+)\s+suns=(\d+)\s+sun=(\d+)\s+state=(\w+)/);
  if (m) {
    const ok = m[7] === 'won';
    if (!ok) fails += 1;
    console.log(`L${job.level}: ${ok ? 'PASS' : 'FAIL'}  t=${m[1]}s  wave=${m[2]}/${m[3]}  zombies=${m[4]}  sun=${m[6]}  state=${m[7]}`);
    if (!ok) {
      const info = await page.evaluate(() => {
        const g = window.__game;
        if (!g) return null;
        return {
          plants: g.plants.map((p) => `${p.type}@${p.col},${p.lane} hp${Math.round(p.hp)}`),
          zombies: g.zombies.filter((z) => !z.dead).map((z) => `${z.type}@x${z.x.toFixed(1)},l${z.lane} hp${Math.round(z.hp)}`),
          walls: g.terrain && g.terrain.walls ? [...g.terrain.walls.values()].map((w) => `w${w.col},${w.lane} hp${Math.round(w.hp)}${w.laddered ? ' laddered' : ''}`) : [],
          flooded: g.terrain ? g.terrain.flooded : null,
        };
      });
      if (info) {
        console.log('   plants : ' + info.plants.join(' | '));
        console.log('   zombies: ' + info.zombies.join(' | '));
        if (info.walls.length) console.log('   walls  : ' + info.walls.join(' | '));
        if (info.flooded !== null) console.log('   flooded: ' + info.flooded);
      }
    }
  } else {
    fails += 1;
    console.log(`L${job.level}: UNPARSEABLE "${text.slice(0, 120)}"`);
  }
  await page.close();
}

await browser.close();
console.log(fails === 0 ? 'ALL PASS' : `${fails} FAILED`);
process.exit(fails === 0 ? 0 : 1);
