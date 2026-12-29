// SPDX-License-Identifier: MPL-2.0

export const vertexShader = `#version 300 es
uniform mat4 clip;
uniform vec2 tileOffset;
out highp vec2 uv;
void main() {
  const int order[6] = int[6](1, 0, 2, 1, 2, 3);
  int corner = order[gl_VertexID];
  uv = vec2(float(corner & 1), float(corner >> 1));
  gl_Position = clip * vec4(uv + tileOffset, 0., 1.);
}`;

// Reconstruct a virtual 3000² premultiplied texture. Use the same nearest
// magnification and linear minification as the MapLibre canvas source.
export const fragmentShader = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp usampler2D;
uniform sampler2D dots;
uniform sampler2D filterProbe;
uniform sampler2D palette;
uniform bool indexed;
uniform usampler2D flags;
uniform ivec2 origin;
uniform bool diagnostics;
uniform int radius;
uniform int shape;
uniform bool borders;
uniform bool overArt;
uniform vec4 arm;
in vec2 uv;
out vec4 color;

vec4 dotColor(ivec2 cell) {
  vec4 c = texelFetch(dots, cell, 0);
  // Exact R8 lookup. Filtering indices would mix unrelated colors.
  if (indexed) c = texelFetch(palette, ivec2(int(c.r * 255. + .5), 0), 0);
  return vec4(c.rgb * c.a, c.a);
}

bool containsCell(ivec2 p) {
  return all(greaterThanEqual(p, ivec2(0))) && all(lessThan(p, textureSize(dots, 0)));
}

// Bit 3 marks a wrong-color origin. Bit 2 marks an enhanced missing dot.
bool reaches(ivec2 p, uint accept) {
  return containsCell(p) && (texelFetch(flags, p, 0).r & accept) != 0u;
}

// For each candidate column, only two circle points can be on the
// circumference. The other octants use the same integer rounding as the CPU.
bool ringSide(ivec2 cell, ivec2 offset, int i, bool swapped, uint accept) {
  if (swapped) offset = offset.yx;
  int d = 3*i - offset.x;
  if (2*d*d > radius*radius) return false;
  int h = int(floor(sqrt(float(radius*radius - d*d)) + .5));
  for (int signY = -1; signY <= 1; signY += 2) {
    int value = offset.y + h * signY;
    if (abs(value) % 3 != 0) continue;
    ivec2 delta = ivec2(i, value / 3);
    if (reaches(cell + (swapped ? delta.yx : delta), accept)) return true;
  }
  return false;
}

bool hasArm(ivec2 cell, ivec2 offset, uint mask) {
  if (radius == 0) return false;
  bool center = all(equal(offset, ivec2(0)));
  if (center && (mask & 32u) != 0u) return false;
  // Wrong-color arms have always crossed paint. Normal arms do so on request.
  uint accept = (overArt || (mask & 16u) != 0u) ? 12u : 8u;
  if (shape == 1) {
    if (abs(offset.x) != abs(offset.y)) return false;
    int pad = (radius + 1) / 3;
    for (int i = -pad; i <= pad; i++) {
      int d = abs(3*i - offset.x);
      if (d == 0 || d > radius) continue;
      if (offset.x == offset.y && reaches(cell + ivec2(i,i), accept)) return true;
      if (offset.x == -offset.y && reaches(cell + ivec2(i,-i), accept)) return true;
    }
    return false;
  }
  if (shape == 2) {
    if (radius == 1) return !center && (mask & accept) != 0u;
    int pad = (radius + 1) / 3;
    for (int i = -pad; i <= pad; i++) {
      if (ringSide(cell, offset, i, false, accept) || ringSide(cell, offset, i, true, accept)) return true;
    }
    return false;
  }
  if (!center && (mask & accept) != 0u) return true;
  for (int i = 1; 3*i-1 <= radius; i++) {
    if (offset.y == 0) {
      if (3*i-offset.x <= radius && reaches(cell + ivec2(i,0), accept)) return true;
      if (3*i+offset.x <= radius && reaches(cell - ivec2(i,0), accept)) return true;
    }
    if (offset.x == 0) {
      if (3*i-offset.y <= radius && reaches(cell + ivec2(0,i), accept)) return true;
      if (3*i+offset.y <= radius && reaches(cell - ivec2(0,i), accept)) return true;
    }
  }
  return false;
}

