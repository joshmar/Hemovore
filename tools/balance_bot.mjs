// Usage: node tools/balance_bot.mjs web/virus.wasm   (FLEE=6000 for a careless player)
// Balance bot: reads Blood's draw list, flees immune cells, seeks food, uses abilities.
import { readFileSync } from 'node:fs';
const { instance } = await WebAssembly.instantiate(readFileSync(process.argv[2]), {});
const e = instance.exports; e.__wasm_call_ctors?.();
const CAP = 8 * 8192, dp = e.blood_alloc(CAP * 4, 16) >>> 0, hp = e.blood_alloc(40 * 4, 16) >>> 0;
const prefs = [9, 10, 2, 7, 0, 3, 1, 4, 8, 6, 11, 12, 5];
const results = [];
for (let seed = 1; seed <= 8; seed++) {
  const h = e.game_new(seed * 7919, 1280, 720);
  let st = 0, f = 0, lvTimes = [];
  for (; f < 60 * 900; f++) {
    const n = e.game_draw(h, dp, CAP); const d = new Float32Array(e.memory.buffer, dp, n);
    let px = 0, py = 0;
    for (let i = 0; i < n; i += 8) if (d[i] === 1) { px = d[i + 1]; py = d[i + 2]; }
    let fx = 0, fy = 0, near = 1e9;
    for (let i = 0; i < n; i += 8) {
      const k = d[i], dx = d[i + 1] - px, dy = d[i + 2] - py, dist = Math.hypot(dx, dy) + 1;
      if (k === 3 || k === 9) { const w = (k === 9 ? 3 : 1) * (+process.env.FLEE || 4e4) / (dist * dist); fx -= dx / dist * w; fy -= dy / dist * w; near = Math.min(near, dist - d[i + 3]); }
      if ((k === 2 || k === 10) && dist < 500) { const w = 30 / dist; fx += dx / dist * w; fy += dy / dist * w; }
    }
    const btn = (near < 90 ? 1 : 0) | (near < 50 ? 2 : 0) | (near < 250 ? 4 : 0);
    st = e.game_step(h, 1 / 60, fx, fy, px + 100, py, f % 2 ? btn : 0);
    if (st === 1) {
      const hn = e.game_hud(h, hp, 40); const hd = new Float32Array(e.memory.buffer, hp, hn);
      lvTimes.push(Math.round(hd[6]));
      const ch = [hd[15], hd[16], hd[17]]; let best = 0;
      for (let i = 0; i < 3; i++) if (prefs.indexOf(ch[i]) < prefs.indexOf(ch[best])) best = i;
      e.game_choose(h, best);
    }
    if (st === 2) break;
  }
  const hd = new Float32Array(e.memory.buffer, hp, e.game_hud(h, hp, 40));
  results.push(`seed ${seed}: survived ${hd[6].toFixed(0)}s lvl ${hd[5]} kills ${hd[7]} enemies ${hd[24]} | levels at ${lvTimes.slice(0, 8).join(',')}`);
  e.game_free(h);
}
console.log(results.join('\n'));
