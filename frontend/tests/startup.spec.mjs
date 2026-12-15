import assert from 'node:assert/strict';
import { httpJson, HttpError } from '../.tmp-tests/api/http.js';

const originalFetch = globalThis.fetch;
globalThis.window = { setTimeout, clearTimeout };
try {
  let aborted = false;
  globalThis.fetch = (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => {
      aborted = true;
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });
  await assert.rejects(httpJson('/api/users/me', { timeoutMs: 10 }), error => error instanceof HttpError && error.status === 408);
  assert.equal(aborted, true, 'A hung profile request must actually be aborted');

  globalThis.fetch = async () => new Response(JSON.stringify({ id: 1 }), { status: 200 });
  assert.deepEqual(await httpJson('/api/users/me', { timeoutMs: 100 }), { id: 1 });

  console.log('Startup recovery tests passed');
} finally {
  globalThis.fetch = originalFetch;
  delete globalThis.window;
}
