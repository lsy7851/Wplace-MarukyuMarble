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
import { defineProps, ref } from 'vue';
import { useTemplateStore } from '@/stores/templateStore';
import { useUserStore } from '@/stores/userStore';
import { useCoordinateStore } from '@/stores/coordinateStore';
import { useStatusStore } from '@/stores/statusStore';
import { useImageProcessing } from '@/composables/features/useImageProcessing';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useTileRefresh } from '@/composables/rendering/useTileRefresh.js';
import { useTileCache } from '@/composables/storage/useTileCache';
import { Template } from '@/models/Template';
import { numberToEncoded } from '@/utils/encoding';
import ManageTemplatesModal from '@/components/modals/ManageTemplatesModal.vue';
import ColorFilterModal from '@/components/modals/ColorFilterModal.vue';
import CompactColorList from '@/components/modals/CompactColorList.vue';
import BaseButton from '@/components/common/BaseButton.vue';

const emit = defineEmits(['open-settings']);
const showColorFilterModal = ref(false);
const showCompactList = ref(false);

const props = defineProps({
  icons: {
    type: Object,
    required: true,
  },
  minimized: Boolean,
});

const templateStore = useTemplateStore();
const userStore = useUserStore();
const coordinateStore = useCoordinateStore();
const statusStore = useStatusStore();
const { createTemplateTiles } = useImageProcessing();
const { paused: isPaused, stats: cacheStats } = useTileCache();
const settings = useSettingsStore();
const { refreshTiles } = useTileRefresh();

const fileInputRef = ref(null);
const selectedFile = ref(null);
const uploadFileName = ref('');
const showManageModal = ref(false);

const handleUploadClick = () => {
  fileInputRef.value?.click();
};

const handleFileChange = (event) => {
  const file = event.target.files?.[0];
  if (file) {
    selectedFile.value = file;
    uploadFileName.value = file.name;
  }
};

