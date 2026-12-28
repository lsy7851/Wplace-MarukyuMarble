// SPDX-License-Identifier: MPL-2.0

const IDLE_MS = 2500;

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

  function retire() {
    clearTimeout(expiry);
    if (!secondary) return;
    secondary.runner.stop();
    for (const [name, owner] of owners) if (owner === secondary) owners.delete(name);
    secondary = undefined;
    distribute();
  }

  async function run(slot, name) {
    if (slot === secondary) clearTimeout(expiry);
    waiting.delete(name);
    const job = { name };
    slot.job = job;
    if (visible.has(name)) {
      const old = owners.get(name) ?? primary;
      owners.set(name, slot);
      if (old !== slot) distribute();
    }

    const current = () => slot.job === job;
    try {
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
    const ready = [...waiting].filter(
      (name) => name !== primary.job?.name && name !== secondary?.job?.name
    );
    while (ready.length) {
      const idle = [primary, secondary].filter((slot) => slot && !slot.job);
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
    retire();
  }

  function discard(name) {
    waiting.delete(name);
    owners.delete(name);
    if (visible.delete(name)) distribute();
  }

  return { add, discard, pause, setViewport };
}
