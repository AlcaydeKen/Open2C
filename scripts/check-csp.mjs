import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dist = 'dist';
const indexHtmlPath = join(dist, 'index.html');
const failures = [];

if (!existsSync(indexHtmlPath)) {
  console.error('CSP check failed: dist/index.html does not exist. Run vite build first.');
  process.exit(1);
}

const html = readFileSync(indexHtmlPath, 'utf8');

// Inline scripts and inline styles would require 'unsafe-inline' in the CSP.
const scriptTags = html.match(/<script\b[^>]*>/gi) ?? [];
for (const tag of scriptTags) {
  if (!/\bsrc\s*=/.test(tag)) {
    failures.push('dist/index.html has an inline <script> tag. External script files are required.');
  }
}
if (/<style\b/i.test(html)) {
  failures.push('dist/index.html has an inline <style> block. External CSS is required.');
}
if (/\sstyle\s*=\s*["']/i.test(html)) {
  failures.push('dist/index.html has an inline style attribute.');
}

// Scan built JavaScript for patterns that need 'unsafe-eval'.
const assetsDir = join(dist, 'assets');
if (existsSync(assetsDir)) {
  for (const name of readdirSync(assetsDir)) {
    if (!name.endsWith('.js')) {
      continue;
    }
    const code = readFileSync(join(assetsDir, name), 'utf8');
    if (/\beval\s*\(/.test(code)) {
      failures.push(`dist/assets/${name} contains eval(), which needs 'unsafe-eval' in script-src.`);
    }
    if (/\bnew\s+Function\s*\(/.test(code)) {
      failures.push(
        `dist/assets/${name} contains new Function(), which needs 'unsafe-eval' in script-src.`,
      );
    }
  }
}

// The shipped headers must stay strict.
const headerFiles = ['public/_headers', 'vercel.json'];
const requiredDirectives = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "connect-src 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
];
for (const file of headerFiles) {
  if (!existsSync(file)) {
    continue;
  }
  const text = readFileSync(file, 'utf8');
  if (/unsafe-inline|unsafe-eval/.test(text)) {
    failures.push(`${file} contains 'unsafe-inline' or 'unsafe-eval'.`);
  }
  for (const directive of requiredDirectives) {
    if (!text.includes(directive)) {
      failures.push(`${file} is missing CSP directive: ${directive}`);
    }
  }
}

if (failures.length > 0) {
  console.error('CSP check failed:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log('CSP check passed: built files need no unsafe-inline or unsafe-eval.');
