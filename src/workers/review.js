// SPDX-License-Identifier: MPL-2.0
import { createReviewSession } from '@/workers/reviewSession.js';
const dispatch = createReviewSession();
let pending = Promise.resolve();
self.onmessage = ({ data: { id, query } }) => {
  pending = pending.then(async () => {
    try {
      const result = await dispatch(query);
      self.postMessage({ id, result }, result?.runs ? [result.runs.buffer] : []);
    } catch (e) {
      self.postMessage({ id, error: e.message });
    }
  });
};
