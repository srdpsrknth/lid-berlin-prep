// Re-creates the PNG icons from src/icons/icon.svg. Needs CHROME pointing to a Chrome binary.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
const dir = new URL('../src/icons/', import.meta.url).pathname;
const svg = readFileSync(dir + 'icon.svg', 'utf8');
const b = await chromium.launch({ executablePath: process.env.CHROME });
for (const [name, size, scale] of [['icon-192', 192, 1], ['icon-512', 512, 1], ['apple-touch-icon', 180, 1], ['maskable-512', 512, 0.8]]) {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<style>body{margin:0;background:#1B4A84;display:grid;place-items:center;height:100vh}svg{width:${size * scale}px;height:${size * scale}px;display:block}</style>${svg}`);
  await p.screenshot({ path: `${dir}${name}.png` });
}
await b.close();
