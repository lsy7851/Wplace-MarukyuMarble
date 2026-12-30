<script setup>
// SPDX-License-Identifier: MPL-2.0
import { computed, ref, onMounted, onScopeDispose } from 'vue';
import { t, translateError } from '@/i18n/index.js';
import { Template } from '@/models/Template.js';
import { useImageProcessing } from '@/composables/features/useImageProcessing.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useCoordinateStore } from '@/stores/coordinateStore.js';
import { useUserStore } from '@/stores/userStore.js';
import { numberToEncoded } from '@/utils/encoding.js';
import { collectFiles } from '@/utils/imageBundle.js';
import { embeddedHint, nameHint } from '@/utils/sharePng.js';
import BaseModal from '@/components/modals/BaseModal.vue';
import BaseButton from '@/components/common/BaseButton.vue';

const props = defineProps({ files: Array });
const emit = defineEmits(['close', 'saved']);
const store = useTemplateStore(),
  position = useCoordinateStore(),
  user = useUserStore();
const { inspectTemplateColors, createTemplateTiles } = useImageProcessing();
const rows = ref([]),
  error = ref(''),
  progress = ref(0),
  reading = ref(true),
  saving = ref(false),
  mode = ref('nearest');
const abort = new AbortController();
onScopeDispose(() => abort.abort());
const selected = computed(() => rows.value.filter((r) => r.selected));
const other = computed(() => selected.value.reduce((n, r) => n + r.unsupported, 0));
const ready = computed(
  () =>
    !reading.value &&
    selected.value.length &&
    selected.value.every(
      (r) => r.name.trim() && (r.later || Template.validateCoordinates(...r.coords))
    )
);
const labels = ['Tile X', 'Tile Y', 'Pixel X', 'Pixel Y'];
function positionAt(row, hint) {
  row.coords = [...hint.coords];
  row.later = false;
}
function clicked(row) {
  positionAt(row, { coords: [position.tileX, position.tileY, position.pixelX, position.pixelY] });
}
onMounted(async () => {
  try {
    const entries = await collectFiles(props.files);
    for (const entry of entries) {
      abort.signal.throwIfAborted();
      if (/\.wplace$/i.test(entry.name))
        throw new Error('This archive contains an unsupported template file.');
      const file = await entry.load();
      const internal = await embeddedHint(file),
        external = nameHint(entry.name);
      const hint = internal ?? external;
      const { unsupportedPixels } = await inspectTemplateColors(file, { signal: abort.signal });
      const { tileX, tileY, pixelX, pixelY } = position.inputCoordsObject;
      const coords = hint?.coords ?? [tileX, tileY, pixelX, pixelY];
      rows.value.push({
        entry,
        internal,
        external,
        selected: true,
        name: hint?.name || entry.name.replace(/\.[^.]+$/, ''),
        folder: entry.folder,
        coords: [...coords],
        later: !hint,
        unsupported: unsupportedPixels,
      });
    }
  } catch (e) {
    rows.value = [];
    if (!abort.signal.aborted) error.value = e.message;
  } finally {
    reading.value = false;
  }
});
async function save() {
  if (!ready.value || saving.value) return;
  saving.value = true;
  progress.value = 0;
  error.value = '';
  try {
    const staged = [];
    for (const row of selected.value) {
      const coords = row.later ? [0, 0, 0, 0] : [...row.coords];
      const file = await row.entry.load();
      const { tiles, textures, ...metadata } = await createTemplateTiles(file, coords, {
        colorMode: row.unsupported ? mode.value : 'original',
      });
      const template = new Template({
        ...metadata,
        id: crypto.randomUUID(),
        authorID: numberToEncoded(user.userId || 0),
        displayName: row.name.trim(),
        coords,
        enabled: !row.later,
        options: { folder: row.folder, unplaced: row.later },
      });
      staged.push({ template, tiles, textures });
      progress.value++;
    }
    await store.addTemplates(staged);
    emit('saved');
  } catch (e) {
    error.value = e.message;
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <BaseModal
    :model-value="true"
    :title="t('Add images')"
    :close-on-esc="!saving"
    :show-close="!saving"
    @close="emit('close')"
  >
    <fieldset class="grid gap-2 text-mm-label" :disabled="saving || reading">
      <p class="mm-caption">
        {{
          t(
            'Review positions before saving. Images without a position stay hidden until you place them. Existing templates are kept.'
          )
        }}
      </p>
      <p v-if="reading" role="status">{{ t('Checking images…') }} {{ rows.length }}</p>
      <label v-if="other" class="grid gap-1"
        >{{ t('{n} unsupported pixels', { n: other }) }}
        <select v-model="mode" class="mm-field">
          <option value="nearest">{{ t('Convert to nearest color') }}</option>
          <option value="transparent">{{ t('Make transparent') }}</option>
          <option value="original">{{ t('Keep original colors') }}</option>
        </select>
      </label>
      <article
        v-for="(row, i) in rows"
        :key="i"
        class="grid min-w-0 gap-1.5 rounded-mm-small border border-mm-line p-2"
      >
        <label class="flex min-w-0 items-center gap-1"
          ><input v-model="row.selected" type="checkbox" /><span class="truncate">{{
            row.entry.path
          }}</span></label
        >
        <template v-if="row.selected">
          <div class="grid grid-cols-2 gap-1">
            <input
              v-model="row.name"
              class="mm-field min-w-0"
              maxlength="300"
              :aria-label="t('Template name')"
            />
            <input
              v-model="row.folder"
              class="mm-field min-w-0"
              maxlength="240"
              :placeholder="t('Folder')"
              :aria-label="t('Folder')"
            />
          </div>
          <div v-if="row.internal || row.external" class="flex flex-wrap gap-1">
            <BaseButton
              v-if="row.internal"
              compact
              variant="secondary"
              @click="positionAt(row, row.internal)"
              >{{ t('Embedded') }} · {{ row.internal.coords.join(',') }}</BaseButton
            >
            <BaseButton
              v-if="row.external"
              compact
              variant="secondary"
              @click="positionAt(row, row.external)"
              >{{ t('File name') }} · {{ row.external.coords.join(',') }}</BaseButton
            >
          </div>
          <p
            v-if="
              row.internal &&
              row.external &&
              row.internal.coords.join() !== row.external.coords.join()
            "
            class="text-mm-danger"
          >
            {{ t('Positions disagree. Check which one to use.') }}
          </p>
          <div class="flex flex-wrap items-center gap-2">
            <label><input v-model="row.later" type="checkbox" /> {{ t('Place later') }}</label>
            <BaseButton v-if="position.hasCoords" compact variant="quiet" @click="clicked(row)">{{
              t('Use clicked pixel')
            }}</BaseButton>
          </div>
          <div v-if="!row.later" class="grid grid-cols-4 gap-1">
            <label
              v-for="(label, j) in labels"
              :key="label"
              class="grid min-w-0 gap-1 text-mm-caption"
              >{{ t(label) }}
              <input
                v-model.number="row.coords[j]"
                type="number"
                min="0"
                :max="j < 2 ? 2047 : 999"
                class="mm-field mm-number w-full min-w-0 px-1"
              />
            </label>
          </div>
        </template>
      </article>
      <p v-if="error" role="alert" class="text-mm-danger">{{ translateError(error) }}</p>
    </fieldset>
    <template #footer>
      <BaseButton variant="quiet" :disabled="saving" @click="emit('close')">{{
        t('Cancel')
      }}</BaseButton>
      <BaseButton id="mm-save-batch" :disabled="!ready || saving" @click="save">{{
        saving ? progress + ' / ' + selected.length : t('Add {n} images', { n: selected.length })
      }}</BaseButton>
    </template>
  </BaseModal>
</template>
