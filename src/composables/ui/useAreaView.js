// SPDX-License-Identifier: MPL-2.0
import { computed, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue';
import { useResizeObserver } from '@vueuse/core';
import {
  areaTransform,
  selectionCamera,
  zoomCamera,
  frameBox,
  onScreen,
} from '@/utils/areaViewport.js';
import { createAreaPreview } from '@/composables/rendering/areaPreview.js';
import { drawArea } from '@/composables/rendering/drawArea.js';

export function useAreaView(canvas, template, draft, load, brush) {
  const view = reactive({ width: 1, height: 1 });
  const entire = { x: template.imageWidth / 2, y: template.imageHeight / 2, k: 0 };
  const camera = shallowRef(entire);
  const preview = ref(false),
    message = ref('');
  const mapMode = computed(() => draft.state.mode === 'map');
  const transform = computed(() =>
    areaTransform(
      template,
      view,
      preview.value ? entire : camera.value,
      !preview.value && mapMode.value ? draft.row : null
    )
  );
  const options = reactive({
    hover: null,
    focus: null,
    touch: matchMedia('(pointer: coarse)').matches,
    preview,
  });
  const tiles = createAreaPreview(template, load, (status) => {
    message.value = status;
    invalidate();
  });
  let thumbnail,
    frame = 0,
    dpr = 1;
  if (template.thumbnail?.startsWith('data:image/')) {
    thumbnail = new Image();
    thumbnail.onload = invalidate;
    thumbnail.src = template.thumbnail;
  }
  function invalidate() {
    if (!frame && canvas.value) frame = requestAnimationFrame(render);
  }
  function render() {
    frame = 0;
    if (!canvas.value || view.width < 2 || view.height < 2) return;
    const ctx = canvas.value.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawArea(ctx, template, draft, view, transform.value, (c, t) => tiles.draw(c, t, thumbnail), {
      ...options,
      unit: brush.size,
      erase: brush.erase,
    });
  }
  watch(transform, (t) => {
    if (view.width >= 2 && view.height >= 2) message.value = tiles.update(t, view);
    invalidate();
  });
  watch([() => draft.state, options, () => brush.size, () => brush.erase], invalidate);
  function fit() {
    camera.value = entire;
  }
  function focus() {
    if (draft.valid) camera.value = selectionCamera(view, draft.row);
  }
  function visible() {
    const b = onScreen(transform.value, draft.row);
    return b.x >= 0 && b.y >= 0 && b.x + b.width <= view.width && b.y + b.height <= view.height;
  }
  function reveal() {
    if (!mapMode.value && draft.valid && !visible()) focus();
  }
  useResizeObserver(canvas, ([entry]) => {
    const { width, height } = entry.contentRect;
    if (width < 2 || height < 2 || !canvas.value) return;
    const first = view.width === 1;
    const keep = !first && visible();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    view.width = width;
    view.height = height;
    canvas.value.width = Math.round(width * dpr);
    canvas.value.height = Math.round(height * dpr);
    if (first && template.workArea && draft.valid && !mapMode.value) {
      const box = onScreen(transform.value, draft.row);
      if (
        (box.width < 44 && draft.row.width < template.imageWidth) ||
        (box.height < 44 && draft.row.height < template.imageHeight)
      )
        focus();
    } else if (keep) reveal();
    invalidate();
  });
  function zoom(factor, point) {
    if (mapMode.value) {
      draft.shape(frameBox(template, draft.row, draft.state.ratio, factor, true));
      return;
    }
    const center = { x: view.width / 2, y: view.height / 2 };
    const origin =
      !point && factor > 1 && draft.valid && transform.value.k === transform.value.fit
        ? onScreen(transform.value, {
            x: draft.row.x + draft.row.width / 2,
            y: draft.row.y + draft.row.height / 2,
            width: 0,
            height: 0,
          })
        : center;
    camera.value = zoomCamera(view, transform.value, factor, point ?? center, point ?? origin);
  }
  const level = computed(() =>
    !preview.value && mapMode.value
      ? Math.min(template.imageWidth / draft.row.width, template.imageHeight / draft.row.height)
      : transform.value.k / transform.value.fit
  );
  watch(mapMode, (map, was) => {
    if (was && !map) focus();
  });
  onScopeDispose(() => {
    cancelAnimationFrame(frame);
    if (thumbnail) thumbnail.onload = null;
    tiles.dispose();
  });
  return reactive({
    view,
    camera,
    preview,
    message,
    options,
    transform,
    focus,
    fit,
    zoom,
    level,
    reveal,
  });
}
