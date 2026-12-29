// SPDX-License-Identifier: MPL-2.0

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

export function createCrosshairLayer(map) {
  let program, vao, buffer, clip, arm, color;
  let entries = [],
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
      if (program) {
        gl.deleteBuffer(buffer);
        gl.deleteVertexArray(vao);
        gl.deleteProgram(program);
      }
      reset();
    },
    render(gl, options) {
      const matrix = options?.defaultProjectionData?.mainMatrix;
      if (!matrix || !gl.createVertexArray || gl.isContextLost() || !entries.length) return;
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
    color = rgba;
    if (next !== entries) {
      changed = true;
      entries = next;
    }
    if (!entries.length) {
      if (owned()) map.removeLayer(ID);
    } else if (!map.getLayer(ID)) {
      map.addLayer(layer, before);
    } else if (changed) map.triggerRepaint();
  }
  return { update, reset, clear: () => update([]) };
}
