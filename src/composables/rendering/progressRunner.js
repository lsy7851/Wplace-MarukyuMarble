// SPDX-License-Identifier: MPL-2.0

import PixelProgressWorker from '@/workers/pixelProgress.js?worker&inline';
import { usePixelProgress } from '@/composables/rendering/usePixelProgress.js';
import { CANVAS_TILE_LIMIT } from '@/utils/renderingOptions.js';
import { sampleBudget, sampleBuffers } from '@/workers/sampleCache.js';

const TIMEOUT_MS = 10_000;
// A missed handoff only costs a fresh decode. Don't wait for the full job
// timeout or cancel a calculation running on a different coordinate.
const HANDOFF_TIMEOUT_MS = 250;

// A painted revision can outlive a worker or move to the other one.
let sequence = 0;

export function createProgressRunner() {
  const { measureTile } = usePixelProgress();
  let worker;
  let pending;
  let budget;
  let names = [];
  let unavailable = typeof Worker !== 'function';
  const transfers = new Map();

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
    for (const complete of transfers.values()) complete();
    finish();
  }

  function fail(event) {
    event?.preventDefault();
    unavailable = true;
    stop();
  }

  function setViewport(tiles, peers) {
    const next = sampleBudget(tiles, peers, CANVAS_TILE_LIMIT.max);
    if (
      next.bytes === budget?.bytes &&
      next.entries === budget.entries &&
      tiles.length === names.length &&
      tiles.every((tile, i) => tile.name === names[i])
    )
      return;
    budget = next;
    names = tiles.map((tile) => tile.name);
    try {
      worker?.postMessage({ type: 'viewport', names, budget });
    } catch {
      fail();
    }
  }

  function start() {
    worker = new PixelProgressWorker({ name: 'marukyu-progress' });
    worker.onerror = worker.onmessageerror = fail;
    worker.postMessage({ type: 'viewport', names, budget });
    worker.onmessage = ({ data }) => {
      const complete = transfers.get(data?.id);
      if (complete) {
        complete(data.entries instanceof Map ? data.entries : undefined);
        return;
      }
      if (!pending || data?.id !== pending.id) return;
      // A bad PNG should only affect this observation.
      if (data.failed) finish();
      else if (data.progress instanceof Map) finish(data);
      else fail();
    };
  }

  function takeSamples(tile) {
    if (!worker || !names.length) return;
    return new Promise((resolve) => {
      const id = ++sequence;
      function complete(entries) {
        clearTimeout(timer);
        transfers.delete(id);
        resolve(entries);
      }
      const timer = setTimeout(complete, HANDOFF_TIMEOUT_MS);
      transfers.set(id, complete);
      try {
        worker.postMessage({ type: 'take', id, tile });
      } catch {
        complete();
      }
    });
  }

  function adoptSamples(entries) {
    if (!entries?.size || unavailable) return;
    try {
      if (!worker) start();
      // This message follows the new viewport and precedes the next job
      // on the same worker, so no extra acknowledgement is needed.
      worker.postMessage({ type: 'adopt', entries }, sampleBuffers(entries));
    } catch {
      // The next observation still has the original PNG.
    }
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

  return {
    measure,
    stop,
    setViewport,
    takeSamples,
    adoptSamples,
    get unavailable() {
      return unavailable;
    },
  };
}
