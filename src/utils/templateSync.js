// SPDX-License-Identifier: MPL-2.0

// Each library has its own baseline on this device. Do not use the wall
// clock to resolve conflicts: two offline edits must both survive.
export function mergeTemplates(local, shared, baseline = [], restoreDeletes = false) {
  const here = new Map(local.map((row) => [row.localId, row]));
  const there = new Map(shared.map((row) => [row.syncId, row]));
  const output = [];
  const changes = [];
  const remove = [];
  const add = [];
  const send = (row, syncId, action = 'send') => {
    output.push({ ...row, syncId: syncId ?? crypto.randomUUID() });
    changes.push({ action, name: row.record.name });
  };
  const receive = (row, replaced) => {
    if (replaced) remove.push(replaced.localId);
    add.push({ row, sortID: replaced?.sortID });
    output.push({ ...row, localId: row.entry.template.id });
    changes.push({ action: replaced ? 'updateHere' : 'receive', name: row.record.name });
  };
  const match = (a, b) => output.push({ ...a, syncId: b.syncId });

  for (const { localId, syncId, hash } of baseline) {
    const a = here.get(localId);
    const b = there.get(syncId);
    here.delete(localId);
    there.delete(syncId);
    if (!a && !b) continue;
    if (!a) {
      if (restoreDeletes || b.hash !== hash) receive(b);
      else changes.push({ action: 'deleteShared', name: b.record.name });
    } else if (!b) {
      if (restoreDeletes || a.hash !== hash) send(a, syncId);
      else {
        remove.push(a.localId);
        changes.push({ action: 'deleteHere', name: a.record.name });
      }
    } else if (a.hash === b.hash) match(a, b);
    else if (a.hash === hash) receive(b, a);
    else if (b.hash === hash) send(a, syncId, 'updateShared');
    else {
      // Preserve the shared identity for other devices. The local copy
      // becomes a separate template, even if only the filters diverged.
      send(a, undefined, 'conflict');
      receive(b);
    }
  }

  // First connection, including a device which already imported a backup.
  // Pair identical items one-to-one so intentional duplicates stay intact.
  const available = new Map();
  for (const b of there.values()) {
    if (!available.has(b.hash)) available.set(b.hash, []);
    available.get(b.hash).push(b);
  }
  for (const a of here.values()) {
    const b = available.get(a.hash)?.pop();
    if (b) {
      match(a, b);
      there.delete(b.syncId);
    } else send(a);
  }
  for (const b of there.values()) receive(b);
  return {
    output,
    changes,
    add,
    remove,
    publish: changes.some(({ action }) =>
      ['send', 'updateShared', 'conflict', 'deleteShared'].includes(action)
    ),
  };
}

export async function fingerprint(text) {
  const source = typeof text === 'string' ? new TextEncoder().encode(text) : text;
  const bytes = await crypto.subtle.digest('SHA-256', source);
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('');
}

// Generated previews, local ids, ordering and timestamps may legitimately
// differ across devices. Include the image bytes and all editable fields.
export function templateFingerprint(record) {
  const area = record.workArea;
  return fingerprint(
    JSON.stringify([
      record.name,
      record.coords,
      record.enabled,
      [...record.disabledColors].sort(),
      [...record.enhancedColors].sort(),
      area && [
        area.x,
        area.y,
        area.width,
        area.height,
        area.enabled,
        ...(area.regions ? [area.regions] : []),
      ],
      ...(record.options ? [record.options] : []),
      Object.keys(record.tiles)
        .sort()
        .map((key) => [key, record.tiles[key]]),
    ])
  );
}
