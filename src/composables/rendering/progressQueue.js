// SPDX-License-Identifier: MPL-2.0

const IDLE_MS = 10_000;

// Coalesce by coordinate, including refreshes that arrive during a decode.
// Each runner handles at most one job. Prefer the owner of a warm sample.
export function createProgressQueue(createRunner, observe) {
  const primary = { runner: createRunner() };
  const waiting = new Set();
  const owners = new Map();
  let secondary, wake, expiry;
  let visible = new Map();

  function distribute() {
    const first = [],
      second = [];
    for (const [name, tile] of visible) {
      if (secondary && owners.get(name) === secondary) second.push(tile);
      else first.push(tile);
    }
    primary.runner.setViewport(first, second);
    secondary?.runner.setViewport(second, first);
  }

  function setViewport(tiles) {
    visible = new Map(tiles.map((tile) => [tile.name, tile]));
    for (const name of owners.keys()) if (!visible.has(name)) owners.delete(name);
    distribute();
  }

  function stopHelper() {
    clearTimeout(expiry);
    if (!secondary) return;
    secondary.runner.stop();
    for (const [name, owner] of owners) if (owner === secondary) owners.set(name, primary);
    secondary = undefined;
    distribute();
  }

  async function retire() {
    const helper = secondary;
    helper.retiring = true;
    const entries = await helper.runner.takeSamples();
    if (helper !== secondary) return; // Paused or replaced the library.
    // A pan, discard or cache toggle may have removed tiles in flight.
    if (entries) {
      for (const [key, entry] of entries) {
        if (owners.get(entry.tile) !== helper) entries.delete(key);
      }
    }
    stopHelper();
    primary.runner.adoptSamples(entries);
    pump();
  }

  async function run(slot, name) {
    if (slot === secondary) clearTimeout(expiry);
    waiting.delete(name);
    const job = { name };
    slot.job = job;
    const current = () => slot.job === job;
    try {
      if (visible.has(name)) {
        const owner = owners.get(name);
        owners.set(name, slot);
        if ((owner ?? primary) !== slot) {
          // A new helper may immediately need a tile returned by the old
          // one. Request it before the viewport evicts the old sample.
          const transfer = owner?.runner.takeSamples(name);
          distribute();
          if (transfer) {
            const entries = await transfer;
            if (!current()) return;
            if (owners.get(name) === slot) slot.runner.adoptSamples(entries);
          }
        }
      }
      await observe(name, slot.runner, current);
    } catch {
      // A failed board or a missing template must not stall the queue.
    } finally {
      // pause() can already have cancelled this job and started another.
      if (current()) {
        slot.job = undefined;
        if (slot === secondary) expiry = setTimeout(retire, IDLE_MS);
        pump();
      }
    }
  }

  function pump() {
    // Only coordinates returning from the helper need to wait for the
    // handoff. The primary can still work on its own tiles.
    const ready = [...waiting].filter(
      (name) =>
        name !== primary.job?.name &&
        name !== secondary?.job?.name &&
        !(secondary?.retiring && owners.get(name) === secondary)
    );
    while (ready.length) {
      const idle = [primary, secondary].filter((slot) => slot && !slot.job && !slot.retiring);
      if (!idle.length) {
        if (secondary || primary.runner.unavailable) break;
        secondary = { runner: createRunner() };
        idle.push(secondary);
      }
      let index = ready.findIndex((name) => idle.includes(owners.get(name)));
      if (index < 0) index = ready.findIndex((name) => !owners.has(name));
      if (index < 0) index = 0;
      const [name] = ready.splice(index, 1);
      const owner = owners.get(name);
      void run(idle.includes(owner) ? owner : idle[0], name);
    }
  }

  function add(name) {
    waiting.add(name);
    if (wake !== undefined) return;
    wake = setTimeout(() => {
      wake = undefined;
      pump();
    }, 0);
  }

  function pause() {
    clearTimeout(wake);
    wake = undefined;
    waiting.clear();
    owners.clear();
    primary.job = undefined;
    primary.runner.stop();
    if (secondary) secondary.job = undefined;
    stopHelper();
  }

  function discard(name) {
    waiting.delete(name);
    owners.delete(name);
    if (visible.delete(name)) distribute();
  }

  return { add, discard, pause, setViewport };
}
