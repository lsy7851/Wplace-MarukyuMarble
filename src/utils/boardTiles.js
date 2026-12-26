// SPDX-License-Identifier: MPL-2.0

// Both unlisted scripts run in MAIN. A synchronous event lets the UI claim
// the clone without a round trip or waiting for the response body to finish.
export const BOARD_TILE_EVENT = 'marukyu-marble:board-tile';

export function isBoardSource(id, source) {
  return (
    source?.type === 'raster' &&
    (id === 'pixel-art-layer' || source.tiles?.some((url) => url.includes('/tiles/{x}/{y}')))
  );
}
