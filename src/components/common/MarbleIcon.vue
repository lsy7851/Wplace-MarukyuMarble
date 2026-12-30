<script>
// SPDX-License-Identifier: MPL-2.0
const paths = {
  drop: 'M12 3c-3 5-7 8-7 12a7 7 0 0 0 14 0c0-4-4-7-7-12Zm-3 12a3 3 0 0 0 3 3',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  edit: 'm4 16 12-12 4 4-12 12H4v-4Zm9-9 4 4',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  palette:
    'M12 3a9 9 0 1 0 0 18c2.4 0 3-2 2.4-3.4-.8-1.7 0-3.1 1.6-3.1h1.7c2.2 0 3.3-1.2 3.3-3.4C21 6.5 17 3 12 3ZM7 11h.55M10.5 7.5h.55M15.5 8.5h.55M8.5 15.5h.55',
  fit: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M8 8h8v8H8z',
  pointer: 'M5 3l14 10-7 1.4L8 21zM13 15l4 6',
  check: 'M4 12.5 9.2 18 20 6',
  checked: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 12l2.7 2.8L16 9',
  excluded: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 12h8',
  solo: 'M3 8V4h5m8 0h5v4M3 16v4h5m8 0h5v-4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  minus: 'M4 12h16',
  undo: 'M9 5 3 11l6 6M4 11h10a6 6 0 0 1 6 6v2',
  redo: 'm15 5 6 6-6 6m5-6H10a6 6 0 0 0-6 6v2',
  zoom: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6M7 10h6m-3-3v6',
  pan: 'M7 14V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-13 4l-4-6a1.8 1.8 0 0 1 3-2z',
  plus: 'M4 12h16M12 4v16',
  cross: 'M6 6l12 12M6 18 18 6',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  right: 'M9 5l7 7-7 7',
  location: 'm3 10 18-7-7 18-3-8Z',
  anchor:
    'M19 10c0 4.6-7 11-7 11s-7-6.4-7-11a7 7 0 0 1 14 0ZM14.4 10a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0Z',
  layers: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  map: 'M3 5l6-2 6 2.5L21 3v16l-6 2-6-2.5L3 21zM9 3v15m6-12v15',
  eye: 'M2 12S5 5.5 12 5.5 22 12 22 12s-3 6.5-10 6.5S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  hide: 'M3 3l18 18M9 6a11 11 0 0 1 13 6l-3 4M5 8l-3 4q5 8 14 6M10 10q-2 5 4 4',
  target: 'M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM12 2v6m0 8v6M2 12h6m8 0h6',
  error: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 9l6 6m-6 0 6-6',
  pause: 'M6 4h3v16H6zM15 4h3v16h-3z',
  play: 'M6 4l14 8-14 8Z',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 14q0 1 1 1h10q1 0 1-1l1-14M10 10v7m4-7v7',
  more: 'M5 11a1 1 0 1 0 .01 0M12 11a1 1 0 1 0 .01 0M19 11a1 1 0 1 0 .01 0',
  sliders:
    'M3 7h4m4 0h10M3 17h11m4 0h3M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  library: 'm12 2 5 5-5 5-5-5zM3 14h7v7H3zM21 17.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z',
  blank: 'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M12 3h.1M21 12v.1M12 21h-.1M3 12v-.1',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
};
</script>

<script setup>
defineProps({
  name: { type: String, required: true, validator: (key) => key in paths },
});
</script>

<template>
  <svg
    aria-hidden="true"
    class="size-4 shrink-0"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path :d="paths[name]" />
  </svg>
</template>
