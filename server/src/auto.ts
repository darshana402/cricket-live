import { broadcast } from './live.js';

export const AUTO_MS = () => Number(process.env.AUTO_MS) || 3000;
const LEAVE_MS = () => Number(process.env.AUTO_LEAVE_MS) || 10_000; // time to refresh or reconnect

type Run = { timer?: NodeJS.Timeout; byFans: boolean };

// Calls `step` again and again for each running match. The next ball is only timed after
// the last one is saved, so a slow database can never make two run at once.
export function autoPlay(step: (matchId: number) => Promise<boolean>, delay: (matchId: number) => number = AUTO_MS) {
  const running = new Map<number, Run>();
  const paused = new Set<number>(); // an admin pressed Stop, so fans do not restart it
  const leaving = new Map<number, NodeJS.Timeout>();
  const fans = new Map<number, number>();
  const wanted = new Set<number>(); // an admin's auto play that reached the end of a match

  function stop(id: number) {
    const run = running.get(id);
    if (!run) return;
    clearTimeout(run.timer);
    running.delete(id);
    broadcast(id, { type: 'auto', on: false });
  }

  function start(id: number, byFans = false) {
    const current = running.get(id);
    if (current) {
      if (!byFans) current.byFans = false; // an admin's Start keeps going without fans
      return; // starting twice must not double the speed
    }
    const run: Run = { byFans };
    running.set(id, run);
    broadcast(id, { type: 'auto', on: true });
    const next = async () => {
      const more = await step(id).catch((error) => {
        console.error(error);
        return false;
      });
      if (running.get(id) !== run) return; // stopped while this ball was being saved
      if (more) run.timer = setTimeout(next, delay(id));
      else {
        if (!run.byFans) wanted.add(id);
        stop(id);
      }
    };
    run.timer = setTimeout(next, delay(id));
  }

  // The match plays while at least one fan is watching it.
  function watching(id: number, count: number) {
    fans.set(id, count);
    clearTimeout(leaving.get(id));
    leaving.delete(id);
    if (count > 0) {
      if (!paused.has(id)) start(id, true);
    } else if (running.get(id)?.byFans) {
      leaving.set(id, setTimeout(() => stop(id), LEAVE_MS()));
    }
  }

  // Called when a new game begins.
  function resume(id: number) {
    if (paused.has(id)) return;
    if (wanted.delete(id)) start(id);
    else if (fans.get(id)) start(id, true);
  }

  return {
    watching,
    resume,
    isOn: (id: number) => running.has(id),
    adminStart: (id: number) => {
      paused.delete(id);
      start(id);
    },
    adminStop: (id: number) => {
      paused.add(id);
      wanted.delete(id);
      stop(id);
    },
    stopAll: () => {
      leaving.forEach(clearTimeout);
      [...running.keys()].forEach(stop);
    },
  };
}
