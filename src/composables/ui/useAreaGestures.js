// SPDX-License-Identifier: MPL-2.0
import { computed, ref, toRaw } from 'vue';
import { selectionBetween } from '@/utils/workArea.js';
import { stampAt, paintBlocks } from '@/utils/areaBlocks.js';
import {
  clamp,
  frameBox,
  hitRect,
  moveBox,
  onScreen,
  resizeBox,
  zoomCamera,
} from '@/utils/areaViewport.js';

export function useAreaGestures(template, draft, board, brush) {
  const { imageWidth: w, imageHeight: h } = template;
  const pointers = new Map();
  const pan = ref(false),
    busy = ref(false),
    cursor = ref('crosshair'),
    edge = ref('w');
  const mode = computed(() => draft.state.mode);
  const map = () => mode.value === 'map';
  let drag,
    pinch,
    space = false,
    keyCell,
    wheel;
  const point = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const local = (p, t = board.transform) => ({ x: (p.x - t.x) / t.k, y: (p.y - t.y) / t.k });
  const cell = (p) => ({
    x: clamp(Math.floor(p.x), 0, w - 1),
    y: clamp(Math.floor(p.y), 0, h - 1),
  });
  const corner = (p) => [clamp(Math.round(p.x), 0, w), clamp(Math.round(p.y), 0, h)];
  function hit(p, touch) {
    if (map()) return 'frame';
    if (pan.value || space) return 'pan';
    if (mode.value !== 'rectangle') return mode.value;
    const r = draft.row;
    return draft.valid
      ? hitRect(onScreen(board.transform, r), p, touch, r.width === w && r.height === h)
      : 'draw';
  }
  function hover(e) {
    const p = point(e),
      action = hit(p, false);
    cursor.value = ['frame', 'pan'].includes(action)
      ? 'grab'
      : action === 'move'
        ? 'move'
        : action.length <= 2
          ? action + '-resize'
          : 'crosshair';
    board.options.hover = action === 'blocks' ? local(p) : null;
  }
  function clear() {
    board.options.focus = null;
    board.options.hover = null;
    keyCell = null;
    cursor.value = pan.value || map() ? 'grab' : 'crosshair';
  }
  function finish(cancel) {
    const previous = pinch ?? drag;
    pinch = drag = null;
    if (previous) {
      if (cancel) {
        draft.restore(previous.before);
        board.camera = previous.camera;
      } else draft.commit(previous.before);
    }
    clear();
  }
  function gesture() {
    const [a, b] = pointers.values();
    return {
      gap: Math.max(2, Math.hypot(a.x - b.x, a.y - b.y)),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }
  function paint(p) {
    const size = brush.size;
    const stamp = stampAt(template, size, p);
    // The gutter belongs to the handles, not to the last row of pixels.
    // Break the stroke here so re-entry never paints a line across the image.
    if (!stamp) {
      drag.previous = drag.last = board.options.hover = null;
      return;
    }
    const here = cell(p);
    if (drag.last?.x !== stamp.x || drag.last.y !== stamp.y) {
      const parts = paintBlocks(
        template,
        draft.blocks ?? [],
        size,
        drag.previous ?? here,
        here,
        brush.erase
      );
      draft.paint(parts);
    }
    drag.previous = board.options.hover = here;
    drag.last = stamp;
  }
  function start(e) {
    if (
      board.preview ||
      (e.button !== 0 && e.button !== 1) ||
      pointers.size >= 2 ||
      (pointers.size && !drag)
    )
      return;
    wheel = null;
    const p = point(e);
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, p);
    busy.value = true;
    draft.error = '';
    clear();
    const touch = e.pointerType === 'touch';
    board.options.touch = touch;
    if (pointers.size === 2) {
      // Pinching must not add a point, paint the first cell, or leave a
      // one-finger drag armed when either finger is lifted.
      finish(true);
      const g = gesture();
      pinch = {
        ...g,
        origin: local(g.mid),
        before: draft.state,
        camera: toRaw(board.camera),
        t: board.transform,
        rect: draft.row,
      };
      return;
    }
    const action = e.button === 1 && !map() ? 'pan' : hit(p, touch);
    const a = local(p);
    drag = {
      action,
      p,
      a,
      before: draft.state,
      camera: toRaw(board.camera),
      t: board.transform,
      rect: draft.row,
    };
    if (action === 'frame' || action === 'pan') cursor.value = 'grabbing';
    if (action.length <= 2) edge.value = action.at(-1);
    if (action === 'lasso') draft.change({ drawing: [corner(a)] }, false);
    if (action === 'blocks') update(p);
  }
  function update(p) {
    try {
      if (pinch) {
        const { gap, mid } = gesture(),
          scale = gap / pinch.gap;
        if (map()) {
          const b = frameBox(template, pinch.rect, draft.state.ratio, scale);
          draft.shape(
            moveBox(
              template,
              b,
              (pinch.mid.x - mid.x) / (pinch.t.k * scale),
              (pinch.mid.y - mid.y) / (pinch.t.k * scale)
            ),
            false
          );
        } else board.camera = zoomCamera(board.view, pinch.t, scale, mid, pinch.origin);
        return;
      }
      if (!drag) return;
      const { action, t, rect } = drag,
        b = local(p, t);
      const dx = b.x - drag.a.x,
        dy = b.y - drag.a.y;
      if (action === 'blocks') return paint(b);
      if (!drag.moved && Math.hypot(p.x - drag.p.x, p.y - drag.p.y) < 2) return;
      drag.moved = true;
      if (action === 'pan') {
        board.camera = {
          x: (board.view.width / 2 - t.x) / t.k - dx,
          y: (board.view.height / 2 - t.y) / t.k - dy,
          k: t.k,
        };
      } else if (action === 'frame') draft.shape(moveBox(template, rect, -dx, -dy), false);
      else if (action === 'move') draft.shape(moveBox(template, rect, dx, dy), false);
      else if (action === 'polygon') return;
      else if (action === 'lasso') draft.append(corner(b), false);
      else if (action === 'draw') draft.shape(selectionBetween(cell(drag.a), cell(b)), false);
      else draft.shape(resizeBox(template, rect, action, dx, dy), false);
      if (action === 'pan' || action === 'frame' || action === 'move') return;
      let [x, y] = corner(b);
      if (action !== 'lasso') {
        // Drawing includes the last pixel. Magnify its actual outer edge.
        const side = action === 'draw' ? (dy < 0 ? 'n' : 's') + (dx < 0 ? 'w' : 'e') : action;
        const r = draft.row;
        if (side.includes('w')) x = r.x;
        if (side.includes('e')) x = r.x + r.width;
        if (side.includes('n')) y = r.y;
        if (side.includes('s')) y = r.y + r.height;
      }
      board.options.focus = { p, x, y };
    } catch (error) {
      finish(true);
      draft.error = error.message;
    }
  }
  function move(e) {
    if (board.preview) return;
    if (!pointers.has(e.pointerId)) {
      if (!pointers.size && e.pointerType !== 'touch') hover(e);
      return;
    }
    const p = point(e);
    pointers.set(e.pointerId, p);
    update(p);
  }
  function end(e) {
    if (!pointers.has(e.pointerId)) return;
    const cancel = e.type !== 'pointerup';
    if (!cancel && drag) {
      const p = point(e);
      update(p);
      if (drag?.action === 'polygon') {
        const a = corner(local(p)),
          first = draft.state.drawing[0];
        if (draft.state.drawing.length >= 3 && first[0] === a[0] && first[1] === a[1])
          draft.closeShape(false);
        else draft.append(a, false);
      } else if (drag?.action === 'lasso') {
        draft.closeShape(false);
        if (draft.state.drawing.length) {
          const message = draft.error;
          finish(true);
          draft.error = message;
        }
      }
    }
    pointers.delete(e.pointerId);
    finish(cancel);
    busy.value = !!pointers.size;
  }
  function onWheel(e) {
    if (busy.value || board.preview || !e.deltaY) return;
    const delta = e.deltaY * (e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? 240 : 1);
    const by = Math.exp(clamp(-delta * (e.ctrlKey ? 0.009 : 0.003), -0.6, 0.6));
    if (map()) {
      if (!wheel || e.timeStamp - wheel.time > 220 || wheel.latest !== draft.state)
        wheel = { base: draft.row, before: draft.state, factor: 1 };
      wheel.factor *= by;
      const box = frameBox(template, wheel.base, draft.state.ratio, wheel.factor);
      if (box.width !== draft.row.width || box.height !== draft.row.height) {
        draft.shape(box, false);
        if (wheel.before) draft.commit(wheel.before);
        wheel.before = null;
      }
      wheel.latest = draft.state;
      wheel.time = e.timeStamp;
    } else board.zoom(by, point(e));
    clear();
  }
  function nudge(step, side = edge.value) {
    if (!draft.valid || mode.value !== 'rectangle') return;
    draft.shape(resizeBox(template, draft.row, side, step, step));
    board.reveal();
  }
  function keydown(e) {
    if (busy.value || board.preview || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
    const arrows = { ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1] };
    const dir = arrows[e.key],
      brushKey = mode.value === 'blocks' && !pan.value;
    if (brushKey && (dir || e.key === ' ' || e.key === 'Enter')) {
      const { width, height } = brush.size;
      const t = board.transform;
      const p = keyCell ?? cell(local({ x: board.view.width / 2, y: board.view.height / 2 }));
      const stamp = stampAt(template, brush.size, p);
      const [dx, dy] = dir ?? [0, 0];
      keyCell = cell({ x: stamp.x + dx * width, y: stamp.y + dy * height });
      board.options.hover = keyCell;
      const b = onScreen(t, stampAt(template, brush.size, keyCell));
      if (
        b.x < 0 ||
        b.y < 0 ||
        b.x + b.width > board.view.width ||
        b.y + b.height > board.view.height
      ) {
        board.camera = { x: keyCell.x + width / 2, y: keyCell.y + height / 2, k: t.k };
      }
      if (!dir) {
        try {
          draft.paint(
            paintBlocks(template, draft.blocks ?? [], brush.size, keyCell, keyCell, brush.erase),
            true
          );
        } catch (error) {
          draft.error = error.message;
        }
      }
    } else if (dir) {
      const [dx, dy] = dir;
      if (pan.value && !map()) {
        const t = board.transform;
        board.camera = {
          x: (board.view.width / 2 - t.x + dx * 30) / t.k,
          y: (board.view.height / 2 - t.y + dy * 30) / t.k,
          k: t.k,
        };
      } else if (draft.valid && (mode.value === 'rectangle' || map())) {
        if (e.shiftKey && !map()) nudge(dx || dy, dx ? 'e' : 's');
        else {
          draft.shape(moveBox(template, draft.row, dx, dy));
          board.reveal();
        }
      }
    } else if (e.key === ' ') {
      space = true;
      cursor.value = 'grab';
    } else if (['-', '+', '='].includes(e.key)) board.zoom(e.key === '-' ? 1 / 1.4 : 1.4);
    else if (e.key === 'Enter') {
      if (map()) draft.select('rectangle');
      else if (mode.value === 'polygon' && draft.state.drawing.length) draft.closeShape();
      else board.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }
  function release() {
    space = false;
    if (!drag) clear();
  }
  function leave() {
    if (!pointers.size) clear();
  }
  return {
    pan,
    busy,
    cursor,
    edge,
    nudge,
    clear,
    handlers: {
      pointerdown: start,
      pointermove: move,
      pointerup: end,
      pointercancel: end,
      lostpointercapture: end,
      pointerleave: leave,
      wheel: onWheel,
      keydown,
      keyup: (e) => {
        if (e.key === ' ') release();
      },
      blur: release,
    },
  };
}
