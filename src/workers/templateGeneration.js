// SPDX-License-Identifier: MPL-2.0
import { encodeTemplateTile } from '@/workers/encodeTemplateTile.js';

self.onmessage = async ({ data }) => {
  try {
    self.postMessage(await encodeTemplateTile(data));
  } catch {
    // The owner still has the decoded source and can retry just this tile.
    self.postMessage(null);
  }
};
