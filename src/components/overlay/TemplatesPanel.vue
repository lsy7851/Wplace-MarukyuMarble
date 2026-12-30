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
import DisclosureHeader from '@/components/common/DisclosureHeader.vue';
import ShareImagesModal from '@/components/modals/ShareImagesModal.vue';
import ReferenceModal from '@/components/modals/ReferenceModal.vue';
import BatchImagesModal from '@/components/modals/BatchImagesModal.vue';
import { embeddedHint, nameHint } from '@/utils/sharePng.js';
import TemplateOptionsModal from '@/components/modals/TemplateOptionsModal.vue';
import { browseLibrary } from '@/utils/libraryOptions.js';
import PlacementModal from '@/components/modals/PlacementModal.vue';
import { t } from '@/i18n/index.js';
import { computed, ref, shallowRef, watch } from 'vue';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useUserStore } from '@/stores/userStore.js';
import { useCoordinateStore } from '@/stores/coordinateStore.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { useImageProcessing } from '@/composables/features/useImageProcessing.js';
import { useColorFilterStore } from '@/stores/colorFilterStore.js';
import { libraryProgress } from '@/utils/templateProgress.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useNavigation } from '@/composables/ui/useNavigation.js';
import { Template } from '@/models/Template.js';
import { numberToEncoded } from '@/utils/encoding.js';
import TemplateSyncModal from '@/components/modals/TemplateSyncModal.vue';
import WorkAreaModal from '@/components/modals/WorkAreaModal.vue';
import ManageTemplatesModal from '@/components/modals/ManageTemplatesModal.vue';
import ImportTemplatesModal from '@/components/modals/ImportTemplatesModal.vue';
import TemplateColorChoices from '@/components/overlay/TemplateColorChoices.vue';
import CoordinatesInput from '@/components/overlay/CoordinatesInput.vue';
import BaseButton from '@/components/common/BaseButton.vue';
import Checkbox from '@/components/common/Checkbox.vue';
import MarbleIcon from '@/components/common/MarbleIcon.vue';

const props = defineProps({ active: Boolean });
const emit = defineEmits(['work']);
const showImport = ref(false);
const busy = ref(false);
const { flyToTemplate } = useNavigation();
const templateStore = useTemplateStore();
const userStore = useUserStore();
const coordinateStore = useCoordinateStore();
const statusStore = useStatusStore();
const { inspectTemplateColors, createTemplateTiles } = useImageProcessing();
const settings = useSettingsStore();

const fileInputRef = ref(null);
const selectedFile = shallowRef(null);
const colorReport = shallowRef(null);
const colorMode = ref('nearest');
const checkingColors = computed(() => !!selectedFile.value && !colorReport.value);
const creating = ref(false);
const progress = ref(0);
const showManageModal = ref(false);
const areaTemplate = ref(null);
const placement = ref(null),
  batch = shallowRef(null);
const hints = ref(null);
function useHint(hint) {
  const [tileX, tileY, pixelX, pixelY] = hint.coords;
  coordinateStore.setInputCoords({ tileX, tileY, pixelX, pixelY });
}
const options = ref(null),
  sharing = shallowRef(null);
const query = ref(''),
  folder = ref(''),
  order = ref('manual');
const showSync = ref(false),
  reference = ref(false);

const handleUploadClick = () => {
  fileInputRef.value?.click();
};

const handleFileChange = (event) => {
  const files = Array.from(event.target.files ?? []);
  if (!creating.value && (files.length > 1 || /\.zip$/i.test(files[0]?.name))) {
    cancelFile();
    batch.value = files;
    return;
  }
  const file = files[0];
  if (file && !creating.value) selectedFile.value = file;
};

// A slow decode must never apply the previous file's choices to a new one.
watch(
  selectedFile,
  async (file, _, onCleanup) => {
    hints.value = null;
    colorReport.value = null;
    colorMode.value = 'nearest';
    if (!file) return;
    const controller = new AbortController();
    const { signal } = controller;
    onCleanup(() => controller.abort());
    try {
      const internal = await embeddedHint(file);
      if (signal.aborted) return;
      const external = nameHint(file.name);
      if (internal || external) {
        hints.value = { internal, external };
        useHint(internal ?? external);
      }
      const report = await inspectTemplateColors(file, { signal });
      if (!signal.aborted) colorReport.value = report;
    } catch (error) {
      if (signal.aborted) return;
      cancelFile();
      statusStore.handleDisplayError(`Failed to create template: ${error.message}`);
    }
  },
  { flush: 'sync' }
);

