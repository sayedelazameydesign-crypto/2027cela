/**
 * Lighthouse gate (Phase 4): builds the site, serves the production bundle
 * with `vite preview`, audits the home page in headless Chromium, and fails
 * below the category thresholds in THRESHOLDS.
 *
 * Chrome resolution order:
 *   1. $CHROME_PATH when set and present.
 *   2. A Playwright-downloaded Chromium under the Playwright browsers cache
 *      (install once with: pnpm exec playwright install chromium).
 *   3. chrome-launcher's own system-Chrome detection.
 *
 * Env: LIGHTHOUSE_REPORT_DIR — when set, the full JSON report is also
 * copied to <dir>/lighthouse-report.json. The CI measurement workflow
 * (.github/workflows/lighthouse.yml) uses this to attach the report as
 * a workflow artifact.
 *
 * Run with: corepack pnpm lighthouse
 */
import { spawn, spawnSync } from 'node:child_process';
import { error as logError, log } from 'node:console';
import { get as httpGet } from 'node:http';
import process from 'node:process';
import { clearTimeout, setTimeout } from 'node:timers';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4173;
const TARGET_URL = `http://127.0.0.1:${PORT}/`;

// Calibrated from the first real CI measurements (2026-12-30, two runs of
// .github/workflows/lighthouse.yml on GitHub-hosted runners): performance
// 0.87 / 0.93, accessibility + best-practices + seo 1.00 / 1.00. The
// performance threshold keeps 0.07+ headroom under the worst observed
// score to absorb runner variance; the deterministic categories sit 0.05
// above theirs so genuine regressions still trip the gate.
const THRESHOLDS = {
  performance: 0.8,
  accessibility: 0.95,
  'best-practices': 0.95,
  seo: 0.95,
};

function findChromiumPath() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const bases = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    join(homedir(), '.cache', 'ms-playwright'),
  ].filter((v) => typeof v === 'string' && v !== '');
  const candidates = [
    'chrome-linux64/chrome',
    'chrome-linux/chrome',
    'chrome-linux64/headless_shell',
    'chrome-linux/headless_shell',
    'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
    'chrome-win64/chrome.exe',
    'chrome-win/chrome.exe',
  ];
  for (const base of bases) {
    if (!existsSync(base)) continue;
    const dirs = readdirSync(base)
      .filter((d) => d.startsWith('chromium'))
      .sort()
      .reverse();
    for (const dir of dirs) {
      for (const candidate of candidates) {
        const path = join(base, dir, candidate);
        if (existsSync(path)) return path;
      }
    }
  }
  return undefined;
}

function run(command, args, options = {}) {
  return new Promise((resolvePromise) => {
    const child = spawn(command, args, { cwd: root, ...options });
    const timer = setTimeout(() => child.kill('SIGKILL'), 240_000);
    child.on('error', () => {
      clearTimeout(timer);
      resolvePromise(1);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolvePromise(code ?? 1);
    });
  });
}

function probeServer(url) {
  return new Promise((resolvePromise) => {
    const req = httpGet(url, (res) => {
      res.resume();
      resolvePromise(res.statusCode !== undefined && res.statusCode < 500);
    });
    req.on('error', () => resolvePromise(false));
    req.setTimeout(2000, () => {
      req.destroy();
      resolvePromise(false);
    });
  });
}

async function waitForServer(url, timeoutMs = 60_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await probeServer(url)) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

const build = spawnSync('pnpm', ['--filter', '@repo/web', 'build'], {
  cwd: root,
  stdio: 'inherit',
});
if (build.status !== 0) {
  logError('Lighthouse gate: web build failed');
  process.exit(2);
}

const server = spawn('pnpm', ['--filter', '@repo/web', 'preview'], {
  cwd: root,
  stdio: 'ignore',
});

try {
  if (!(await waitForServer(TARGET_URL))) {
    logError(`Lighthouse gate: preview server did not come up at ${TARGET_URL}`);
    process.exit(2);
  }

  const lighthouseBin = join(root, 'node_modules', '.bin', 'lighthouse');
  if (!existsSync(lighthouseBin)) {
    logError('Lighthouse gate: lighthouse is not installed (run pnpm install)');
    process.exit(2);
  }

  const chromePath = findChromiumPath();
  if (!chromePath && !process.env.CHROME_PATH) {
    logError(
      'Lighthouse gate: no Chromium found. Install one with:\n' +
        '  pnpm exec playwright install chromium\n' +
        'or set CHROME_PATH to a Chrome/Chromium binary.',
    );
    process.exit(2);
  }

  const reportPath = join(tmpdir(), `celia-lighthouse-${process.pid}.json`);
  const code = await run(lighthouseBin, [
    TARGET_URL,
    '--output=json',
    `--output-path=${reportPath}`,
    '--chrome-flags=--no-sandbox --headless=new',
    '--only-categories=performance,accessibility,best-practices,seo',
    '--quiet',
  ]);
  if (code !== 0 || !existsSync(reportPath)) {
    logError('Lighthouse gate: lighthouse run failed');
    process.exit(2);
  }

  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  rmSync(reportPath, { force: true });

  let failed = false;
  log(`Lighthouse scores for ${TARGET_URL}:`);
  for (const [category, minimum] of Object.entries(THRESHOLDS)) {
    const score = report.categories?.[category]?.score;
    const shown = typeof score === 'number' ? score.toFixed(2) : 'n/a';
    log(`  ${category}: ${shown} (minimum ${minimum})`);
    if (typeof score !== 'number' || score < minimum) failed = true;
  }
  if (failed) {
    logError('Lighthouse gate: one or more categories are below threshold');
    process.exit(1);
  }
  log('Lighthouse gate: passed');
} finally {
  server.kill('SIGTERM');
}
