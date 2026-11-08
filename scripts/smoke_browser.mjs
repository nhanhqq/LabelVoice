#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const base = process.argv[2]?.replace(/\/$/, '');
const browser = process.env.LV_BROWSER_BIN;
if (!base || !browser) {
  throw new Error('Usage: LV_BROWSER_BIN=/path/to/chromium node scripts/smoke_browser.mjs https://website-url');
}

const profile = await mkdtemp(join(tmpdir(), 'labelvoice-browser-smoke-'));
const portProbe = createServer();
const debugPort = await new Promise((resolve, reject) => {
  portProbe.once('error', reject);
  portProbe.listen(0, '127.0.0.1', () => {
    const port = portProbe.address().port;
    portProbe.close(() => resolve(port));
  });
});
let chrome;
let socket;

async function waitFor(check, description, attempts = 100) {
  for (let i = 0; i < attempts; i++) {
    try {
      const value = await check();
      if (value) return value;
    } catch { /* Browser and API may still be starting. */ }
    await delay(100);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

try {
  const health = await waitFor(async () => {
    const response = await fetch(`${base}/v1/health`);
    return response.ok ? response.json() : null;
  }, 'the deployed HTTPS API');
  if (health.status !== 'ok') throw new Error('Health endpoint returned an unexpected response');

  chrome = spawn(browser, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--remote-allow-origins=*', `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profile}`, `${base}/`,
  ], { stdio: 'ignore' });

  const page = await waitFor(async () => {
    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
    return targets.find((target) => target.type === 'page');
  }, 'a Chromium page target');
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    const waiter = pending.get(message.id);
    if (waiter) {
      pending.delete(message.id);
      waiter(message);
    }
  });
  async function command(method, params = {}) {
    const id = nextId++;
    const resultPromise = new Promise((resolve) => pending.set(id, resolve));
    socket.send(JSON.stringify({ id, method, params }));
    const result = await resultPromise;
    if (result.error || result.result?.exceptionDetails) {
      throw new Error(JSON.stringify(result.error || result.result.exceptionDetails));
    }
    return result.result;
  }
  async function evaluate(expression) {
    const result = await command('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    return result?.result?.value;
  }

  await waitFor(async () => evaluate("document.querySelector('#connection-state')?.innerText.includes('API sẵn sàng')"), 'website initialization');
  const attribution = await evaluate("document.querySelector('.footer-small a')?.href");
  if (attribution !== 'https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/') {
    throw new Error('Open Food Facts attribution/license link is missing or points to the wrong document');
  }
  await evaluate("document.querySelector('#gtin-input').value='123'; document.querySelector('#lookup-form').requestSubmit(); true");
  const invalid = await evaluate("({error:document.querySelector('#lookup-error').textContent, invalid:document.querySelector('#gtin-input').getAttribute('aria-invalid')})");
  if (!invalid.error.includes('số kiểm tra hợp lệ') || invalid.invalid !== 'true') {
    throw new Error('Invalid GTIN feedback did not render with its accessible error state');
  }

  await evaluate("document.querySelector('#gtin-input').value='000000000000'; document.querySelector('#lookup-form').requestSubmit(); new Promise(r=>setTimeout(r,700))");
  const found = await evaluate("({status:document.querySelector('#result-status').textContent, card:document.querySelector('#product-card').innerText})");
  if (!found.card.includes('Sản phẩm minh họa (TEST ONLY)') || !found.card.includes('Fixture tổng hợp')) {
    throw new Error('AWS synthetic fixture was not rendered as test-only data');
  }

  await evaluate("document.querySelector('#gtin-input').value='4006381333931'; document.querySelector('#lookup-form').requestSubmit(); new Promise(r=>setTimeout(r,700))");
  const miss = await evaluate("document.querySelector('#result-status').textContent");
  if (!miss.includes('không có nghĩa sản phẩm không tồn tại')) {
    throw new Error('Unknown catalogue result did not preserve the limited-source meaning');
  }

  const conflictProduct = {
    gtin: '4006381333931',
    data_mode: 'open_food_facts',
    freshness: { source_fetched_at: '2026-11-08T10:00:00Z', stale: false },
    fields: {
      name: { value: 'Bánh thử nghiệm', evidence_state: 'PRESENT', source_refs: ['off:4006381333931:1'], warnings: [], alternatives: [] },
      ingredients_text: {
        value: null,
        evidence_state: 'CONFLICT',
        source_refs: ['off:4006381333931:1', 'review:2'],
        warnings: ['CONFLICTING_EVIDENCE'],
        alternatives: [
          { value: 'Bột mì, đường', source_ref: 'off:4006381333931:1' },
          { value: 'Bột mì, đường, sữa', source_ref: 'review:2' },
        ],
      },
      nutrition: {
        value: {
          'energy-kcal_100g': 340, 'energy-kcal_unit': 'kcal',
          fat_100g: 8, fat_unit: 'g/100g',
          sugars_100ml: 5, sugars_unit: 'g/100ml',
        },
        evidence_state: 'PRESENT', source_refs: ['off:4006381333931:1'], warnings: [], alternatives: [],
      },
    },
  };
  const mockBody = JSON.stringify(conflictProduct);
  const installMock = `window.__originalFetch=window.fetch.bind(window); window.fetch=(input, init)=>String(input).startsWith('/v1/products/')?Promise.resolve(new Response(${JSON.stringify(mockBody)},{status:200,headers:{'Content-Type':'application/json'}})):window.__originalFetch(input,init); document.querySelector('#gtin-input').value='4006381333931'; document.querySelector('#lookup-form').requestSubmit(); new Promise(r=>setTimeout(r,500))`;
  await evaluate(installMock);
  const evidence = await evaluate("document.querySelector('#product-card').innerText");
  if (!evidence.includes('Các nguồn không thống nhất') || !evidence.includes('Bột mì, đường, sữa')
      || !evidence.includes('Năng lượng: 340 kcal / 100 g') || !evidence.includes('Chất béo: 8 g / 100 g')) {
    throw new Error('Conflict alternatives or per-100g nutrition values were not rendered clearly');
  }
  if (!evidence.includes('Đường: 5 g / 100 ml')) {
    throw new Error('Per-100ml beverage nutrition values were not rendered with their correct basis');
  }

  const cameraOnLoad = await evaluate("({visible:!document.querySelector('#camera-region').hidden, button:!document.querySelector('#start-camera').hidden})");
  if (cameraOnLoad.visible || !cameraOnLoad.button) throw new Error('Camera should remain off until requested');

  await command('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  const mobileLayout = await evaluate("({width:window.innerWidth,scroll:document.documentElement.scrollWidth})");
  if (mobileLayout.scroll > mobileLayout.width) throw new Error('Mobile page overflows horizontally');
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  const desktopLayout = await evaluate("({width:window.innerWidth,scroll:document.documentElement.scrollWidth})");
  if (desktopLayout.scroll > desktopLayout.width) throw new Error('Desktop page overflows horizontally');

  console.log(JSON.stringify({ browser: 'Chromium', https: 'PASS', invalid_gtin: 'PASS', synthetic_lookup: 'PASS', unknown_lookup: 'PASS', conflicts: 'PASS', nutrition_units: 'PASS', camera_off_by_default: 'PASS', mobile_layout: 'PASS', desktop_layout: 'PASS' }));
} finally {
  if (socket) socket.close();
  if (chrome && chrome.exitCode === null) {
    chrome.kill('SIGTERM');
    await Promise.race([new Promise((resolve) => chrome.once('exit', resolve)), delay(3000)]);
    if (chrome.exitCode === null) chrome.kill('SIGKILL');
  }
  await rm(profile, { recursive: true, force: true });
}