const handleCreate = async () => {
  // Validate file selection
  if (creating.value || checkingColors.value) return;
  const file = selectedFile.value;
  if (!file) {
    statusStore.handleDisplayError('No file selected!');
    return;
  }
  const { tileX, tileY, pixelX, pixelY } = coordinateStore.inputCoordsObject;
  const coords = [tileX, tileY, pixelX, pixelY];
  if (!Template.validateCoordinates(...coords)) {
    statusStore.handleDisplayError(
      'Enter whole tile coordinates (0–2047) and pixel coordinates (0–999).'
    );
    return;
  }

  creating.value = true;
  progress.value = 0;
  try {
    const { tiles, textures, ...metadata } = await createTemplateTiles(file, coords, {
      colorMode: colorReport.value.unsupportedPixels ? colorMode.value : 'original',
      prepareTextures:
        settings.templateRenderer === 'webgl' &&
        settings.templateRenderMode !== 'composite' &&
        settings.smartCacheEnabled,
      onProgress: (value) => {
        progress.value = value;
      },
    });
    const displayName =
      hints.value?.internal?.name ||
      hints.value?.external?.name ||
      file.name.replace(/\.[^/.]+$/, '') ||
      file.name;
    await templateStore.loadTemplates();
    const duplicate = templateStore.templates.find(
      (t) => t.displayName === displayName && t.pixelCount === metadata.pixelCount
    );
    if (
      duplicate &&
      !confirm(
        t('Replace "{name}" at {coords} with the new image? The name and pixel count match.', {
          name: displayName,
          coords: duplicate.coords.join(', '),
        })
      )
    ) {
      statusStore.handleDisplayStatus('Kept the existing template.');
      return;
    }
    const template = new Template({
      ...metadata,
      id: crypto.randomUUID(),
      displayName,
      authorID: numberToEncoded(userStore.userId || 0),
      coords,
    });
    await templateStore.addTemplate(template, tiles, duplicate?.id, textures);
    const action = duplicate ? 'replaced' : 'created';
    statusStore.handleDisplayStatus(
      `Template "${displayName}" ${action} at (${tileX},${tileY}) - ${metadata.validPixelCount} pixels`
    );

    cancelFile();
    emit('work');
  } catch (error) {
    statusStore.handleDisplayError(`Failed to create template: ${error.message}`);
  } finally {
    creating.value = false;
  }
};

const preferences = useColorFilterStore();
const summaries = computed(() =>
  props.active
    ? libraryProgress(templateStore.enabledTemplates, templateStore.tileProgress, preferences)
    : null
);

const previous = computed(() =>
  templateStore.templates.find((t) => t.id === templateStore.lastVisit)
);
const folders = computed(() =>
  [
    ...new Set(
      templateStore.templates.flatMap((t) => {
        const parts = t.options?.folder?.split('/') ?? [];
        return parts.map((_, i) => parts.slice(0, i + 1).join('/'));
      })
    ),
  ].sort()
);
const visible = computed(() =>
  browseLibrary(templateStore.templates, {
    query: query.value,
    folder: folder.value,
    order: order.value,
    summaries: summaries.value,
  })
);
const previewRows = 4;
const list = ref(null);
const expanded = ref(false);
const listHeight = ref(null);
const canExpand = computed(() => visible.value.length > previewRows);
watch([query, folder, order], () => {
  expanded.value = false;
  if (list.value) list.value.scrollTop = 0;
});
// Row heights vary with tags, longer progress text and touch mode. Measure
// only the first four; the remaining templates stay reachable by scrolling.
watch(
  [
    list,
    expanded,
    canExpand,
    () =>
      visible.value
        .slice(0, previewRows)
        .map((t) => t.id)
        .join(','),
  ],
  ([element, full, overflow], _, onCleanup) => {
    if (!element || full || !overflow) return;
    const rows = Array.from(element.children).slice(0, previewRows);
    const measure = () => {
      const height =
        rows.at(-1).getBoundingClientRect().bottom - rows[0].getBoundingClientRect().top;
      if (height > 0) listHeight.value = Math.ceil(height) + 'px';
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const row of rows) observer.observe(row);
    onCleanup(() => observer.disconnect());
  },
  { flush: 'post' }
);
watch(folders, (items) => {
  if (!items.includes(folder.value)) folder.value = '';
});
function describe(template) {
  if (template.options?.unplaced) return t('Place later');
  const summary = summaries.value?.get(template.id);
  if (!summary) return `${template.imageWidth} × ${template.imageHeight} px`;
  if (['wrong', 'remaining', 'unknown'].includes(order.value))
    return t('{w} wrong · {n} left · {u} unseen', {
      w: summary.foundWrong,
      n: summary.remaining,
      u: summary.totalRequired - summary.totalObserved,
    });
  if (!summary.totalRequired) return t(summary.excludedCount ? 'Excluded' : 'No pixels');
  if (!summary.totalObserved) return t('Waiting for map');
  return t('{percent}% · {n} left', {
    percent: summary.percentage,
    n: summary.remaining.toLocaleString(),
  });
}

