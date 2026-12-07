// node tests/browser.js: runs tests.html in headless Chrome and fails unless every test passes.
// The page POSTs its result back to this server. CHROME can point at another Chrome binary.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';

const root = resolve('.');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.pdf': 'application/pdf' };

let chrome;
function finish(code, text) {
  console.log(text);
  chrome?.kill();
  process.exit(code);
}

const server = createServer(async (req, res) => {
  if (req.method === 'POST') {
    let body = '';
    for await (const chunk of req) body += chunk;
    res.end();
    const [, passed, total] = body.match(/^(\d+) of (\d+) passed/) ?? [];
    return finish(passed && passed === total ? 0 : 1, body);
  }
  const file = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  try {
    if (!file.startsWith(root + sep)) throw new Error('outside');
    const bytes = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(bytes);
  } catch {
    res.writeHead(404);
    res.end();
  }
});

server.listen(0, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${server.address().port}/tests.html`;
  chrome = spawn(process.env.CHROME || 'google-chrome', [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run',
    `--user-data-dir=${mkdtempSync(join(tmpdir(), 'cert-stamp-'))}`, url,
  ], { stdio: 'ignore' });
  chrome.on('error', (e) => finish(1, `Can't start Chrome: ${e.message}`));
});
setTimeout(() => finish(1, 'Timed out: tests.html sent no result in 120 s'), 120_000);
