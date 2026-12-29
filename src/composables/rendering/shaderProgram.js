// SPDX-License-Identifier: MPL-2.0

import {
  vertexShader,
  fragmentShader,
  rasterOrigin,
  tileMatrix,
  tileOffset,
} from '@/composables/rendering/templateShader.js';

export function linkProgram(gl, vertex, fragment) {
  const program = gl.createProgram();
  try {
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type);
      try {
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          throw new Error(gl.getShaderInfoLog(shader));
        }
        gl.attachShader(program, shader);
      } finally {
        gl.deleteShader(shader);
      }
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program));
    }
    return program;
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  }
}

// Keep a compact CPU copy so style changes and context restoration can
// re-upload without fetching a board or decoding the template again.
export function applyMask(entry, patches) {
  for (const { x, y, image } of patches) {
    const { width, height, data } = image;
    if (!x && !y && width === entry.art.width && height === entry.art.height) {
      entry.mask = data;
      entry.dirty = [];
    } else {
      if (!entry.mask) throw new Error('Missing shader mask base');
      for (let j = 0; j < height; j++) {
        entry.mask.set(data.subarray(j * width, (j + 1) * width), (y + j) * entry.art.width + x);
      }
    }
    entry.dirty.push({ x, y, width, height, data });
  }
}

export function createProgram(gl) {
  const program = linkProgram(gl, vertexShader, fragmentShader);
  const uniforms = {};
  for (const name of [
    'clip',
    'tileOffset',
    'dots',
    'filterProbe',
    'palette',
    'indexed',
    'flags',
    'origin',
    'diagnostics',
    'arm',
    'borders',
    'overArt',
    'radius',
    'shape',
  ]) {
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  const tiles = new Map();
  let blank, filterProbe;

  function upload(width, height, data, format = gl.RGBA, internal = gl.RGBA8) {
    const texture = gl.createTexture();
    if (!texture) throw new Error('Could not allocate template texture');
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, gl.UNSIGNED_BYTE, data);
    return texture;
  }

  function drawTile(entry) {
    const { art, tile, mask } = entry;
    const { width, height } = art;
    const textures = tiles.get(entry) ?? {};
    tiles.set(entry, textures);
    gl.activeTexture(gl.TEXTURE0);
    if (!textures.dots) {
      textures.dots = art.indices
        ? upload(width, height, art.indices, gl.RED, gl.R8)
        : upload(width, height, new Uint8Array(art.data.buffer));
    } else gl.bindTexture(gl.TEXTURE_2D, textures.dots);
    gl.activeTexture(gl.TEXTURE2);
    gl.uniform1i(uniforms.indexed, !!art.indices);
    if (art.indices && !textures.palette) {
      textures.palette = upload(art.data.byteLength / 4, 1, new Uint8Array(art.data.buffer));
    } else gl.bindTexture(gl.TEXTURE_2D, textures.palette ?? textures.dots);
    const pos = tile.chunks.length === 1 ? tile.chunks[0].coords : null;
    gl.uniform2i(uniforms.origin, pos?.pixelX ?? 0, pos?.pixelY ?? 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.uniform1i(uniforms.diagnostics, !!mask);
    if (mask) {
      if (!textures.flags) {
        textures.flags = upload(width, height, mask, gl.RED_INTEGER, gl.R8UI);
      } else {
        gl.bindTexture(gl.TEXTURE_2D, textures.flags);
        for (const p of entry.dirty) {
          gl.texSubImage2D(
            gl.TEXTURE_2D,
            0,
            p.x,
            p.y,
            p.width,
            p.height,
            gl.RED_INTEGER,
            gl.UNSIGNED_BYTE,
            p.data
          );
        }
      }
      entry.dirty.length = 0;
      const {
        crosshairColor,
        crosshairBorder,
        crosshairOverArt,
        crosshairEnhancedSize,
        crosshairRadius,
        crosshairShape,
        enhanceWrongColors,
      } = tile.effects;
      const arms = enhanceWrongColors || tile.chunks[0].enhancedColors.length;
      const [r, g, b] = crosshairColor.rgb;
      gl.uniform4f(uniforms.arm, r / 255, g / 255, b / 255, crosshairColor.alpha / 255);
      gl.uniform1i(uniforms.borders, crosshairBorder);
      gl.uniform1i(uniforms.overArt, !!crosshairOverArt);
      gl.uniform1i(
        uniforms.shape,
        crosshairShape === 'diagonal' ? 1 : crosshairShape === 'circle' ? 2 : 0
      );
      gl.uniform1i(uniforms.radius, arms ? (crosshairEnhancedSize ? crosshairRadius : 1) : 0);
    } else {
      // Both sampler types need complete textures even on the plain path.
      blank ??= upload(1, 1, new Uint8Array(1), gl.RED_INTEGER, gl.R8UI);
      gl.bindTexture(gl.TEXTURE_2D, blank);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function draw(map, matrix, entries) {
    const origin = rasterOrigin(map);
    gl.useProgram(program);
    gl.uniform1i(uniforms.dots, 0);
    gl.uniform1i(uniforms.flags, 1);
    gl.uniform1i(uniforms.filterProbe, 3);
    gl.uniform1i(uniforms.palette, 2);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    try {
      gl.activeTexture(gl.TEXTURE3);
      if (!filterProbe) {
        filterProbe = upload(2, 2, Uint8Array.of(0, 255, 255, 0), gl.RED, gl.R8);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      } else gl.bindTexture(gl.TEXTURE_2D, filterProbe);
      for (const entry of entries) {
        if (!entry.art) continue;
        entry.offset ??= tileOffset(entry.tile);
        gl.uniform2f(uniforms.tileOffset, ...entry.offset);
        gl.uniformMatrix4fv(
          uniforms.clip,
          false,
          tileMatrix(matrix, entry.tile, origin, entry.offset)
        );
        drawTile(entry);
      }
    } finally {
      // MapLibre resets its tracked state around a custom layer. Leave
      // untracked texture bindings and byte alignment at the defaults.
      for (const unit of [gl.TEXTURE3, gl.TEXTURE2, gl.TEXTURE1, gl.TEXTURE0]) {
        gl.activeTexture(unit);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    }
  }

  function release(entry) {
    const textures = tiles.get(entry);
    if (!textures) return;
    for (const tex of Object.values(textures)) gl.deleteTexture(tex);
    tiles.delete(entry);
  }

  function dispose() {
    for (const entry of tiles.keys()) release(entry);
    if (blank) gl.deleteTexture(blank);
    if (filterProbe) gl.deleteTexture(filterProbe);
    gl.deleteProgram(program);
  }

  return { draw, release, dispose };
}
