import { describe, test as one } from 'node:test';

// How many pages one file may play in at once. tools/test-browser.mjs shares out the
// processors between the files it runs.
export const PAGES_AT_ONCE = Number(process.env.BROWSER_PAGES) || 2;

// The same as test() from node:test, but the tests of a file run side by side. Every one of
// them has a page of its own, so they have nothing to share.
let waiting = null;
export default function test(...spec) {
  if (!waiting) {
    waiting = [];
    // By then the file has named all of its tests.
    queueMicrotask(() => describe('in the browser', { concurrency: PAGES_AT_ONCE }, () => {
      for (const each of waiting) one(...each);
    }));
  }
  waiting.push(spec);
}
