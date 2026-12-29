// SPDX-License-Identifier: MPL-2.0
import GenerationWorker from '@/workers/templateGeneration.js?worker&inline';
import { encodeTemplateTile } from '@/workers/encodeTemplateTile.js';

const TIMEOUT_MS = 10_000;

function workerCount(pixels, tiles) {
  // A small single PNG can be made locally. Even a small image spanning
  // several tiles otherwise waits a main-thread encoding turn per PNG.
  if (typeof Worker !== 'function' || (tiles === 1 && pixels < 250_000)) return 0;
  // A full 3000x3000 surface alone occupies 34.3 MiB. Bound parallelism
  // when the browser reports limited memory or CPU resources.
  if (tiles === 1 || pixels < 1_000_000) return 1;
  if (navigator.hardwareConcurrency <= 2 || navigator.deviceMemory <= 4) return 1;
  return 2;
}

// At most one request per worker. A worker blocked by page policy, a failed
// transfer or an encoding error retires that worker for the rest of the file.
function createEncoder() {
  let worker = new GenerationWorker({ name: 'marukyu-generation' });
  let resolve;
  let timer;

  function finish(result) {
    clearTimeout(timer);
    resolve?.(result);
    resolve = undefined;
  }

  function stop(event) {
    event?.preventDefault();
    if (worker) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
      worker = undefined;
    }
    finish();
  }

  worker.onerror = worker.onmessageerror = stop;
  worker.onmessage = ({ data }) => {
    if (data?.blob instanceof Blob && data.stats?.colors instanceof Map) finish(data);
    else stop();
  };

  function encode(read, region) {
    if (!worker) return;
    const input = read(region);
    return new Promise((done) => {
      resolve = done;
      timer = setTimeout(stop, TIMEOUT_MS);
      try {
        worker.postMessage(input, [input.image.data.buffer]);
      } catch {
        stop();
      }
    });
  }
  return { encode, stop };
}

// Consume in source order even if the second worker returns first. The
// window bounds queued results, preserves palette order and makes retries
// independent of any buffers that have already been transferred.
export async function* generateTiles(regions, read, pixels, count) {
  const workers = [];
  const queue = [];
  async function next() {
    const { region, pending } = queue.shift();
    const result = (await pending) ?? (await encodeTemplateTile(read(region)));
    return { key: region.key, ...result };
  }
  try {
    const limit = workerCount(pixels, count);
    for (let i = 0; i < limit; i++) {
      try {
        workers.push(createEncoder());
      } catch {
        break;
      }
    }
    const capacity = workers.length || 1;
    let index = 0;
    for (const region of regions) {
      const worker = workers[index++ % capacity];
      queue.push({ region, pending: worker?.encode(read, region) });
      if (queue.length === capacity) yield await next();
    }
    while (queue.length) yield await next();
  } finally {
    for (const worker of workers) worker.stop();
  }
}
