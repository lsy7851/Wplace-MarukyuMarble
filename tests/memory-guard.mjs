// SPDX-License-Identifier: MPL-2.0
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

function macMemory() {
  const options = { encoding: 'utf8', timeout: 3000 };
  const pressure = execFileSync('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level'], options);
  const vm = execFileSync('/usr/bin/vm_stat', [], options);
  // Swap space can stay occupied for hours. Only new page-outs to swap
  // above the run's starting counter should stop this browser session.
  return { pressure: Number(pressure), swapouts: Number(/^Swapouts:\s+(\d+)\.?\s*$/m.exec(vm)?.[1]) };
}

export function createMemoryGuard(read = macMemory, sleep = delay, log = console.warn) {
  let initial;
  let stopped;
  let paused = false;

  function check() {
    if (stopped) throw stopped;
    try {
      const { pressure, swapouts } = read();
      if (!Number.isSafeInteger(swapouts) || swapouts < 0) throw new Error('Invalid swap counter');
      initial ??= swapouts;
      if (swapouts > initial) throw new Error('Swap writes detected during browser tests');
      if (swapouts < initial) throw new Error('Swap counter reset during browser tests');
      if (pressure !== 1 && pressure !== 2) {
        throw new Error(`Critical or unknown macOS memory pressure (${pressure})`);
      }
      if (pressure === 2 && !paused) {
        log('Memory pressure warning. Waiting at the next test boundary.');
        paused = true;
      }
      return pressure === 1;
    } catch (error) {
      stopped = error;
      throw error;
    }
  }

  async function ready() {
    // Finish the current cleanup so old canvases can be freed. Keep the
    // blank tab open until two consecutive readings are normal.
    check();
    if (!paused) return;
    let normal = 0;
    while (normal < 2) {
      await sleep(1000);
      normal = check() ? normal + 1 : 0;
    }
    paused = false;
    log('Memory pressure is normal. Resuming browser tests.');
  }

  return { check, ready };
}
