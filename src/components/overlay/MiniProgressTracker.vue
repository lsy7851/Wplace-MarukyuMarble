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
import { t } from '@/i18n/index.js';
import { computed } from 'vue';
import OverlayVisibility from '@/components/overlay/OverlayVisibility.vue';
import BaseButton from '@/components/common/BaseButton.vue';
import MarbleIcon from '@/components/common/MarbleIcon.vue';
import ProgressBar from '@/components/common/ProgressBar.vue';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useColorFilterStore } from '@/stores/colorFilterStore.js';
import { useDisplayedTemplates } from '@/composables/features/useDisplayedTemplates.js';
import { useProgressTracking } from '@/composables/features/useProgressTracking.js';

defineProps({ minimized: Boolean, correction: Boolean });
defineEmits(['templates', 'colors']);
const settings = useSettingsStore();
const templates = useTemplateStore();
const preferences = useColorFilterStore();
const { focused, tracked } = useDisplayedTemplates();
const { aggregatedProgress: progress, formatNumber } = useProgressTracking();
const count = computed(() => templates.enabledTemplates.length);
const title = computed(() =>
  tracked.value.length === 1
    ? tracked.value[0].displayName
    : t('{n} active templates', { n: count.value })
);
const preview = computed(() => tracked.value.length === 1 && tracked.value[0].thumbnail);
const scoped = computed(() => tracked.value.some((template) => template.workArea?.enabled));
const complete = computed(() => progress.value.totalRequired > 0 && !progress.value.remaining);
</script>

