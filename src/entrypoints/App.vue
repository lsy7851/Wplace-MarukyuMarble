<script setup>
/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * Original work Copyright (c) SwingTheVine
 * Derived from works by Hao-1337 and pixelkat5
 * Modified work Copyright (c) Seris0
 * Modified work Copyright (c) 2025 lsy7851 and Marukyu Marble Contributors
 */
import { useStyleTag } from '@vueuse/core';
import WplacePalette from '@/components/overlay/WplacePalette.vue';
import WplaceCoordinates from '@/components/overlay/WplaceCoordinates.vue';
import hostStyles from '@/wplace.css?inline';
import ReviewOverlay from '@/components/overlay/ReviewOverlay.vue';
import PixelLocator from '@/components/overlay/PixelLocator.vue';
import Overlay from '@/components/Overlay.vue';
import { usePaletteShortcuts } from '@/composables/ui/usePaletteShortcuts.js';
import { useApiMessages } from '@/composables/ui/useApiMessages.js';

// Both rendering paths use MapLibre's own map canvas for display.
useStyleTag(hostStyles, { id: 'mm-native-styles' });
useApiMessages();
usePaletteShortcuts();
</script>

<template>
  <ReviewOverlay />
  <PixelLocator />
  <Overlay />
  <WplacePalette />
  <WplaceCoordinates />
</template>
