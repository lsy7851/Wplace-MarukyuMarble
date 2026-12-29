// SPDX-License-Identifier: MPL-2.0
// Observe the actual extension worker in the fixture page. Checking the UI
// alone would also pass if the browser always ran the main-thread fallback.
export function trackProgressWorker() {
  const trace = (window.progressWorker = {
    started: 0,
    stopped: 0,
    sent: 0,
    results: [],
    patchCounts: [],
    patchBytes: [],
    viewports: [],
    adoptions: [],
  });
  window.Worker = class extends window.Worker {
    constructor(url, options) {
      super(url, options);
      if (options?.name !== 'marukyu-progress') return;
      trace.started++;
      this.postMessage = (job, ...args) => {
        if (job.type === 'viewport') trace.viewports.push(job.names);
        else if (job.chunks) trace.sent++;
        const result = super.postMessage(job, ...args);
        if (job.type === 'adopt') {
          trace.adoptions.push({
            entries: job.entries.size,
            detached: args[0]?.every((buffer) => buffer.byteLength === 0),
          });
        }
        return result;
      };
      this.terminate = () => {
        trace.stopped++;
        super.terminate();
      };
      this.addEventListener('message', (event) => {
        if (trace.holdNext && event.data.progress instanceof Map) {
          trace.holdNext = false;
          event.stopImmediatePropagation();
          trace.release = () => {
            delete trace.release;
            this.dispatchEvent(new MessageEvent('message', { data: event.data }));
          };
          return;
        }
        if (event.data.progress instanceof Map) {
          trace.patchCounts.push(event.data.patches?.length ?? 0);
          trace.patchBytes.push(
            (event.data.patches ?? []).reduce((sum, { image }) => sum + image.data.byteLength, 0)
          );
          trace.results.push([...event.data.progress.values()]);
        }
      });
    }
  };
}

export async function trackTemplateDecodes(page) {
  const [worker] = page.workers();
  await worker.evaluate(() => {
    const decode = self.createImageBitmap.bind(self);
    self.widths = [];
    self.createImageBitmap = async (...args) => {
      const image = await decode(...args);
      self.widths.push(image.width);
      return image;
    };
  });
  return worker;
}