vec4 sampleAt(ivec2 coord) {
  ivec2 q = clamp(coord, ivec2(0), ivec2(2999));
  ivec2 cell = q/3 - origin;
  if (!containsCell(cell)) return vec4(0.);
  ivec2 offset = q%3 - 1;
  bool center = all(equal(offset, ivec2(0)));
  vec4 c = center ? dotColor(cell) : vec4(0.);
  if (!diagnostics) return c;
  uint mask = texelFetch(flags, cell, 0).r;
  bool corner = offset.x != 0 && offset.y != 0;
  if ((!corner || shape != 0) && hasArm(cell, offset, mask)) {
    c = vec4(arm.rgb * arm.a, arm.a);
  } else if (corner && borders && (overArt || (mask & 16u) != 0u) && (mask & 12u) != 0u) {
    c = vec4(vec3(0., 100., 255.) / 255. * (200./255.), 200./255.);
  }
  uint error = mask & 3u;
  if (error == 3u) return vec4(0., 77./255., 0., .6) + c * .4;
  if (error == 2u || (error == 1u && center)) return vec4(.8, 0., 0., .8) + c * .2;
  return c;
}

void main() {
  vec2 texel = uv * 3000.;
  // A pitched map can magnify and minify within one triangle. Ask the
  // GPU's texture unit to choose the filter using our virtual texture's
  // gradients. Only linear sampling can mix the two checker colors.
  float probe = texture(filterProbe, uv * 1500.).r;
  if (probe == 0. || probe == 1.) {
    color = sampleAt(ivec2(floor(texel)));
  } else if (!diagnostics) {
    // A bilinear footprint can touch at most one center in the 3x3 grid.
    ivec2 p = ivec2(floor(uv * 1000.)) - origin;
    vec2 w = max(vec2(0.), 1. - abs(fract(uv * 1000.) * 3. - 1.5));
    color = containsCell(p) ? dotColor(p) * w.x * w.y : vec4(0.);
  } else {
    ivec2 lo = ivec2(floor(texel - .5));
    vec2 w = fract(texel - .5);
    color = mix(mix(sampleAt(lo), sampleAt(lo + ivec2(1,0)), w.x),
                mix(sampleAt(lo + ivec2(0,1)), sampleAt(lo + ivec2(1,1)), w.x), w.y);
  }
}`;

// MapLibre snaps resting raster layers to CSS pixels, including odd viewport
// dimensions. Transform tile-local coordinates in float64 before sending the
// matrix to WebGL. Adding the world origin in float32 shifts dots at high zoom.
export function rasterOrigin(map) {
  const { lng, lat } = map.getCenter();
  const center = (lng + 180) / 360;
  if (map.isMoving()) return { center, dx: 0, dy: 0 };
  const world = 512 * 2 ** map.getZoom();
  const y = 0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI);
  const angle = (map.getBearing() * Math.PI) / 180;
  const { clientWidth, clientHeight } = map.getCanvas();
  const xHalf = (clientWidth % 2) / 2;
  const yHalf = (clientHeight % 2) / 2;
  function snap(position, a, b) {
    const offset = position - Math.round(position) + a * Math.cos(angle) - b * Math.sin(angle);
    return (offset > 0.5 ? offset - 1 : offset) / world;
  }
  return { center, dx: snap(center * world, xHalf, yHalf), dy: snap(y * world, yHalf, xHalf) };
}

// CanvasSource chooses the enclosing Mercator tile from the projected
// corner span. Round-trip longitude/latitude can put that span just above
// 1/2048, selecting the parent. Use the same local origin so rounding in
// the vertex shader agrees even when the camera is tilted.
export function tileOffset({ x, y, nw, se }) {
  const u = (lng) => (lng + 180) / 360;
  const v = (lat) =>
    (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360;
  const span = Math.max(u(se.lng) - u(nw.lng), v(se.lat) - v(nw.lat));
  return span > 1 / 2048 ? [x & 1, y & 1] : [0, 0];
}

export function tileMatrix(matrix, { x, y }, { center, dx, dy }, offset = [0, 0]) {
  const scale = 1 / 2048;
  const wx = (x - offset[0]) * scale + Math.round(center - (x + 0.5) * scale) + dx;
  const wy = (y - offset[1]) * scale + dy;
  const clip = new Float32Array(matrix);
  for (let j = 0; j < 4; j++) {
    clip[12 + j] = matrix[12 + j] + matrix[j] * wx + matrix[4 + j] * wy;
    clip[j] = matrix[j] * scale;
    clip[4 + j] = matrix[4 + j] * scale;
  }
  return clip;
}
