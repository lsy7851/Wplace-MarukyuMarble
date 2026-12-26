// SPDX-License-Identifier: MPL-2.0

import { usePixelProgress } from '@/composables/rendering/usePixelProgress.js';

if (typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function') {
  throw new Error('Image decoding is unavailable in this worker');
}

const { measureTile } = usePixelProgress();

// The page's observation queue sends one compressed board at a time. Keep
// decoded pixels here and send back only counts and first-error coordinates.
self.onmessage = async ({ data: { id, board, chunks } }) => {
  try {
    const progress = await measureTile(board, chunks);
    self.postMessage({ id, progress });
  } catch {
    self.postMessage({ id, failed: true });
  }
};