const enabled = computed(() => templateStore.enabledTemplates.length);
const total = computed(() => templateStore.templates.length);

function cancelFile() {
  selectedFile.value = null;
  if (fileInputRef.value) fileInputRef.value.value = '';
}

async function run(action) {
  if (busy.value) return;
  busy.value = true;
  try {
    await action();
  } catch (error) {
    statusStore.handleDisplayError(error.message);
  } finally {
    busy.value = false;
  }
}

function setAll(value) {
  const ids = templateStore.templates.filter((t) => t.enabled !== value).map((t) => t.id);
  if (ids.length) run(() => templateStore.setTemplatesEnabled(ids, value));
}

function visit(template) {
  if (template?.options?.unplaced) {
    placement.value = template;
    return;
  }
  run(async () => {
    await flyToTemplate(template);
    templateStore.remember(template.id);
    emit('work');
  });
}

const handleColorConverter = () => {
  window.open(
    'https://pepoafonso.github.io/color_converter_wplace/',
    '_blank',
    'noopener noreferrer'
  );
};
</script>

<template>
  <div id="bm-contain-buttons-template" class="flex flex-col gap-2">
    <input
      id="bm-input-file-template"
      ref="fileInputRef"
      type="file"
      multiple
      :disabled="creating"
      class="hidden"
      accept=".zip,image/png, image/jpeg, image/webp, image/bmp, image/gif"
      @change="handleFileChange"
    />
    <div
      v-show="selectedFile"
      class="flex flex-col gap-2 rounded-mm-medium border border-mm-line p-2"
    >
      <button
        type="button"
        class="mm-quiet flex min-h-(--mm-control) items-center gap-2 px-1 py-2 text-mm-label"
        :disabled="creating"
        :title="t('Change image')"
        @click="handleUploadClick"
      >
        <MarbleIcon name="library" />
        <span class="truncate">{{ selectedFile?.name }}</span>
        <span class="ml-auto shrink-0 text-mm-action">{{ t('Change image') }}</span>
      </button>
      <p v-if="checkingColors" role="status" class="mm-caption">{{ t('Checking colors…') }}</p>
      <TemplateColorChoices
        v-else-if="colorReport?.unsupportedPixels"
        v-model="colorMode"
        :report="colorReport"
        :disabled="creating"
        @convert="handleColorConverter"
      />
      <div v-if="hints" class="grid gap-1 text-mm-caption">
        <p>{{ t('Check the shared position before saving.') }}</p>
        <BaseButton
          v-if="hints.internal"
          compact
          variant="secondary"
          @click="useHint(hints.internal)"
          >{{ t('Embedded') }} · {{ hints.internal.coords.join(',') }}</BaseButton
        >
        <BaseButton
          v-if="hints.external"
          compact
          variant="secondary"
          @click="useHint(hints.external)"
          >{{ t('File name') }} · {{ hints.external.coords.join(',') }}</BaseButton
        >
        <p
          v-if="
            hints.external &&
            hints.internal &&
            hints.internal.coords.join() !== hints.external.coords.join()
          "
          class="text-mm-danger"
        >
          {{ t('Positions disagree. Check which one to use.') }}
        </p>
      </div>
      <CoordinatesInput />
      <div class="grid grid-cols-2 gap-2">
        <BaseButton variant="secondary" :disabled="creating" @click="cancelFile">{{
          t('Cancel')
        }}</BaseButton>
        <BaseButton
          id="bm-button-create"
          :disabled="creating || checkingColors"
          :aria-busy="creating || checkingColors"
          @click="handleCreate"
        >
          {{ creating ? progress + '%' : t('Create') }}
        </BaseButton>
      </div>
    </div>
    <template v-if="!selectedFile">
      <div
        id="mm-template-sources"
        class="grid grid-cols-[1.04fr_1.05fr_1.13fr] gap-1 [&>button]:gap-1! [&>button]:px-0.5! [&>button]:whitespace-nowrap max-[360px]:[&>button]:text-[12px]! max-[390px]:[&_svg]:hidden"
      >
        <BaseButton id="bm-button-upload" @click="handleUploadClick">
          <MarbleIcon name="plus" /> {{ t('Upload image') }}
        </BaseButton>
        <BaseButton id="bm-button-import" variant="secondary" @click="showImport = true">
          <MarbleIcon name="library" /> {{ t('Import JSON') }}
        </BaseButton>
        <BaseButton
          id="mm-reference-open"
          variant="secondary"
          :title="t('Create a reference from the map')"
          @click="reference = true"
        >
          <MarbleIcon name="map" /> {{ t('Capture map') }}
        </BaseButton>
      </div>
      <p class="mm-caption">{{ t('Select multiple images or a ZIP to add a batch.') }}</p>
      <div v-if="total" id="mm-browse" class="grid grid-cols-2 gap-1.5 text-mm-caption">
        <div class="col-span-2 flex items-center justify-between">
          <h2 class="text-mm-label">{{ t('Search and sort') }}</h2>
          <span class="mm-caption">{{ visible.length }} / {{ total }}</span>
        </div>
        <input
          v-model="query"
          type="search"
          class="mm-field col-span-2 min-w-0"
          :placeholder="t('Name, folder or #tag')"
          :aria-label="t('Search templates')"
        />
        <select v-model="folder" :aria-label="t('Folder')" class="mm-field min-w-0">
          <option value="">{{ t('All folders') }}</option>
          <option v-for="f in folders" :key="f" :value="f">{{ f }}</option>
        </select>
        <select v-model="order" :aria-label="t('Sort templates')" class="mm-field min-w-0">
          <option value="manual">{{ t('List order') }}</option>
          <option value="name">{{ t('Name A-Z') }}</option>
          <option value="recent">{{ t('Recently edited') }}</option>
          <option value="wrong">{{ t('Most Wrong') }}</option>
          <option value="remaining">{{ t('Most remaining') }}</option>
          <option value="unknown">{{ t('Most unseen') }}</option>
        </select>
      </div>
      <BaseButton
        v-if="templateStore.soloId"
        compact
        variant="secondary"
        @click="templateStore.solo()"
        >{{ t('Restore selection') }}</BaseButton
      >
      <div class="flex items-center gap-1">
        <h2 v-if="settings.showTemplateHeader" class="mr-auto text-mm-label">
          {{ t('Templates') }}
        </h2>
        <template v-if="total && !templateStore.soloId">
          <BaseButton
            compact
            variant="quiet"
            :disabled="busy || enabled === total"
            @click="setAll(true)"
            >{{ t('All on') }}</BaseButton
          >
          <BaseButton compact variant="quiet" :disabled="busy || !enabled" @click="setAll(false)">{{
            t('All off')
          }}</BaseButton>
        </template>
      </div>
      <div
        v-if="visible.length"
        ref="list"
        id="mm-template-list"
        role="group"
        :aria-label="t('Active templates')"
        class="mm-scrollbar flex flex-col gap-1.5"
        :class="{ 'overflow-y-auto': canExpand && !expanded }"
        :style="{ maxHeight: canExpand && !expanded ? listHeight : undefined }"
      >
        <div
          v-for="template in visible"
          :key="template.id"
          class="flex min-w-0 shrink-0 items-center justify-between gap-1.5 rounded-mm-medium border p-2 max-[390px]:gap-0.5 max-[390px]:px-1.5"
          :class="
            (templateStore.soloId ? template.id === templateStore.soloId : template.enabled)
              ? 'border-mm-selected bg-mm-selected'
              : 'border-mm-line'
          "
        >
          <Checkbox
            class="flex-1 [&>span:last-child]:flex-1"
            :input-label="template.displayName"
            :model-value="
              templateStore.soloId ? template.id === templateStore.soloId : template.enabled
            "
            :disabled="busy || !!templateStore.soloId || !!template.options?.unplaced"
            @update:model-value="run(() => templateStore.updateTemplateState(template.id, $event))"
          >
            <span class="flex min-w-0 items-center gap-2 max-[390px]:gap-1.5">
              <span
                class="grid size-10 shrink-0 place-items-center overflow-hidden rounded-mm-small border border-mm-line bg-mm-surface max-[390px]:size-8"
              >
                <img
                  v-if="template.thumbnail"
                  :src="template.thumbnail"
                  alt=""
                  loading="lazy"
                  class="size-full object-contain [image-rendering:pixelated]"
                />
                <MarbleIcon v-else name="layers" />
              </span>
              <span class="min-w-0">
                <span class="block truncate text-mm-label" :title="template.displayName">{{
                  template.displayName
                }}</span>
                <span
                  v-if="template.options?.folder || template.options?.tags"
                  class="mm-caption block truncate"
                  >{{
                    [template.options.folder, ...(template.options.tags ?? []).map((s) => '#' + s)]
                      .filter(Boolean)
                      .join(' · ')
                  }}</span
                >
                <span class="mm-caption block text-balance break-keep wrap-anywhere">{{
                  template.workArea?.enabled
                    ? t('Area · {summary}', { summary: describe(template) })
                    : describe(template)
                }}</span>
              </span>
            </span>
          </Checkbox>
          <BaseButton
            v-if="template.imageWidth && template.imageHeight"
            compact
            variant="quiet"
            :aria-label="t('Options for {name}', { name: template.displayName })"
            :title="t('Template options')"
            @click="options = template"
            ><MarbleIcon name="more"
          /></BaseButton>
          <BaseButton
            v-if="template.imageWidth && template.imageHeight"
            variant="quiet"
            compact
            :active="!!template.workArea?.enabled"
            :disabled="busy"
            :title="t('Work area')"
            :aria-label="t('Work area for {name}', { name: template.displayName })"
            @click="areaTemplate = template"
          >
            <MarbleIcon name="fit" />
          </BaseButton>
          <BaseButton
            variant="quiet"
            compact
            :disabled="busy"
            :aria-label="
              t(template.options?.unplaced ? 'Position {name}' : 'Go to {name}', {
                name: template.displayName,
              })
            "
            @click="visit(template)"
          >
            <MarbleIcon name="location" class="max-[390px]:hidden" />
            {{ t(template.options?.unplaced ? 'Place' : 'Go') }}
          </BaseButton>
        </div>
      </div>
      <p v-else class="rounded-mm-medium bg-mm-subtle p-2.5 text-center text-mm-secondary">
        {{
          t(
            templateStore.isLoading
              ? 'Loading templates…'
              : total
                ? 'No matching templates'
                : 'No templates yet'
          )
        }}
      </p>
      <DisclosureHeader
        v-if="canExpand"
        :expanded="expanded"
        aria-controls="mm-template-list"
        @click="expanded = !expanded"
      >
        {{ t(expanded ? 'Collapse list' : 'Show all templates') }}
        <template #meta>{{ visible.length }}</template>
      </DisclosureHeader>
      <p v-if="total" class="mm-caption">{{ t('{n} of {total} active', { n: enabled, total }) }}</p>
      <div v-if="total" class="flex items-center gap-1.5">
        <BaseButton
          compact
          variant="secondary"
          :disabled="!visible.length"
          class="flex-1"
          @click="sharing = visible"
          >{{ t('Share matching images') }} · {{ visible.length }}</BaseButton
        >
        <BaseButton
          v-if="previous"
          compact
          variant="secondary"
          class="flex-1"
          @click="visit(previous)"
          ><span class="truncate">{{
            t('Resume {name}', { name: previous.displayName })
          }}</span></BaseButton
        >
      </div>
      <div class="flex flex-wrap justify-between gap-1 border-t border-mm-line pt-2">
        <BaseButton
          id="bm-button-manage"
          variant="quiet"
          compact
          :disabled="busy"
          @click="showManageModal = true"
        >
          <MarbleIcon name="more" /> {{ t('Manage') }}
        </BaseButton>
        <BaseButton id="bm-button-sync" variant="quiet" compact @click="showSync = true">
          {{ t('Sync') }}
        </BaseButton>
        <BaseButton
          id="bm-button-convert"
          variant="quiet"
          compact
          :title="t('Open external color converter')"
          @click="handleColorConverter"
          >{{ t('Color converter') }} <MarbleIcon name="arrow"
        /></BaseButton>
      </div>
    </template>

    <ReferenceModal v-if="reference" @close="reference = false" />
    <ShareImagesModal v-if="sharing" :templates="sharing" @close="sharing = null" />
    <BatchImagesModal
      v-if="batch"
      :files="batch"
      @close="batch = null"
      @saved="
        batch = null;
        query = '';
        folder = '';
      "
    />
    <TemplateSyncModal v-model="showSync" />
    <TemplateOptionsModal
      @share="
        sharing = [options];
        options = null;
      "
      v-if="options"
      :template="options"
      @position="
        placement = options;
        options = null;
      "
      @close="options = null"
    />
    <PlacementModal v-if="placement" :template="placement" @close="placement = null" />
    <WorkAreaModal v-if="areaTemplate" :template="areaTemplate" @close="areaTemplate = null" />
    <ManageTemplatesModal v-model="showManageModal" @visit="emit('work')" />
    <ImportTemplatesModal v-model="showImport" @imported="emit('work')" />
  </div>
</template>
