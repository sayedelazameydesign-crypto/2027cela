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
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4173;
const TARGET_URL = `http://127.0.0.1:${PORT}/`;

// Calibrated from real CI measurements on GitHub-hosted runners.
// 2026-12-30 (main, before the inner pages existed): performance
// 0.87 / 0.93, accessibility + best-practices + seo 1.00 / 1.00.
// 2027-01-01 (this branch): the inner-page rules were moved out of the
// shared stylesheet, and the home page went from 0.84 to 0.91 / 0.95.
// The performance threshold keeps ~0.11 headroom under the worst observed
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

/**
 * The audits that dragged a category below its threshold: every audit in the
 * category that did not score 1.0, with the audits that carry the most
 * weight first.
 */
function failingAudits(report, category) {
  const refs = report.categories?.[category]?.auditRefs ?? [];
  const rows = [];
  for (const ref of refs) {
    const audit = report.audits?.[ref.id];
    if (!audit || typeof audit.score !== 'number') continue;
    if (audit.scoreDisplayMode === 'notApplicable' || audit.scoreDisplayMode === 'manual') continue;
    if (audit.score >= 1) continue;
    rows.push({ weight: ref.weight ?? 0, id: ref.id, title: audit.title, score: audit.score });
  }
  return rows
    .sort((a, b) => b.weight - a.weight || a.score - b.score)
    .map((row) => `${row.id} "${row.title}" score ${row.score} (weight ${row.weight})`);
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

  // Keep the full report for the workflow artifact, so a failure can be
  // inspected without re-running the audit.
  if (process.env.LIGHTHOUSE_REPORT_DIR) {
    const dir = process.env.LIGHTHOUSE_REPORT_DIR;
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'lighthouse-report.json'), JSON.stringify(report, null, 2));
  }

  let failed = false;
  const failures = [];
  log(`Lighthouse scores for ${TARGET_URL}:`);
  for (const [category, minimum] of Object.entries(THRESHOLDS)) {
    const score = report.categories?.[category]?.score;
    const shown = typeof score === 'number' ? score.toFixed(2) : 'n/a';
    log(`  ${category}: ${shown} (minimum ${minimum})`);
    if (typeof score !== 'number' || score < minimum) {
      failed = true;
      failures.push({ category, score: shown, minimum, audits: failingAudits(report, category) });
    }
  }
  // The core metrics behind the performance score. A score alone says
  // "something got slower"; the metrics say what to look at.
  const metrics = report.audits?.metrics?.details?.items?.[0];
  if (metrics) {
    log('  metrics:');
    for (const [key, label] of [
      ['firstContentfulPaint', 'FCP'],
      ['largestContentfulPaint', 'LCP'],
      ['totalBlockingTime', 'TBT'],
      ['cumulativeLayoutShift', 'CLS'],
      ['speedIndex', 'SI'],
    ]) {
      if (typeof metrics[key] === 'number') {
        log(`    ${label}: ${Math.round(metrics[key])} ms`);
      }
    }
  }
  if (failed) {
    // Name the audits that dragged the category down. A bare "below
    // threshold" tells nobody what to fix, and the step log is the only
    // place this information exists.
    for (const failure of failures) {
      const detail = failure.audits.length
        ? failure.audits.join(' | ')
        : 'no weighted audit scored below 1.0';
      const message = `${failure.category} ${failure.score} < ${failure.minimum}: ${detail}`;
      logError(`::error title=Lighthouse ${failure.category}::${message}`);
      logError(message);
    }
    logError('Lighthouse gate: one or more categories are below threshold');
    process.exit(1);
  }
  log('Lighthouse gate: passed');
} finally {
  server.kill('SIGTERM');
}
