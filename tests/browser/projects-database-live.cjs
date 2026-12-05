'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const PORT = Number(new URL(BASE).port || 4173);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  const server = process.env.BASE_URL ? null : spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { stdio: 'ignore' });
  let browser;
  try {
    if (server) await sleep(700);
    browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => document.querySelectorAll('#menu-grid .menu-card').length >= 5 && document.getElementById('splash')?.classList.contains('hidden'), undefined, { timeout: 30000 });
    await page.locator('#menu-grid .menu-card').filter({ hasText: 'PROJECTS' }).first().click();
    await page.waitForFunction(() => Array.from(document.querySelectorAll('iframe')).some(f => f.src.includes('quolab-nexus-projects.html')), undefined, { timeout: 15000 });
    let frame = null;
    for (let attempt = 0; attempt < 50 && !frame; attempt++) {
      frame = page.frames().find(f => f.url().includes('quolab-nexus-projects.html'));
      if (!frame) await page.waitForTimeout(100);
    }
    assert.ok(frame, 'Projects module iframe must navigate');
    await frame.waitForFunction(() => {
      const grid = document.querySelector('#content .grid');
      return !!grid && grid.children.length > 0;
    }, undefined, { timeout: 30000 });
    const state = await frame.evaluate(() => ({
      cards: document.querySelectorAll('#content .grid > *').length,
      content: document.getElementById('content')?.innerText || '',
      loading: /Loading projects/i.test(document.getElementById('content')?.innerText || ''),
      empty: /No projects yet/i.test(document.getElementById('content')?.innerText || ''),
      cloudError: /No connection to the cloud/i.test(document.getElementById('content')?.innerText || '')
    }));
    assert.ok(state.cards > 0, 'Public project records must render as visible cards');
    assert.equal(state.loading, false, 'Projects must leave the loading state');
    assert.equal(state.empty, false, 'Projects must not show the empty-catalogue state when records exist');
    assert.equal(state.cloudError, false, 'Projects must not report a cloud connection error');
    console.log('PASS: Projects loads public repo_items from Supabase and renders ' + state.cards + ' cards');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    if (server) server.kill('SIGTERM');
  }
})();
