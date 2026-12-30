// Hemovore progress: settings, high scores, lifetime stats and unlocked strains, kept in this
// browser's localStorage. Everything degrades gracefully when storage is unavailable.
'use strict';

const Save = (() => {
  const KEY = 'hemovore.save.v1';
  const MAX_SCORES = 10;

  const fresh = () => ({
    settings: { music: 0.7, sfx: 0.8, musicMuted: false, sfxMuted: false, aim: 'auto' },
    skin: 'classic',
    unlocked: ['classic'],
    scores: [], // { score, time, level, kills, skin, date }
    stats: { runs: 0, kills: 0, eaten: 0, time: 0, bossKills: 0, bestTime: 0, bestLevel: 0, bestScore: 0 },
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
          stats: { ...f.stats, ...d.stats },
          unlocked: Array.isArray(d.unlocked) ? d.unlocked : f.unlocked,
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
    const entry = { score: Math.round(run.score), time: run.time, level: run.level, kills: run.kills,
      skin: data.skin, date: new Date().toLocaleDateString() };
    data.scores.push(entry);
    data.scores.sort((a, b) => b.score - a.score);
    data.scores = data.scores.slice(0, MAX_SCORES);
    write();
    return { rank: data.scores.indexOf(entry) + 1, best: run.score > prevBest };
  }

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