<template>
  <div
    v-if="!count && !minimized"
    class="flex flex-col items-center gap-2 rounded-mm-medium bg-mm-subtle p-2.5 text-center"
  >
    <span
      class="grid size-10 place-items-center rounded-mm-medium bg-mm-selected text-mm-on-selected"
    >
      <MarbleIcon name="layers" class="size-5!" />
    </span>
    <div>
      <h2 class="text-mm-heading">
        {{
          templates.isLoading
            ? t('Loading templates…')
            : templates.templates.length
              ? t('No active templates')
              : t('Add your first template')
        }}
      </h2>
      <p v-if="!templates.isLoading" class="mt-1 text-mm-body text-mm-secondary">
        {{
          correction
            ? t('Activate a template to find wrong and missing pixels by color.')
            : templates.templates.length
              ? t('Turn on one or more saved templates to track them here.')
              : t('Add an image or import a backup to start tracking pixels on the map.')
        }}
      </p>
    </div>
    <BaseButton v-if="!templates.isLoading" @click="$emit('templates')">
      <MarbleIcon :name="templates.templates.length ? 'layers' : 'plus'" />
      {{ t(templates.templates.length ? 'Choose templates' : 'Add template') }}
    </BaseButton>
  </div>

  <div
    v-else-if="minimized && count && settings.miniTrackerEnabled && !settings.collapseMinEnabled"
    id="bm-mini-tracker"
    :title="title"
    class="flex w-full flex-col items-center gap-1 text-mm-caption tabular-nums"
  >
    <template v-if="progress.totalRequired">
      <b>{{ progress.percentage }}%</b>
      <span
        class="w-full truncate text-center text-mm-secondary"
        :title="t('{n} left', { n: formatNumber(progress.remaining) })"
      >
        {{ t('{n} left', { n: formatNumber(progress.remaining) }) }}
      </span>
    </template>
    <span v-else class="text-center">{{ t(progress.excludedCount ? 'Excluded' : 'Empty') }}</span>
  </div>

  <div v-else-if="!minimized" class="flex flex-col gap-2">
    <div
      :id="settings.miniTrackerEnabled ? 'bm-mini-tracker' : undefined"
      class="flex flex-col gap-1.5"
    >
      <div class="flex items-center gap-2">
        <button
          type="button"
          :title="t('Choose templates')"
          :aria-label="t('Choose templates')"
          @click="$emit('templates')"
          class="mm-quiet grid size-[max(36px,var(--mm-compact))] shrink-0 place-items-center overflow-hidden rounded-mm-small border border-mm-line bg-mm-subtle text-mm-secondary"
        >
          <img
            v-if="preview"
            :src="preview"
            alt=""
            class="size-full object-contain [image-rendering:pixelated]"
          />
          <MarbleIcon v-else name="layers" class="size-5!" />
        </button>
        <div class="min-w-0 flex-1">
          <h2 class="truncate text-mm-heading" :title="title">{{ title }}</h2>
          <p class="mm-caption mt-0.5">
            <span v-if="templates.overlayHidden" class="text-mm-warning">{{
              t('Hidden on map')
            }}</span>
            <template v-else-if="scoped && tracked.length === 1"
              >{{ t('Work area ·') }} {{ tracked[0].imageWidth }} ×
              {{ tracked[0].imageHeight }} px</template
            >
            <template v-else-if="scoped">{{ t('Includes work areas') }}</template>
            <template v-else-if="focused && count > 1">{{
              t('1 of {n} active in view', { n: count })
            }}</template>
            <template v-else-if="count > 1">{{ t('Combined progress') }}</template>
            <template v-else
              >{{ tracked[0].imageWidth }} × {{ tracked[0].imageHeight }} px</template
            >
          </p>
        </div>
        <OverlayVisibility />
      </div>
      <template v-if="settings.miniTrackerEnabled">
        <template v-if="progress.totalRequired">
          <div class="flex flex-col gap-1 rounded-mm-medium bg-mm-subtle px-2 py-1.5 tabular-nums">
            <div class="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2">
              <strong class="text-mm-metric">{{ progress.percentage }}%</strong>
              <p class="mm-caption col-span-2 row-start-2">
                {{
                  t('{done} / {total} pixels painted', {
                    done: formatNumber(progress.totalPainted),
                    total: formatNumber(progress.totalRequired),
                  })
                }}
              </p>
              <span
                class="col-start-2 row-start-1 flex flex-wrap items-center justify-end gap-1 text-right text-mm-label"
              >
                <template v-if="complete">
                  <MarbleIcon name="check" class="text-mm-success" /> {{ t('Complete') }}
                </template>
                <template v-else>{{
                  t('{n} left', { n: formatNumber(progress.remaining) })
                }}</template>
              </span>
            </div>
            <ProgressBar
              :percentage="progress.percentage"
              :label="t('{name} progress', { name: title })"
            />
            <dl
              v-if="!correction"
              id="mm-work-counts"
              class="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-mm-caption"
            >
              <div class="flex items-center gap-1">
                <dt class="flex items-center gap-1 text-mm-secondary">
                  <MarbleIcon name="error" :class="{ 'text-mm-error': progress.foundWrong }" />
                  {{ t('Wrong') }}
                </dt>
                <dd class="font-semibold">{{ formatNumber(progress.foundWrong) }}</dd>
              </div>
              <div class="flex items-center gap-1">
                <dt class="flex items-center gap-1 text-mm-secondary">
                  <MarbleIcon name="blank" />{{ t('Missing') }}
                </dt>
                <dd class="font-semibold">{{ formatNumber(progress.foundMissing) }}</dd>
              </div>
            </dl>
            <p
              v-if="progress.totalObserved < progress.totalRequired"
              class="mm-caption flex items-center gap-1.5"
            >
              <MarbleIcon name="clock" />
              {{
                progress.totalObserved
                  ? t(
                      progress.totalRequired - progress.totalObserved === 1
                        ? '{n} pixel not checked yet'
                        : '{n} pixels not checked yet',
                      { n: formatNumber(progress.totalRequired - progress.totalObserved) }
                    )
                  : t('Waiting for map tiles')
              }}
            </p>
          </div>
        </template>
        <p v-else class="rounded-mm-medium bg-mm-subtle p-2 text-mm-secondary">
          {{
            t(progress.excludedCount ? 'All colors excluded from progress' : 'No paintable pixels')
          }}
        </p>
        <button
          v-if="progress.excludedCount || preferences.includeWrongPixels"
          :disabled="preferences.savingExclusions"
          type="button"
          class="mm-quiet flex min-h-(--mm-compact) flex-wrap items-center gap-x-2 px-2 text-left text-mm-caption"
          @click="$emit('colors')"
        >
          <span v-if="progress.excludedCount">{{
            t(progress.excludedCount === 1 ? '{n} color excluded' : '{n} colors excluded', {
              n: progress.excludedCount,
            })
          }}</span>
          <span v-if="preferences.includeWrongPixels">{{
            t('Wrong pixels counted as painted')
          }}</span>
          <MarbleIcon name="right" class="ml-auto" />
        </button>
      </template>
    </div>
  </div>
</template>
