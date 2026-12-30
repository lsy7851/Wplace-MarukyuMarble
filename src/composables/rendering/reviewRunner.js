// SPDX-License-Identifier: MPL-2.0
import ReviewWorker from '@/workers/review.js?worker&inline';
import { createReviewSession } from '@/workers/reviewSession.js';

// One worker for the complete selection. It never opens IndexedDB or fetches tiles.
export function createReviewRunner() {
  let worker,
    local,
    pending = Promise.resolve(),
    seq = 0;
  const waiting = new Map();
  function stop() {
    worker?.terminate();
    worker = undefined;
    for (const { reject } of waiting.values()) reject(new Error('Review interrupted.'));
    waiting.clear();
    local = undefined;
  }
  function request(query) {
    if (!worker && !local) {
      try {
        worker = new ReviewWorker({ name: 'marukyu-review' });
        let started = false;
        worker.onmessage = ({ data }) => {
          started = true;
          const waiter = waiting.get(data.id);
          waiting.delete(data.id);
          if (data.error) waiter?.reject(new Error(data.error));
          else waiter?.resolve(data.result);
        };
        worker.onmessageerror = stop;
        worker.onerror = (event) => {
          if (started) return stop();
          // Some hosts reject a blob worker asynchronously. No state has
          // reached the UI yet, so these initial jobs can be replayed in order.
          event.preventDefault();
          const retry = Array.from(waiting.values());
          waiting.clear();
          stop();
          local = createReviewSession();
          for (const { query, resolve, reject } of retry) request(query).then(resolve, reject);
        };
      } catch {
        local = createReviewSession();
      }
    }
    if (local) {
      const run = local;
      const result = pending.then(() => run(query));
      pending = result.catch(() => {});
      return result;
    }
    return new Promise((resolve, reject) => {
      const id = ++seq;
      waiting.set(id, { query, resolve, reject });
      try {
        worker.postMessage({ id, query });
      } catch (e) {
        waiting.delete(id);
        reject(e);
      }
    });
  }
  return { request, stop };
}
