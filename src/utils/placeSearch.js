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

import { isValidLatLng } from '@/utils/coordinates.js';

// The public Photon endpoint is for occasional use. Larger deployments should host their own.
export const endpoint = import.meta.env.WXT_PHOTON_ENDPOINT || 'https://photon.komoot.io/api/';
const limit = 5;

function place(feature) {
  if (feature?.geometry?.type !== 'Point' || !Array.isArray(feature.geometry.coordinates)) return;
  const [lon, lat] = feature.geometry.coordinates;
  if (!isValidLatLng(lat, lon)) return;
  const p = feature.properties;
  if (!p) return;
  const street = [p.street, p.housenumber].filter(Boolean).join(' ');
  const names = [p.name, street, p.district, p.city, p.county, p.state, p.postcode, p.country];
  const parts = [...new Set(names.filter((part) => typeof part === 'string' && part.trim()))];
  if (!parts.length) return;
  return {
    lat,
    lon,
    primaryName: parts[0],
    secondaryInfo: parts.slice(1, 3).join(', '),
    fullAddress: parts.slice(3).join(', '),
  };
}

export async function searchPlaces(text, signal) {
  const url = new URL(endpoint);
  url.searchParams.set('q', text);
  url.searchParams.set('limit', limit);
  const response = await fetch(url.href, {
    signal,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw new Error('Place search failed');
  const data = await response.json();
  if (!Array.isArray(data?.features)) throw new Error('Unexpected place data');
  return data.features.map(place).filter(Boolean).slice(0, limit);
}
