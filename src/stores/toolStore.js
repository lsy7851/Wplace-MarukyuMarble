// SPDX-License-Identifier: MPL-2.0
import { computed, ref, shallowRef } from 'vue';
import { defineStore } from 'pinia';
import { chromeStorageCompat } from '@/utils/storageCompat.js';
import { colorPalette } from '@/utils/colorPalette.js';

const key = 'mmToolProfiles';
export const actions = ['highlight', 'overlay', 'correction', 'nextGroup', 'nextScreen', 'quick'];
export function defaultProfile() {
  return {
    hideDone: false,
    hideLocked: false,
    contrast: false,
    follow: false,
    quick: false,
    locked: false,
    all: false,
    labels: true,
    keys: {
      highlight: 'KeyX',
      overlay: '',
      correction: '',
      nextGroup: '',
      nextScreen: '',
      quick: '',
    },
  };
}
export function readProfile(input) {
  const profile = defaultProfile();
  for (const name of Object.keys(profile))
    if (typeof input?.[name] === 'boolean' && name !== 'keys') profile[name] = input[name];
  const taken = new Set();
  for (const name of actions) {
    const code = input?.keys?.[name] ?? profile.keys[name];
    profile.keys[name] =
      typeof code === 'string' && /^(?:AltShift\+)?Key[A-Z]$/.test(code) && !taken.has(code)
        ? code
        : '';
    taken.add(profile.keys[name]);
  }
  return profile;
}

export const useToolStore = defineStore('tools', () => {
  const profiles = ref({ normal: defaultProfile(), review: defaultProfile() });
  const reviewing = ref(false);
  const current = computed(() => profiles.value[reviewing.value ? 'review' : 'normal']);
  const selected = ref(0),
    locked = shallowRef(new Set()),
    available = shallowRef(new Set());
  const activeColor = computed(() => colorPalette[selected.value]?.rgb.join(','));
  let changed = false;
  const ready = chromeStorageCompat.local
    .get(key)
    .then((data) => {
      if (changed || !data?.[key]) return;
      for (const mode of ['normal', 'review']) profiles.value[mode] = readProfile(data[key][mode]);
    })
    .catch(() => {});
  function inView(entry) {
    const p = current.value;
    return !(
      (p.hideDone && entry.stats.totalRequired && entry.stats.needsCrosshair === 0) ||
      (p.hideLocked && locked.value.has(entry.colorKey)) ||
      (p.follow && selected.value && activeColor.value !== entry.colorKey)
    );
  }
  function updatePalette(swatches) {
    const known = new Set(),
      disabled = new Set();
    let explicit;
    for (const { button, color } of swatches) {
      if (!color) continue;
      const index = colorPalette.indexOf(color);
      if (button.matches('[aria-pressed="true"],[aria-selected="true"],[data-selected="true"]'))
        explicit = index;
      if (index <= 0) continue;
      const key = color.rgb.join(',');
      if (button.matches(':disabled,[aria-disabled="true"],[data-locked="true"]')) {
        if (!color.free && !known.has(key)) disabled.add(key);
      } else {
        known.add(key);
        disabled.delete(key);
      }
    }
    if (explicit !== undefined) selected.value = explicit;
    else if (!swatches.length) selected.value = 0;
    if ([...known].join('|') !== [...available.value].join('|')) available.value = known;
    if ([...disabled].join('|') !== [...locked.value].join('|')) locked.value = disabled;
  }
  async function save(values) {
    changed = true;
    const next = { normal: readProfile(values.normal), review: readProfile(values.review) };
    await chromeStorageCompat.local.set({ [key]: next });
    profiles.value = next;
  }
  async function set(field, value) {
    const mode = reviewing.value ? 'review' : 'normal';
    return save({ ...profiles.value, [mode]: { ...current.value, [field]: value } });
  }
  return {
    current,
    profiles,
    ready,
    reviewing,
    selected,
    available,
    locked,
    activeColor,
    inView,
    updatePalette,
    save,
    set,
  };
});
