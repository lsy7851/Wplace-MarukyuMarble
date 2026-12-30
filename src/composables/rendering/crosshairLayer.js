// SPDX-License-Identifier: MPL-2.0

import { createCrosshairRaster } from '@/composables/rendering/crosshairRaster.js';
import { addOverlayLayer } from '@/composables/rendering/overlayOrder.js';
import { linkProgram } from '@/composables/rendering/shaderProgram.js';
import { rasterOrigin, tileMatrix } from '@/composables/rendering/templateShader.js';

// One sparse layer for all continuations, including those from composited
// boards. Each visible span costs four uint16s, never a new 3000² surface.
const ID = 'mm-template-crosshairs';
const vertex = `#version 300 es
uniform mat4 clip;
layout(location = 0) in vec4 rect;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec2 p = (rect.xy + rect.zw * corner) / 3000.;
  gl_Position = clip * vec4(p, 0., 1.);
}`;
const fragment = `#version 300 es
precision highp float;
uniform vec4 arm;
out vec4 color;
void main() { color = vec4(arm.rgb * arm.a, arm.a); }`;

function createSparseLayer(map, fallback) {
  let program, vao, buffer, clip, arm, color;
  let entries = [],
    attached = false,
    changed = true;
  function reset() {
    program = vao = buffer = undefined;
    changed = true;
  }
  const layer = {
    id: ID,
    type: 'custom',
    renderingMode: '2d',
    onRemove(_map, gl) {
      attached = false;
      if (program && gl) {
        gl.deleteBuffer(buffer);
        gl.deleteVertexArray(vao);
        gl.deleteProgram(program);
      }
      reset();
    },
    render(gl, options) {
      const matrix = options?.defaultProjectionData?.mainMatrix;
      if (gl.isContextLost() || !entries.length) return;
      // MapLibre cannot safely replace layers during the render callback.
      if (!matrix || !gl.createVertexArray) return queueMicrotask(fallback);
      const oldVAO = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
      const oldBuffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
      try {
        if (!program) {
          program = linkProgram(gl, vertex, fragment);
          vao = gl.createVertexArray();
          buffer = gl.createBuffer();
          clip = gl.getUniformLocation(program, 'clip');
          arm = gl.getUniformLocation(program, 'arm');
          gl.bindVertexArray(vao);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribDivisor(0, 1);
        }
        gl.useProgram(program);
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        if (changed) {
          const size = entries.reduce((n, entry) => n + entry.runs.byteLength, 0);
          gl.bufferData(gl.ARRAY_BUFFER, size, gl.DYNAMIC_DRAW);
          let offset = 0;
          for (const entry of entries) {
            gl.bufferSubData(gl.ARRAY_BUFFER, offset, entry.runs);
            offset += entry.runs.byteLength;
          }
          changed = false;
        }
        const [r, g, b] = color.rgb;
        gl.uniform4f(arm, r / 255, g / 255, b / 255, color.alpha / 255);
        const origin = rasterOrigin(map);
        let offset = 0;
        for (const entry of entries) {
          gl.vertexAttribPointer(0, 4, gl.UNSIGNED_SHORT, false, 0, offset);
          gl.uniformMatrix4fv(clip, false, tileMatrix(matrix, entry, origin));
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, entry.runs.length / 4);
          offset += entry.runs.byteLength;
        }
      } catch {
        queueMicrotask(fallback);
      } finally {
        gl.bindVertexArray(oldVAO);
        gl.bindBuffer(gl.ARRAY_BUFFER, oldBuffer);
      }
    },
  };

  function owned() {
    const installed = map.getLayer(ID);
    return installed === layer || installed?.implementation === layer;
  }

  function update(next, rgba, before) {
    const recolor = color !== rgba;
    color = rgba;
    if (next !== entries) {
      changed = true;
      entries = next;
    }
    if (!entries.length) {
      // On map removal the style is gone before the remove event is sent.
      if (attached && map.getStyle() && owned()) map.removeLayer(ID);
      attached = false;
      return;
    }
    if (!map.getLayer(ID)) addOverlayLayer(map, layer, before);
    if (!owned()) throw new Error('Map rejected the crosshair layer');
    attached = true;
    if (changed || recolor) map.triggerRepaint();
  }
  return { update, reset, clear: () => update([]) };
}

export function createCrosshairLayer(map) {
  const sparse =
    map.triggerRepaint && map.getCanvas && map.getCenter ? createSparseLayer(map, fallback) : null;
  let active = sparse ?? createCrosshairRaster(map);
  let current;

  function fallback() {
    if (!sparse || active !== sparse || !current) return;
    sparse.clear();
    active = createCrosshairRaster(map);
    update(...current);
  }

  function clear() {
    current = undefined;
    active?.clear();
  }

  function update(...args) {
    current = args;
    try {
      active?.update(...args);
    } catch {
      if (active === sparse) return fallback();
      // An unsupported overlay must not interrupt drawing the underlying map.
      clear();
      active = null;
    }
  }
  return { update, reset: () => active?.reset(), clear };
}
