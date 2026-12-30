// Hemovore progress: settings, high scores, lifetime stats and unlocked strains, kept in this
// browser's localStorage. Everything degrades gracefully when storage is unavailable.
'use strict';

const Save = (() => {
  const KEY = 'hemovore.save.v1';
  const MAX_SCORES = 10;

  const fresh = () => ({
    settings: { music: 0.7, sfx: 0.8, musicMuted: false, sfxMuted: false, aim: 'auto', target: 'nearest' },
    skin: 'classic',
    unlocked: ['classic'],
    levels: {}, // strain id -> levels bought
    plasma: 0,
    bestMap: 1,
    startMap: 1,
    scores: [], // { score, time, level, kills, skin, date }
    stats: { runs: 0, kills: 0, eaten: 0, time: 0, bossKills: 0, bestTime: 0, bestLevel: 0, bestScore: 0, bestBosses: 0,
      killsBy: [0, 0, 0, 0, 0, 0], mutations: Array(13).fill(0), strainRuns: {} },
  });

  let data = fresh();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw), f = fresh();
        data = {
          ...f, ...d,
          settings: { ...f.settings, ...d.settings },
          stats: { ...f.stats, ...d.stats, strainRuns: { ...(d.stats && d.stats.strainRuns) } },
          unlocked: Array.isArray(d.unlocked) ? d.unlocked : f.unlocked,
          levels: { ...d.levels },
          scores: Array.isArray(d.scores) ? d.scores : [],
        };
      } else {
        // Carry over the preferences saved by the first version of the game.
        if (localStorage.getItem('hemovore.music') === '0') data.settings.musicMuted = true;
        if (localStorage.getItem('hemovore.sfx') === '0') data.settings.sfxMuted = true;
        if (localStorage.getItem('hemovore.aim') === 'manual') data.settings.aim = 'manual';
      }
    } catch (_) { data = fresh(); }
    if (!data.unlocked.includes('classic')) data.unlocked.unshift('classic');
  }

  function write() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (_) { /* ignore */ }
  }

  /** Records a finished run. Returns { rank, best } where rank is its 1-based place or 0. */
  function recordRun(run) {
    const s = data.stats;
    const prevBest = s.bestScore;
    s.runs += 1;
    s.kills += run.kills;
    s.eaten += run.eaten;
    s.time += run.time;
    s.bossKills += run.bossKills;
    s.bestTime = Math.max(s.bestTime, run.time);
    s.bestLevel = Math.max(s.bestLevel, run.level);
    s.bestScore = Math.max(s.bestScore, run.score);
    s.bestBosses = Math.max(s.bestBosses, run.bossKills);
    (run.killsBy || []).forEach((n, i) => { s.killsBy[i] = (s.killsBy[i] || 0) + n; });
    (run.ranks || []).forEach((n, i) => { s.mutations[i] = (s.mutations[i] || 0) + n; });
    s.strainRuns[data.skin] = (s.strainRuns[data.skin] || 0) + 1;
    const entry = { score: Math.round(run.score), time: run.time, level: run.level, kills: run.kills, map: run.map,
      skin: data.skin, date: new Date().toLocaleDateString() };
    data.scores.push(entry);
    data.scores.sort((a, b) => b.score - a.score);
    data.scores = data.scores.slice(0, MAX_SCORES);
    const plasma = Math.round(run.plasma || 0);
    data.plasma += plasma;
    data.bestMap = Math.max(data.bestMap, run.map || 1);
    write();
    return { rank: data.scores.indexOf(entry) + 1, best: run.score > prevBest, plasma };
  }

  /** Unlocks strain `id`. Returns false if it was already unlocked. */
  function unlock(id) {
    if (data.unlocked.includes(id)) return false;
    data.unlocked.push(id);
    write();
    return true;
  }

  function reset() {
    data = fresh();
    write();
  }

  load();
  return {
    get data() { return data; },
    write, recordRun, unlock, reset,
  };
})();
