import { OASIS } from './world/landscape';

type Spot = { x: number; z: number };
type Host = { notify: (text: string, seconds?: number) => void; stats: { stamina: number }; inventory: { provisions: number } };
const KEY = 'dust-horse-bond';

/** Horse bonding (ride or brush to level up) and oasis fishing. */
export function createFrontierSkills({ notify, stats, inventory }: Host) {
  let bond = 0, brushWait = 0, tipped = false;
  let cast: { wait: number; window: number; x: number; z: number } | undefined;
  try { bond = Number(localStorage.getItem(KEY)) || 0; } catch { /* storage is optional */ }
  const level = (): number => Math.min(4, 1 + Math.floor(bond / 150));
  const gain = (points: number): void => {
    const before = level();
    bond = Math.min(450, bond + points);
    try { localStorage.setItem(KEY, String(Math.round(bond))); } catch { /* storage is optional */ }
    if (level() > before) notify(`Horse bond level ${level()}: your mare tires you less.`, 3);
  };
  let unsaved = 0;
  return {
    press(key: string, player: Spot, horse: Spot, mounted: boolean): void {
      if (mounted) return;
      if (key === 'g') {
        if (Math.hypot(player.x - horse.x, player.z - horse.z) > 3.5) notify('Get closer to your mare to brush her.', 1.6);
        else if (brushWait > 0) notify('She is content for now.', 1.6);
        else { brushWait = 60; notify(`You brush your mare. Bond level ${level()}.`, 2); gain(40); }
      } else if (key === 'f') {
        if (cast) {
          if (cast.window > 0) { inventory.provisions += 1; notify('Caught an oasis fish. +1 provisions.', 2.5); }
          else notify('Pulled too early. The line comes up empty.', 2);
          cast = undefined;
        } else if (Math.hypot((player.x - OASIS.x) / 13, (player.z - OASIS.z - 4) / 10) > 1.8) {
          notify('Stand beside the oasis pond to fish.', 2);
        } else {
          cast = { wait: 3 + Math.random() * 5, window: 0, x: player.x, z: player.z };
          notify('You cast your line. Wait for a bite…', 2.5);
        }
      }
    },
    tick(delta: number, player: Spot, mounted: boolean, moving: boolean): void {
      brushWait = Math.max(0, brushWait - delta);
      if (mounted) {
        if (!tipped && delta > 0) { tipped = true; notify('Ride or press G beside your mare to bond. Press F at the oasis pond to fish.', 4); }
        stats.stamina = Math.min(100, stats.stamina + (level() - 1) * 0.9 * delta);
        if (moving) { unsaved += delta; if (unsaved >= 5) { gain(unsaved); unsaved = 0; } }
      }
      if (!cast) return;
      if (mounted || Math.hypot(player.x - cast.x, player.z - cast.z) > 1.5) { cast = undefined; notify('You reel in your line.', 1.5); return; }
      if (cast.wait > 0) {
        cast.wait -= delta;
        if (cast.wait <= 0) { cast.window = 1.8; notify('A bite! Press F now!', 1.8); }
      } else if ((cast.window -= delta) <= 0) { cast = undefined; notify('The fish got away.', 2); }
    },
  };
}
