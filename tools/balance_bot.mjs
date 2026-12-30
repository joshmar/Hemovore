// Usage: node tools/balance_bot.mjs web/virus.wasm
//   STRAIN=0..7 picks the strain, TIER its tier (default: same), GOD=1 starts with every mutation at its cap
//   (the strain's ceiling), START the map level to start at, SEEDS/MAXS bound the runs, FLEE=6000 plays carelessly.
// Balance bot: reads Blood's draw list, flees immune cells, seeks food, uses abilities.
import { readFileSync } from 'node:fs';
const { instance } = await WebAssembly.instantiate(readFileSync(process.argv[2]), {});
const e = instance.exports; e.__wasm_call_ctors?.();
const CAP = 8 * 8192, dp = e.blood_alloc(CAP * 4, 16) >>> 0, hp = e.blood_alloc(101 * 4, 16) >>> 0;
const prefs = [9, 10, 2, 7, 0, 3, 1, 4, 8, 6, 11, 12, 5, 13];
const results = [];
for (let seed = 1; seed <= (+process.env.SEEDS || 8); seed++) {
  const h = e.game_new(seed * 7919, 1280, 720, +process.env.STRAIN || 0, +(process.env.TIER ?? process.env.STRAIN) || 0, +process.env.START || 1);
  if (process.env.GOD) e.game_max_out(h);
  let st = 0, f = 0, lvTimes = [];
  const lvAt = (t) => 1 + lvTimes.filter((x) => x <= t).length;
  let maxedAt = 0, lastMap = 0; const mapAt = [];
  for (; f < 60 * (+process.env.MAXS || 1200); f++) {
    const n = e.game_draw(h, dp, CAP); const d = new Float32Array(e.memory.buffer, dp, n);
    let px = 0, py = 0;
    for (let i = 0; i < n; i += 8) if (d[i] === 1) { px = d[i + 1]; py = d[i + 2]; }
    let fx = 0, fy = 0, near = 1e9;
    for (let i = 0; i < n; i += 8) {
      const k = d[i], dx = d[i + 1] - px, dy = d[i + 2] - py, dist = Math.hypot(dx, dy) + 1;
      if (k === 3 || k === 9) { const w = (k === 9 ? 3 : 1) * (+process.env.FLEE || 4e4) / (dist * dist); fx -= dx / dist * w; fy -= dy / dist * w; near = Math.min(near, dist - d[i + 3]); }
      if ((k === 2 || k === 10) && dist < 500) { const w = 30 / dist; fx += dx / dist * w; fy += dy / dist * w; }
    }
    // On boss levels, close in on the biggest immune cell and circle it at range so it dies.
    let bx = 0, by = 0, br = 0;
    for (let i = 0; i < n; i += 8) if (d[i] === 3 && d[i + 3] >= 50 && d[i + 3] > br) { br = d[i + 3]; bx = d[i + 1] - px; by = d[i + 2] - py; }
    if (br) { const bd = Math.hypot(bx, by) + 1, pull = bd > 320 ? 2 : bd < 220 ? -2 : 0; fx += bx / bd * pull - by / bd * 1.2; fy += by / bd * pull + bx / bd * 1.2; }
    const btn = (near < 90 ? 1 : 0) | (near < 50 ? 2 : 0) | (near < 250 ? 4 : 0);
    st = e.game_step(h, 1 / 60, fx, fy, px + 100, py, f % 2 ? btn : 0);
    if (st === 1) {
      const hn = e.game_hud(h, hp, 101); const hd = new Float32Array(e.memory.buffer, hp, hn);
      lvTimes.push(Math.round(hd[6]));
      if (!maxedAt && hd[15] === 13 && hd[16] === 13 && hd[17] === 13) maxedAt = Math.round(hd[6]);
      const ch = [hd[15], hd[16], hd[17]]; let best = 0;
      const score = (i) => hd[42 + i] * 5 - prefs.indexOf(ch[i]);
      for (let i = 0; i < 3; i++) if (score(i) > score(best)) best = i;
      e.game_choose(h, best);
    }
    if ((f & 63) === 0) { const hm = new Float32Array(e.memory.buffer, hp, e.game_hud(h, hp, 101)); if (hm[20] > lastMap) { lastMap = hm[20]; if ([5, 10, 15, 20, 25, 30, 40, 50].includes(lastMap)) mapAt.push(`m${lastMap}@${Math.round(hm[6])}`); } }
    if (st === 2) break;
  }
  const hd = new Float32Array(e.memory.buffer, hp, e.game_hud(h, hp, 101));
  results.push(`seed ${seed}: ${hd[6].toFixed(0)}s map ${hd[20]} lvl ${hd[5]} plasma ${Math.round(hd[74])} | lvl@2m ${lvAt(120)} @4m ${lvAt(240)} @10m ${lvAt(600)} maxed ${maxedAt ? maxedAt + 's' : 'no'} | ${mapAt.join(' ')}`);
  e.game_free(h);
}
console.log(results.join('\n'));
