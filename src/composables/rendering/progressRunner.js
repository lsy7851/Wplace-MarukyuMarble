// SPDX-License-Identifier: MPL-2.0

import PixelProgressWorker from '@/workers/pixelProgress.js?worker&inline';
import { usePixelProgress } from '@/composables/rendering/usePixelProgress.js';

const TIMEOUT_MS = 10_000;

// useBoardObservations serializes requests. Start one worker on the first
// matching tile and reuse it as the map moves.
export function createProgressRunner() {
  const { measureTile } = usePixelProgress();
  let worker;
  let pending;
  let sequence = 0;
  let names = [];
  let unavailable = typeof Worker !== 'function';

  function finish(result) {
    if (!pending) return;
    clearTimeout(pending.timer);
    pending.resolve(result);
    pending = undefined;
  }

  function stop() {
    if (worker) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
      worker = undefined;
    }
    finish();
  }

  function fail(event) {
    event?.preventDefault();
    unavailable = true;
    stop();
  }

  function setViewport(tiles) {
    if (tiles.length === names.length && tiles.every((tile, i) => tile.name === names[i])) return;
    names = tiles.map((tile) => tile.name);
    try {
      worker?.postMessage({ type: 'viewport', names });
    } catch {
      fail();
    }
  }

  function start() {
    worker = new PixelProgressWorker({ name: 'marukyu-progress' });
    worker.onerror = worker.onmessageerror = fail;
    worker.postMessage({ type: 'viewport', names });
    worker.onmessage = ({ data }) => {
      if (!pending || data?.id !== pending.id) return;
      // A bad PNG should only affect this observation.
      if (data.failed) finish();
      else if (data.progress instanceof Map) finish(data);
      else fail();
    };
  }

  async function measure(board, chunks, current, cacheEnabled, effects, previous) {
    if (!unavailable) {
      try {
        if (!worker) start();
        const result = await new Promise((resolve) => {
          const id = ++sequence;
          pending = { id, resolve, timer: setTimeout(fail, TIMEOUT_MS) };
          worker.postMessage({ id, board, chunks, cacheEnabled, effects, previous });
        });
        if (!current()) return;
        if (result) return result;
      } catch {
        // Worker construction or cloning can fail synchronously.
        fail();
      }
    }
    // Keep the existing sliced calculation on pages that block workers.
    if (current()) return measureTile(board, chunks, { current, yieldToMain: true, effects });
  }

  return { measure, stop, setViewport };
}