const handleCreate = async () => {
  // Validate file selection
  if (!selectedFile.value) {
    statusStore.handleDisplayError('No file selected!');
    return;
  }

  // Validate coordinate input
  if (!coordinateStore.hasInputCoords) {
    statusStore.handleDisplayError('Coordinates are malformed!');
    return;
  }

  const file = selectedFile.value;
  const coords = coordinateStore.inputCoordsObject;

  // Additional validation: check if coordinates are valid numbers
  if (coords.tileX === null || coords.tileY === null || coords.pixelX === null || coords.pixelY === null) {
    statusStore.handleDisplayError('Please enter valid coordinates.');
    return;
  }

  // Validate coordinate ranges
  if (coords.tileX < 0 || coords.tileX > 2047 || coords.tileY < 0 || coords.tileY > 2047) {
    statusStore.handleDisplayError('Tile coordinates must be between 0 and 2047.');
    return;
  }

  if (coords.pixelX < 0 || coords.pixelX > 999 || coords.pixelY < 0 || coords.pixelY > 999) {
    statusStore.handleDisplayError('Pixel coordinates must be between 0 and 999.');
    return;
  }

  try {
    const result = await createTemplateTiles(file, [ coords.tileX, coords.tileY, coords.pixelX, coords.pixelY ]);

    const template = new Template({
      id: `template-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      displayName: file.name.replace(/\.[^/.]+$/, ''),
      sortID: templateStore.templates.length,
      authorID: numberToEncoded(userStore.userId || 0),
      coords: [ coords.tileX, coords.tileY, coords.pixelX, coords.pixelY ],
      enabled: true,
      pixelCount: result.pixelCount || 0,
      validPixelCount: result.validPixelCount || 0,
      transparentPixelCount: result.transparentPixelCount || 0,
      colorPalette: result.colorPalette || {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await templateStore.addTemplate(template, result.tiles);
    const [ tx, ty, px, py ] = template.coords;
    statusStore.handleDisplayStatus(`✅ Template #${templateStore.templates.length} created at (${tx},${ty}) - ${template.validPixelCount} pixels`);

    selectedFile.value = null;
    uploadFileName.value = '';
    if (fileInputRef.value) {
      fileInputRef.value.value = '';
    }

  } catch (error) {
    statusStore.handleDisplayError(`Failed to create template: ${error.message}`);
  }
};

const handleManage = () => {
  showManageModal.value = true;
};

async function handlePause() {
  const paused = !isPaused.value;
  try {
    const saving = settings.updateTileRefreshPaused(paused);
    if (!paused) refreshTiles();
    await saving;
    statusStore.handleDisplayStatus(paused
      ? `Tile refresh paused. Showing ${cacheStats.value.frozen} saved tiles.`
      : 'Tile refresh resumed.');
  } catch {
    statusStore.handleDisplayError('Could not save the tile refresh setting.');
  }
}

const handleColorFilter = () => {
  showColorFilterModal.value = !showColorFilterModal.value;
};
</script>

<template>
  <div
    id="bm-contain-buttons-template"
    :class="minimized
      ? 'flex justify-center mt-1'
      : 'grid grid-cols-3 items-stretch gap-1 mt-2 max-[340px]:text-sm'">
    <!-- Upload Template Button (Row 1 - spans all 3 columns) -->
    <div class="col-span-3 row-start-1">
      <BaseButton
        v-if="!minimized"
        variant="primary"
        class="w-full h-full box-border"
        @click="handleUploadClick">
        <span v-html="icons.uploadIcon"></span>
        <span v-if="uploadFileName" class="truncate" :title="uploadFileName">{{ uploadFileName }}</span>
        <template v-else>
          Upload Template
        </template>
      </BaseButton>
      <input
        id="bm-input-file-template"
        ref="fileInputRef"
        accept="image/png, image/jpeg, image/webp, image/bmp, image/gif"
        class="!hidden !invisible !absolute !-left-[9999px] !-top-[9999px] !w-0 !h-0 !opacity-0 !-z-[9999] !pointer-events-none"
        type="file"
        @change="handleFileChange"
      />
    </div>

    <!-- Row 2: Create, Manage, Pause Tiles buttons -->
    <BaseButton
      v-if="!minimized"
      id="bm-button-create"
      variant="primary"
      class="row-start-2 col-start-1"
      @click="handleCreate">
      <span v-html="icons.createIcon"></span>
      Create
    </BaseButton>
    <BaseButton
      v-if="!minimized"
      id="bm-button-manage"
      variant="primary"
      class="row-start-2 col-start-2"
      @click="handleManage">
      <span v-html="icons.manageIcon"></span>
      Manage
    </BaseButton>
    <button
      v-if="!minimized"
      id="bm-button-pause-tiles"
      class="row-start-2 col-start-3 flex min-w-0 items-center justify-center gap-1 rounded border-none px-1 py-0.5 text-[0.85rem] cursor-pointer transition-all duration-300 ease-[ease] hover:-translate-y-px"
      :aria-pressed="isPaused"
      :title="isPaused ? 'Resume tile updates' : 'Pause tile updates'"
      :class="isPaused
        ? 'bg-mm-success-light hover:bg-[#45a049] active:bg-[#3d8b40] focus-visible:bg-[#3d8b40]'
        : 'bg-mm-blue-btn-active hover:bg-[#f57c00] active:bg-[#ef6c00] focus-visible:bg-[#ef6c00]'"
      @click="handlePause">
      <span class="inline-flex items-center leading-0 mm-icon" v-html="isPaused ? icons.playIcon : icons.pauseIcon"></span>
      {{ isPaused ? 'Resume' : 'Pause' }}
    </button>

    <!-- Row 3: Color Filter button (spans all 3 columns) -->
    <BaseButton
      id="bm-button-color-filter"
      variant="primary"
      :class="minimized
        ? 'w-[56px] h-[38px] p-0! rounded-[6px]! bg-transparent! bg-[linear-gradient(135deg,#8b5cf6,#3b82f6)] shadow-[0_4px_6px_-1px_rgba(0,0,0,0.3)] [&_svg]:size-[18px]!'
        : 'w-full bg-[linear-gradient(45deg,#475569,#6366f1,#8b5cf6,#3b82f6,#64748b,#475569)] bg-size-[300%_300%]'"
      :title="minimized ? 'Color Filter' : ''"
      class="col-span-3 font-bold relative overflow-hidden hover:brightness-110 focus-visible:brightness-110"
      @click="handleColorFilter">
      <span v-html="icons.colorFilterIcon"></span>
      <span v-if="!minimized">Color Filter</span>
    </BaseButton>

    <!-- Color Filter Modal -->
    <ColorFilterModal
      v-model="showColorFilterModal"
      :compact-open="showCompactList"
      @toggle-compact-list="showCompactList = !showCompactList"
      @open-settings="emit('open-settings')" />
    <CompactColorList v-model="showCompactList" />

    <!-- Manage Templates Modal -->
    <ManageTemplatesModal v-model="showManageModal" />
  </div>
</template>
