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
import { useUserStore } from '@/stores/userStore.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { storeToRefs } from 'pinia';
import { computed } from 'vue';

const userStore = useUserStore();
const settingsStore = useSettingsStore();

// Extract only the refs we need from user store
const {
  userName,
  isLoggedIn,
  dropletsFormatted,
  pixelsToNextLevel,
  pixelsToNextLevelFormatted,
  currentCharges,
  maxCharges,
  timeToFullChargeFormatted,
  isFullyCharged,
} = storeToRefs(userStore);

// Extract visibility settings from settings store
const { showUsername, showDroplets, showNextLevel, showFullCharge } = storeToRefs(settingsStore);

// Computed for charge display status
const chargeStatus = computed(() => {
  if (isFullyCharged.value || timeToFullChargeFormatted.value === 'FULL') {
    return { type: 'full', text: 'FULL' };
  }
  if (timeToFullChargeFormatted.value) {
    return {
      type: 'charging',
      text: timeToFullChargeFormatted.value,
      info: `(${Math.floor(currentCharges.value)}/${maxCharges.value})`,
    };
  }
  return { type: 'na', text: 'N/A' };
});
</script>
<template>
  <section
    v-if="showUsername || showDroplets || showNextLevel || showFullCharge"
    id="bm-contain-userinfo"
    class="mm-caption flex flex-col gap-1.5 border-t border-mm-line px-2 pt-2 pb-1 wrap-anywhere"
  >
    <h3 v-if="settingsStore.showInformationHeader" class="text-mm-label text-mm-text">
      {{ t('Information') }}
    </h3>
    <div v-if="showUsername" id="bm-user-name">
      <p id="bm-user-name-content">
        {{ t('Username') }} <b>{{ isLoggedIn ? (userName ?? t('loading…')) : t('Guest') }}</b>
      </p>
    </div>
    <p v-if="showDroplets" id="bm-user-droplets-content">
      {{ t('Droplets') }} <b>{{ dropletsFormatted || t('loading…') }}</b>
    </p>
    <p v-if="showNextLevel" id="bm-user-nextlevel-content">
      {{ t('Next level in') }}
      <b>{{
        isLoggedIn
          ? t(pixelsToNextLevel === 1 ? '{n} pixel' : '{n} pixels', {
              n: pixelsToNextLevelFormatted,
            })
          : t('N/A')
      }}</b>
    </p>
    <p v-if="showFullCharge" id="bm-user-fullcharge-content">
      {{ t('Full Charge in') }}
      <b
        :class="{
          'text-mm-success': chargeStatus.type === 'full',
          'text-mm-warning': chargeStatus.type === 'charging',
        }"
        >{{ t(chargeStatus.text) }}</b
      >
      <span v-if="chargeStatus.info"> {{ chargeStatus.info }}</span>
    </p>
  </section>
</template>
