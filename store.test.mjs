import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Store } from './js/store.js';

function stateFor(channel, id, rev) {
  return JSON.stringify({
    rev,
    updatedAt: Date.now(),
    now: { id, title: `Track ${id}`, duration: 120 },
    queue: [],
    config: { channel },
  });
}

test('switching channels loads that channel cache without overwriting it with the old state', async (t) => {
  const storage = new Map([
    ['alive.state:alpha', stateFor('alpha', 'alpha-track', 12)],
    ['alive.state:beta', stateFor('beta', 'beta-track', 3)],
  ]);
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const oldFetch = globalThis.fetch;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
  });
  globalThis.fetch = async () => ({ ok: true, json: async () => ({}) });
  t.after(() => {
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
    else delete globalThis.localStorage;
    globalThis.fetch = oldFetch;
  });

  const store = new Store('alpha');
  assert.equal(store.state.now.id, 'alpha-track');

  store.setChannel('beta');
  assert.equal(store.state.now.id, 'beta-track');
  assert.equal(JSON.parse(storage.get('alive.state:beta')).now.id, 'beta-track');
});
