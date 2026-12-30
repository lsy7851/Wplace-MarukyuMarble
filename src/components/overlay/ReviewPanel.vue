<script setup>
// SPDX-License-Identifier: MPL-2.0
import { useEventBus } from '@vueuse/core';
import { computed, ref, watch } from 'vue';
import { useReviewStore } from '@/stores/reviewStore.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useNavigation } from '@/composables/ui/useNavigation.js';
import PixelInspection from '@/components/overlay/PixelInspection.vue';
import PracticeModal from '@/components/modals/PracticeModal.vue';
import { usePaintingGuide } from '@/composables/ui/usePaintingGuide.js';
import { pixelAt } from '@/workers/reviewGroups.js';
import { keys, mapCoords } from '@/workers/reviewPixels.js';
import { colorPalette } from '@/utils/colorPalette.js';
import BaseButton from '@/components/common/BaseButton.vue';
import { t, translateError } from '@/i18n/index.js';

const review = useReviewStore(),
  store = useTemplateStore();
const navigation = useNavigation();
const { screen, showGroup: group, screens, page, cell, device, save, clear } = usePaintingGuide();
const practice = ref(false);
useEventBus('mm-review-navigation').on((action) => {
  if (action === 'nextGroup') group(1);
  if (action === 'nextScreen') screen(screens.value ? 1 : 0);
});
const index = ref(-1);
const available = computed(() =>
  colorPalette
    .map((c, i) => ({ i, label: t(c.name), n: review.result?.numbers[i] ?? 0 }))
    .filter((c) => c.i && (c.n || c.i === review.color))
);
const unknown = computed(() =>
  Math.max(0, review.totals.totalRequired - review.totals.totalObserved)
);
const comparison = computed(() => review.result?.comparison);
const number = (n) => n.toLocaleString();
watch(
  () => review.detail,
  () => (index.value = -1),
  { flush: 'sync' }
);
async function go(x, y) {
  try {
    await navigation.flyToCoordinates(
      mapCoords(x, y),
      19.5,
      review.detail?.kind === 'missing' ? 'missing' : 'wrong'
    );
  } catch (e) {
    review.error = e.message;
  }
}
function pixel(by) {
  clear();
  const group = review.detail;
  if (!group) return;
  index.value = ((index.value < 0 && by < 0 ? 0 : index.value) + by + group.count) % group.count;
  const point = pixelAt(group, index.value);
  if (point) go(...point);
}
function setSize(type, size) {
  save(type, size);
  practice.value = false;
}
function showConflict() {
  for (const [name, { firstConflict: p }] of review.summaries)
    if (p) {
      const [tx, ty] = name.split(',').map(Number);
      return go(tx * 1000 + p[0], ty * 1000 + p[1]);
    }
}
</script>
<template>
  <div
    v-if="store.enabledTemplates.length || review.enabled"
    id="mm-review"
    class="grid min-w-0 gap-1.5 text-mm-caption"
  >
    <div class="flex items-center gap-1">
      <BaseButton
        id="mm-review-toggle"
        compact
        class="flex-1"
        variant="secondary"
        :active="review.enabled"
        @click="review.enabled = !review.enabled"
        >{{ t('Correction mode') }}</BaseButton
      >
      <BaseButton
        v-if="review.conflicts"
        compact
        variant="quiet"
        class="text-mm-danger"
        @click="showConflict"
        >{{ t('{n} conflicts', { n: number(review.conflicts) }) }}</BaseButton
      >
    </div>
    <PixelInspection />
    <label v-if="review.conflicts || store.referenceId" class="grid gap-1"
      >{{ t('Resolve overlaps using') }}
      <select
        id="mm-reference"
        class="mm-field w-full"
        :value="store.referenceId"
        @change="store.setReference($event.target.value)"
      >
        <option value="">{{ t('Skip conflicting targets') }}</option>
        <option v-for="layer in store.enabledTemplates" :key="layer.id" :value="layer.id">
          {{ layer.displayName }}
        </option>
      </select>
    </label>
    <div
      v-if="review.enabled"
      class="grid gap-1.5 rounded-mm-small border border-mm-line bg-mm-surface p-2"
      :aria-busy="review.busy"
    >
      <div class="flex flex-wrap gap-1">
        <BaseButton
          v-for="kind in ['wrong', 'missing']"
          :id="'mm-review-' + kind"
          :key="kind"
          compact
          variant="toggle"
          :active="review.kind === kind"
          @click="review.kind = kind"
        >
          {{ kind === 'wrong' ? t('Wrong') : t('Missing') }}
          {{ number(kind === 'wrong' ? review.totals.foundWrong : review.totals.foundMissing) }}
        </BaseButton>
        <BaseButton
          compact
          variant="toggle"
          :active="review.kind === 'both'"
          @click="review.kind = 'both'"
          >{{ t('Both') }}</BaseButton
        >
        <BaseButton
          v-if="review.baseline"
          :title="t('Lost')"
          compact
          variant="toggle"
          :active="review.kind === 'regressed'"
          @click="review.kind = 'regressed'"
          >{{ t('Lost') }} {{ comparison?.lost ?? 0 }}</BaseButton
        >
      </div>
      <div class="flex flex-wrap justify-between gap-1 text-mm-secondary">
        <span>{{
          review.busy ? t('Checking…') : t('{n} unobserved', { n: number(unknown) })
        }}</span>
        <span v-if="review.result" id="mm-review-count">{{
          t('{n} groups · {p} pixels', {
            n: number(review.result.groups),
            p: number(review.result.total),
          })
        }}</span>
      </div>
      <div class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-1">
        <select
          id="mm-review-color"
          v-model.number="review.color"
          class="mm-field min-w-0"
          :aria-label="t('Target color')"
        >
          <option :value="0">{{ t('All target colors') }}</option>
          <option v-for="c in available" :key="c.i" :value="c.i">
            {{ c.label }} · {{ number(c.n) }}
          </option>
        </select>
        <select v-model="review.sort" :aria-label="t('Group order')" class="mm-field">
          <option value="size">{{ t('Largest') }}</option>
          <option value="nearest">{{ t('Nearest') }}</option>
          <option value="color">{{ t('By color') }}</option>
        </select>
      </div>
      <div v-if="review.detail" class="grid gap-1">
        <div class="flex min-w-0 items-center gap-1">
          <span
            class="size-3.5 shrink-0 rounded-sm border border-mm-line"
            :style="{ backgroundColor: 'rgb(' + keys[review.detail.color] + ')' }"
          />
          <strong class="truncate"
            >{{ review.detail.kind === 'missing' ? '○' : '×' }}
            {{ t(colorPalette[review.detail.color].name) }} ·
            {{ number(review.detail.count) }}</strong
          >
          <span class="ml-auto tabular-nums"
            >{{ review.page * 80 + review.selected + 1 }} / {{ number(review.result.groups) }}</span
          >
        </div>
        <div class="grid grid-cols-[auto_1fr_auto] gap-1">
          <BaseButton
            compact
            variant="secondary"
            :aria-label="t('Previous group')"
            @click="group(-1)"
            >‹</BaseButton
          >
          <BaseButton id="mm-review-go" compact @click="group(0)">{{ t('Show group') }}</BaseButton>
          <BaseButton
            compact
            id="mm-next-group"
            variant="secondary"
            :aria-label="t('Next group')"
            @click="group(1)"
            >›</BaseButton
          >
        </div>
        <div class="grid grid-cols-[auto_1fr_auto] gap-1">
          <BaseButton
            compact
            variant="secondary"
            :aria-label="t('Previous screen')"
            :disabled="!screens || screens < 2"
            @click="screen(-1)"
            >‹</BaseButton
          >
          <BaseButton id="mm-review-screen" compact variant="secondary" @click="screen(0)">{{
            review.screen
              ? t('Screen {i}/{n} · {p} pixels', {
                  i: page + 1,
                  n: screens,
                  p: review.screen.count,
                })
              : t('Work by screen')
          }}</BaseButton>
          <BaseButton
            compact
            variant="secondary"
            :aria-label="t('Next screen')"
            :disabled="!screens || screens < 2"
            @click="screen(1)"
            >›</BaseButton
          >
        </div>
        <div class="flex items-center justify-between">
          <BaseButton compact variant="quiet" @click="pixel(-1)">{{
            t('Previous pixel')
          }}</BaseButton>
          <span v-if="index >= 0" class="tabular-nums">{{ number(index + 1) }}</span>
          <BaseButton compact variant="quiet" @click="pixel(1)">{{ t('Next pixel') }}</BaseButton>
        </div>
      </div>
      <p v-else-if="!review.busy" class="text-mm-secondary">
        {{ t('No matching groups in recently observed tiles.') }}
      </p>
      <details>
        <summary class="cursor-pointer py-1 text-mm-label">{{ t('Group settings') }}</summary>
        <div class="grid gap-1 py-1">
          <BaseButton compact variant="secondary" id="mm-practice" @click="practice = true"
            >{{ t('Adjust paint zoom') }} · {{ cell }} px</BaseButton
          >
          <label
            ><input v-model="review.dim" type="checkbox" />
            {{ t('Dim surrounding artwork') }}</label
          >
          <label
            ><input v-model="review.diagonal" type="checkbox" />
            {{ t('Join diagonal neighbors') }}</label
          >
          <label
            ><input v-model="review.hidden" type="checkbox" /> {{ t('Skip excluded colors') }} ({{
              review.result?.skipped ?? 0
            }})</label
          >
          <BaseButton
            v-if="review.sort === 'nearest'"
            compact
            variant="secondary"
            @click="review.list(true)"
            >{{ t('Sort from current center') }}</BaseButton
          >
          <p v-if="review.unsupported">
            {{ t('{n} non-palette targets cannot be grouped.', { n: number(review.unsupported) }) }}
          </p>
        </div>
      </details>
      <details id="mm-review-history">
        <summary class="cursor-pointer py-1 text-mm-label">{{ t('Local history') }}</summary>
        <div class="grid gap-1">
          <p class="text-mm-secondary">
            {{
              t('Only recent tiles are compared. The latest three snapshots stay on this device.')
            }}
          </p>
          <BaseButton
            id="mm-review-save"
            compact
            variant="secondary"
            :disabled="review.busy || !review.totals.totalObserved"
            @click="review.capture"
            >{{ t('Save snapshot') }}</BaseButton
          >
          <div v-for="s in review.snapshots" :key="s.id" class="flex items-center gap-1">
            <BaseButton
              compact
              class="flex-1"
              variant="quiet"
              :active="review.baseline === s.id"
              :disabled="s.scope !== review.scope"
              @click="review.compare(review.baseline === s.id ? '' : s.id)"
              >{{ new Date(s.at).toLocaleString() }}</BaseButton
            >
            <BaseButton
              compact
              variant="quiet"
              :aria-label="t('Delete snapshot')"
              @click="review.remove(s.id)"
              >×</BaseButton
            >
          </div>
          <span v-if="review.snapshots.some((s) => s.scope !== review.scope)">{{
            t('Dimmed entries use a different selection.')
          }}</span>
          <output v-if="review.baseline && comparison">{{
            t('{n} compared · {c} changed · {g} fixed · {l} lost', {
              n: comparison.comparable,
              c: comparison.changed,
              g: comparison.gained,
              l: comparison.lost,
            })
          }}</output>
        </div>
      </details>
      <p v-if="review.error" role="alert" class="text-mm-danger">
        {{ translateError(review.error) }}
      </p>
    </div>
    <PracticeModal
      v-if="practice"
      :cell="cell"
      :device="device"
      @save="setSize"
      @close="practice = false"
    />
  </div>
</template>
