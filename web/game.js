// Hemovore browser host. All game rules run in the Blood module (virus.wasm); this file forwards
// input, draws the draw list Blood writes, and runs the menus, HUD, saves and unlocks.
'use strict';

// Per-rank effects; mutations stack additively and stop at a cap (shown on each card).
const MUTATIONS = [
  { ic: '🎯', nm: 'Spore Volley', tag: 'ATTACK', ds: 'Fire one more spore with every volley, per rank.' },
  { ic: '🔁', nm: 'Rapid Replication', tag: 'ATTACK', ds: '+15% fire rate per rank.' },
  { ic: '☣️', nm: 'Toxic Aura', tag: 'PASSIVE', ds: 'Toxins eat away immune cells near you. Each rank adds range and 10 damage per second.' },
  { ic: '🛡️', nm: 'Hardened Capsid', tag: 'DEFENCE', ds: '+25 max health and +1.5 armour per rank, and heal 40.' },
  { ic: '🩸', nm: 'Hemophage', tag: 'FEEDING · RARE', ds: '+10% from every meal and heal 1.5 per kill, per rank.' },
  { ic: '🌀', nm: 'Flagella', tag: 'MOBILITY', ds: 'Swim 8% faster per rank.' },
  { ic: '🗡️', nm: 'Piercing Enzymes', tag: 'ATTACK', ds: 'Spores punch through one more cell per rank.' },
  { ic: '🪐', nm: 'Parasitic Orbitals', tag: 'PASSIVE', ds: 'Another virion orbits you per rank and shreds whatever it touches.' },
  { ic: '🧬', nm: 'Virulence', tag: 'ATTACK', ds: '+20% damage on everything, per rank.' },
  { ic: '💥', nm: 'Hemorrhage Burst', tag: 'ABILITY · Q', ds: 'A shockwave that hurts and hurls everything near you and wipes out antibodies. Ranks widen it and cut the cooldown.' },
  { ic: '⚡', nm: 'Cytokine Dash', tag: 'ABILITY · SPACE', ds: 'Dash, untouchable, through immune cells and damage them. Ranks hit harder and recharge faster.' },
  { ic: '🦠', nm: 'Clone Swarm', tag: 'ABILITY · E', ds: 'Release clones that hunt immune cells down. Ranks add clones.' },
  { ic: '🧲', nm: 'Chemotaxis', tag: 'FEEDING', ds: 'Pull in blood from 30% further away and regenerate 0.6 HP/s, per rank.' },
  { ic: '💉', nm: 'Transfusion', tag: 'FULLY MUTATED', ds: 'Nothing left to mutate here: heal and bank points instead. Better grades heal more.' },
];
const GRADES = [
  { nm: 'Common', cls: 'common' }, { nm: 'Rare', cls: 'rare' }, { nm: 'Epic', cls: 'epic' }, { nm: 'Legendary', cls: 'legendary' },
];
const ENEMY_NAMES = ['Neutrophils', 'T-cells', 'Macrophages', 'B-cells', 'Natural Killers', 'Eosinophils'];

const PALETTE = ['#e0182a', '#f4e6ff', '#ff6a3a', '#7dff4f', '#c4ff6a', '#ffd84a', '#7ff6ff'];
const DRAW_CAP = 8 * 8192;
const HUD_LEN = 105;
// HUD slots holding running event totals, and the sound each one plays when it goes up.
const EVENTS = [[29, 'shoot'], [30, 'hit'], [31, 'pickup'], [32, 'hurt'], [33, 'burst'], [34, 'dash'],
  [35, 'swarm'], [36, 'boss'], [37, 'wave'], [38, 'eat'], [39, 'kill'], [5, 'levelup'], [103, 'burst']];
const SCREENS = ['menu', 'strains', 'scores', 'stats', 'settings', 'howto', 'pause', 'levelup', 'dead'];

let ctx;
const cvs = document.getElementById('c');
ctx = cvs.getContext('2d');
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

let ex, mem, handle = 0n, drawPtr = 0, hudPtr = 0;
let paused = false, lastState = -1, lastTime = 0;
let dpr = 1, vw = 0, vh = 0;
const keys = new Set();
let mouseX = 0, mouseY = 0;
const cam = { x: 0, y: 0 };
let hud = new Float32Array(HUD_LEN);
let prevEv = null, face = 0, dtRender = 0, lastRender = 0, sigPulse = false;
let screen = 'menu', backTo = 'menu';
let runRecorded = false, runUnlocks = [], unlockCheckAt = 0;
let toastTimer = 0;

const settings = () => Save.data.settings;
const skin = () => SKIN_BY_ID[Save.data.skin] || SKINS[0];

// ── setup ─────────────────────────────────────────────────────────────────────────────────────

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  vw = window.innerWidth; vh = window.innerHeight;
  cvs.width = Math.floor(vw * dpr); cvs.height = Math.floor(vh * dpr);
  if (handle) ex.game_resize(handle, vw, vh);
}
window.addEventListener('resize', resize);

async function loadWasm() {
  const bytes = window.VIRUS_WASM_B64
    ? Uint8Array.from(atob(window.VIRUS_WASM_B64), (c) => c.charCodeAt(0))
    : await (await fetch('virus.wasm')).arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  ex = instance.exports;
  ex.__wasm_call_ctors?.();
  mem = ex.memory;
  drawPtr = ex.blood_alloc(DRAW_CAP * 4, 16) >>> 0;
  hudPtr = ex.blood_alloc(HUD_LEN * 4, 16) >>> 0;
}

// ── screens ───────────────────────────────────────────────────────────────────────────────────

function show(name) {
  screen = name;
  for (const id of SCREENS) $(id).classList.toggle('show', id === name);
  $('hud').classList.toggle('show', !!handle && !['menu', 'strains', 'scores', 'stats'].includes(name));
  $('hud').classList.toggle('playing', name === 'game');
  if (name === 'menu') fillMenu();
  if (name === 'strains') fillStrains();
  if (name === 'scores') fillScores();
  if (name === 'stats') fillStats();
  if (name === 'settings') fillSettings();
  if (name === 'pause') $('pauseInfo').textContent = `Level ${hud[5]} · ${fmtTime(hud[6])} · ${fmtNum(hud[40])} points`;
}

/** Opens a sub-screen, remembering where Back should return to. */
function go(name) {
  Sound.play('click');
  backTo = screen;
  show(name);
}
function back() {
  Sound.play('click');
  show(backTo === 'pause' && handle ? 'pause' : 'menu');
}
document.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => go(b.dataset.go); });
document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = back; });

function fmtTime(t) {
  const s = Math.floor(t);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
const fmtNum = (n) => Math.round(n).toLocaleString();

function fillMenu() {
  const st = Save.data.stats;
  $('menuBest').innerHTML = st.runs
    ? `Best map level <b>${Save.data.bestMap}</b> · best score <b>${fmtNum(st.bestScore)}</b>`
    : 'No infections yet.';
  $('menuSkin').textContent = skin().name;
  $('menuUnlocked').textContent = `Level ${strainTier(skin()) + 1} · ${Save.data.unlocked.length} of ${SKINS.length} strains · 🩸 ${fmtNum(Save.data.plasma)} plasma`;
  const cps = checkpoints(Save.data.bestMap);
  if (!cps.includes(Save.data.startMap)) Save.data.startMap = 1;
  $('startRow').style.display = cps.length > 1 ? '' : 'none';
  $('startPick').innerHTML = cps.map((m) => `<button class="btn${m === Save.data.startMap ? ' on' : ''}" data-start="${m}">${m}</button>`).join('');
  $('startPick').querySelectorAll('[data-start]').forEach((b) => {
    b.onclick = () => { Save.data.startMap = +b.dataset.start; Save.write(); Sound.play('click'); fillMenu(); };
  });
}

function fillStrains() {
  $('mutagen').innerHTML = `🩸 Plasma: <b>${fmtNum(Save.data.plasma)}</b> · earned by clearing map levels. ` +
    `Strains can reach level ${levelCap()}; each new strain you unlock raises that by 10.`;
  $('strainGrid').innerHTML = SKINS.map((s) => {
    const have = Save.data.unlocked.includes(s.id);
    const sel = Save.data.skin === s.id;
    const next = !have;
    const tier = strainTier(s);
    const info = have
      ? `<div class="sig">${s.sig.ic} <b>${esc(s.sig.nm)}</b>: ${esc(s.sig.ds)}</div><div class="how">${esc(s.perk)}</div><div class="tier">Level ${tier + 1}: ${tierText(tier)}</div>` +
        `<button class="btn up" data-up="${s.id}" ${canUpgrade(s) ? '' : 'disabled'}>` +
        `${tier < levelCap() - 1 ? `Level up · 🩸 ${fmtNum(levelCost(tier))}` : 'Max level · unlock a strain to raise it'}</button>`
      : `<div class="sig">${s.sig.ic} <b>${esc(s.sig.nm)}</b>: ${esc(s.sig.ds)}</div><div class="how">Goal: ${esc(s.how)}</div>`;
    return `<div class="strain${have ? '' : ' locked'}${sel ? ' sel' : ''}" data-skin="${s.id}" role="button" tabindex="${have ? 0 : -1}">
      <canvas data-preview="${s.id}"></canvas>
      <div class="tag">${sel ? 'SELECTED' : have ? 'UNLOCKED' : 'LOCKED'}</div>
      <div class="nm">${esc(s.name)}</div>${info}</div>`;
  }).join('');
  $('strainGrid').querySelectorAll('.strain').forEach((el) => {
    const pick = () => {
      if (!Save.data.unlocked.includes(el.dataset.skin)) return;
      Save.data.skin = el.dataset.skin;
      Save.write();
      Sound.play('click');
      fillStrains();
    };
    el.onclick = pick;
    el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
  });
  $('strainGrid').querySelectorAll('[data-up]').forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); upgradeStrain(SKIN_BY_ID[b.dataset.up]); };
  });
}

function fillScores() {
  const list = Save.data.scores;
  $('scoreRows').innerHTML = list.length
    ? list.map((r, i) => `<tr><td>${i + 1}</td><td>${fmtNum(r.score)}</td><td>${r.map ?? '–'}</td><td>${fmtTime(r.time)}</td><td>${r.level}</td>` +
      `<td>${fmtNum(r.kills)}</td><td>${esc(SKIN_BY_ID[r.skin]?.name || r.skin)}</td><td>${esc(r.date)}</td></tr>`).join('')
    : '<tr><td colspan="8" class="empty">No runs yet. Go infect something.</td></tr>';
  const st = Save.data.stats;
  $('lifetime').innerHTML = [
    ['Runs', fmtNum(st.runs)], ['Immune cells destroyed', fmtNum(st.kills)], ['Red cells eaten', fmtNum(st.eaten)],
    ['Bosses defeated', fmtNum(st.bossKills)], ['Time infected', fmtTime(st.time)], ['Highest level', st.bestLevel],
  ].map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('');
}

function fillStats() {
  const st = Save.data.stats, run = !!handle && backTo === 'pause';
  const section = (title, rows) => `<h3>${title}</h3><div class="lifetime">` +
    rows.map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('') + '</div>';
  let html = '';
  if (run) {
    readHud();
    const f1 = (x) => (Math.round(x * 10) / 10).toLocaleString(), pct = (x) => `${Math.round(x * 100)}%`;
    html += section('This run', [['Map level', hud[20]], ['Character level', hud[5]], ['Strain level', hud[71] + 1],
      ['Time', fmtTime(hud[6])], ['Score', fmtNum(hud[40])], ['Plasma earned', fmtNum(hud[74])], ['Bosses defeated', hud[41]]]);
    html += section('Attack', [['Damage per spore', f1(hud[77])], ['Spores per volley', hud[78]], ['Volleys per second', f1(hud[79])],
      ['Spore damage per second', fmtNum(hud[100])], ['Pierces', hud[80]]]);
    html += section('Body', [['Max health', fmtNum(hud[82])], ['Armour', f1(hud[83])], ['Regeneration', `${f1(hud[84])}/s`],
      ['Heal per kill', f1(hud[85])], ['Swim speed', fmtNum(hud[81])], ['Blood from meals', pct(hud[86])], ['Pickup range', fmtNum(hud[87])]]);
    const abil = [];
    if (hud[88] > 0) abil.push(['Toxic Aura', `${fmtNum(hud[88])} dps · range ${fmtNum(hud[89])}`]);
    if (hud[90] > 0) abil.push(['Orbitals', `${hud[90]} × ${fmtNum(hud[91])} dps`]);
    if (hud[12] > 0) abil.push(['Hemorrhage Burst (Q)', `${fmtNum(hud[92])} dmg · range ${fmtNum(hud[93])} · ${f1(hud[94])}s`]);
    if (hud[13] > 0) abil.push(['Cytokine Dash (Space)', `${fmtNum(hud[95])} dmg · ${f1(hud[96])}s`]);
    if (hud[14] > 0) abil.push(['Clone Swarm (E)', `${hud[97]} × ${fmtNum(hud[98])} dmg · ${f1(hud[99])}s`]);
    abil.unshift([`${skin().sig.nm} (C / right-click)`, `${skin().sig.ds} Every ${hud[102]}s.`]);
    html += section('Abilities', abil);
    html += section('Destroyed this run', ENEMY_NAMES.map((n, i) => [n, fmtNum(hud[52 + i])]));
    const build = MUTATIONS.slice(0, 13).map((m, i) => [m, hud[58 + i]]).filter(([, r]) => r > 0);
    html += '<h3>Mutations</h3><div class="build">' + (build.length
      ? build.map(([m, r]) => `<span>${m.ic} ${esc(m.nm)} <b>${r}</b></span>`).join('')
      : '<span>None yet.</span>') + '</div>';
  }
  html += section('Lifetime', [['Best map level', Save.data.bestMap], ['Runs', fmtNum(st.runs)], ['Time infected', fmtTime(st.time)], ['Best score', fmtNum(st.bestScore)],
    ['Longest run', fmtTime(st.bestTime)], ['Highest level', st.bestLevel], ['Red cells eaten', fmtNum(st.eaten)],
    ['Immune cells destroyed', fmtNum(st.kills)], ['Bosses defeated', fmtNum(st.bossKills)], ['Most bosses in a run', st.bestBosses || 0]]);
  html += section('Destroyed, all time', ENEMY_NAMES.map((n, i) => [n, fmtNum(st.killsBy[i] || 0)]));
  const fav = st.mutations.map((n, i) => [MUTATIONS[i], n]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (fav.length) {
    html += '<h3>Favourite mutations (ranks taken)</h3><div class="build">' +
      fav.map(([m, n]) => `<span>${m.ic} ${esc(m.nm)} <b>${fmtNum(n)}</b></span>`).join('') + '</div>';
  }
  const strainRuns = SKINS.filter((s) => st.strainRuns[s.id]).map((s) => [s.name, fmtNum(st.strainRuns[s.id])]);
  if (strainRuns.length) html += section('Runs per strain', strainRuns);
  $('statsBody').innerHTML = html;
}

// ── settings ──────────────────────────────────────────────────────────────────────────────────

function applySound() { Sound.configure(settings()); }
let resetArmed = false;
function fillSettings() {
  const s = settings();
  $('musicVol').value = Math.round(s.music * 100);
  $('sfxVol').value = Math.round(s.sfx * 100);
  $('musicOut').textContent = `${$('musicVol').value}%`;
  $('sfxOut').textContent = `${$('sfxVol').value}%`;
  $('musicMute').textContent = s.musicMuted ? 'Muted' : 'Mute';
  $('musicMute').classList.toggle('on', s.musicMuted);
  $('sfxMute').textContent = s.sfxMuted ? 'Muted' : 'Mute';
  $('sfxMute').classList.toggle('on', s.sfxMuted);
  $('aimAuto').classList.toggle('on', s.aim !== 'manual');
  $('aimManual').classList.toggle('on', s.aim === 'manual');
  $('targetNear').classList.toggle('on', s.target !== 'boss');
  $('targetBoss').classList.toggle('on', s.target === 'boss');
  $('targetRow').classList.toggle('dim', s.aim === 'manual');
  resetArmed = false;
  $('resetBtn').textContent = 'Reset scores and strains';
}
$('musicVol').oninput = () => {
  Sound.init();
  settings().music = $('musicVol').value / 100;
  settings().musicMuted = false;
  applySound(); Save.write(); fillSettings();
};
$('sfxVol').oninput = () => {
  Sound.init();
  settings().sfx = $('sfxVol').value / 100;
  settings().sfxMuted = false;
  applySound(); Save.write(); fillSettings();
};
$('sfxVol').onchange = () => Sound.play('pickup');
$('musicMute').onclick = () => { toggleMute('musicMuted'); fillSettings(); };
$('sfxMute').onclick = () => { toggleMute('sfxMuted'); fillSettings(); };
$('aimAuto').onclick = () => setAim('aim', 'auto');
$('aimManual').onclick = () => setAim('aim', 'manual');
$('targetNear').onclick = () => setAim('target', 'nearest');
$('targetBoss').onclick = () => setAim('target', 'boss');
$('resetBtn').onclick = () => {
  if (!resetArmed) {
    resetArmed = true;
    $('resetBtn').textContent = 'Click again to erase everything';
    return;
  }
  const keepSettings = { ...settings() };
  Save.reset();
  Object.assign(Save.data.settings, keepSettings);
  Save.write();
  fillSettings();
  $('resetBtn').textContent = 'Progress reset';
};

function toggleMute(key) {
  Sound.init();
  settings()[key] = !settings()[key];
  applySound(); Save.write();
}
/** Sends the aim settings to the game: manual (mouse) or auto, and auto's target priority. */
function applyAim() {
  if (handle) ex.game_set_aim(handle, settings().aim === 'manual' ? 1 : 0, settings().target === 'boss' ? 1 : 0);
}
/** T in a run: swap auto aim between the nearest cell and bosses first. */
function swapTarget() {
  if (settings().aim === 'manual') { toast('Manual aim is on: switch to auto aim in Settings to pick targets'); return; }
  setAim('target', settings().target === 'boss' ? 'nearest' : 'boss');
  toast(settings().target === 'boss' ? 'Auto target: bosses first' : 'Auto target: nearest');
}
function setAim(key, value) {
  settings()[key] = value;
  Save.write();
  Sound.play('click');
  fillSettings();
  applyAim();
}

// ── runs ──────────────────────────────────────────────────────────────────────────────────────

function newGame() {
  if (handle) ex.game_free(handle);
  const start = checkpoints(Save.data.bestMap).includes(Save.data.startMap) ? Save.data.startMap : 1;
  handle = ex.game_new((Math.random() * 0xffffffff) >>> 0, vw, vh, SKINS.indexOf(skin()), strainTier(skin()), start);
  hud = new Float32Array(HUD_LEN);
  lastState = -1; paused = false; prevEv = null;
  runRecorded = false; runUnlocks = [];
  applyAim();
  Sound.init();
  applySound();
  Sound.stopMusic(0.2);
  Sound.startMusic();
  show('game');
}

function progress() {
  return { time: hud[6], level: hud[5], score: hud[40], bosses: hud[41], map: hud[20], flawless: hud[75], plasma: hud[74] };
}

function strainLevel(s) { return Save.data.levels[s.id] || 0; }
/** A strain's power tier: its starting level plus the levels bought, within the level cap. */
function strainTier(s) { return Math.min(baseTier(SKINS.indexOf(s)) + strainLevel(s), levelCap() - 1); }
function canUpgrade(s) {
  return Save.data.unlocked.includes(s.id) && strainTier(s) < levelCap() - 1 && Save.data.plasma >= levelCost(strainTier(s));
}
function upgradeStrain(s) {
  if (!canUpgrade(s)) return;
  Save.data.plasma -= levelCost(strainTier(s));
  Save.data.levels[s.id] = strainLevel(s) + 1;
  Save.write();
  Sound.play('levelup');
  fillStrains();
}

/** Unlocks every strain whose goal this run has met. */
function checkUnlocks(p) {
  for (const s of SKINS) {
    if (Save.data.unlocked.includes(s.id) || !s.test(p) || !Save.unlock(s.id)) continue;
    runUnlocks.push(s.name);
    toast(`New strain unlocked: ${s.name}`);
    Sound.play('levelup');
  }
}

function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3200);
}

/** Saves the run to the high scores and stats; safe to call more than once. */
function finishRun() {
  if (!handle || runRecorded) return null;
  runRecorded = true;
  readHud();
  checkUnlocks(progress());
  return Save.recordRun({ score: hud[40], time: hud[6], level: hud[5], kills: hud[7], eaten: hud[8], bossKills: hud[41],
    killsBy: Array.from(hud.slice(52, 58)), ranks: Array.from(hud.slice(58, 71)), map: hud[20], plasma: hud[74] });
}

function quitToMenu() {
  if (hud[6] >= 5) finishRun();
  if (handle) ex.game_free(handle);
  handle = 0n;
  paused = false;
  Sound.stopMusic(0.8);
  show('menu');
}

function showDeath() {
  const result = finishRun() || { rank: 0, best: false, plasma: 0 };
  $('finalScore').textContent = fmtNum(hud[40]);
  $('finalBadge').textContent = result.best ? 'New high score!' : result.rank ? `#${result.rank} on your high scores` : '';
  $('final').innerHTML = [
    ['Map level', hud[20]], ['Survived', fmtTime(hud[6])], ['Level', hud[5]], ['Kills', fmtNum(hud[7])],
  ].map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('');
  $('finalUnlocks').textContent = [result.plasma ? `+${fmtNum(result.plasma)} plasma 🩸` : '',
    runUnlocks.length ? `Strains unlocked: ${runUnlocks.join(', ')}` : ''].filter(Boolean).join(' · ');
  show('dead');
}

$('playBtn').onclick = () => newGame();
$('againBtn').onclick = () => newGame();
$('menuBtn').onclick = () => quitToMenu();
$('resumeBtn').onclick = () => setPaused(false);
$('quitBtn').onclick = () => quitToMenu();
$('pauseBtn').onclick = (e) => { e.currentTarget.blur(); setPaused(true); };

function setPaused(on) {
  if (!handle || lastState === 2) return;
  if (on && lastState !== 0) return;
  paused = on;
  Sound.play('click');
  show(on ? 'pause' : 'game');
}

// ── input ─────────────────────────────────────────────────────────────────────────────────────

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  const inField = e.target instanceof HTMLInputElement;
  if (!inField && [' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  if (e.repeat) {
    // Holding a choice key keeps picking through a backlog of mutations.
    if (screen === 'levelup' && performance.now() - lastPick > 110) {
      if (['1', '2', '3'].includes(k)) choose(+k - 1);
      else if (k === 'r') chooseRandom();
    }
    return;
  }
  keys.add(k);
  if (k === 'm') { toggleMute('musicMuted'); if (screen === 'settings') fillSettings(); }
  if (k === 'n') { toggleMute('sfxMuted'); if (screen === 'settings') fillSettings(); }
  if (k === 'escape') {
    if (screen === 'game') setPaused(true);
    else if (screen === 'pause') setPaused(false);
    else if (['strains', 'scores', 'settings', 'howto'].includes(screen)) back();
    return;
  }
  if (screen === 'menu' && k === 'enter') { newGame(); return; }
  if (screen === 'dead' && k === 'enter') { newGame(); return; }
  if (screen === 'game' && k === 'p') setPaused(true);
  else if (screen === 'pause' && k === 'p') setPaused(false);
  if (screen === 'levelup' && ['1', '2', '3'].includes(k)) choose(+k - 1);
  if (screen === 'levelup' && k === 'r') chooseRandom();
  if (screen === 'game' && k === 't') swapTarget();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => { keys.clear(); if (screen === 'game') setPaused(true); });
cvs.addEventListener('mousemove', (e) => { mouseX = e.clientX; mouseY = e.clientY; });
cvs.addEventListener('contextmenu', (e) => e.preventDefault());
cvs.addEventListener('mousedown', (e) => { if (e.button === 2 && screen === 'game') sigPulse = true; });

function axis() {
  let x = 0, y = 0;
  if (keys.has('a') || keys.has('arrowleft')) x -= 1;
  if (keys.has('d') || keys.has('arrowright')) x += 1;
  if (keys.has('w') || keys.has('arrowup')) y -= 1;
  if (keys.has('s') || keys.has('arrowdown')) y += 1;
  return [x, y];
}
function buttons() {
  const sig = keys.has('c') || sigPulse ? 16 : 0;
  sigPulse = false;
  return (keys.has('q') ? 1 : 0) | (keys.has(' ') || keys.has('shift') ? 2 : 0) | (keys.has('e') ? 4 : 0) | sig;
}

let lastPick = 0;
function choose(slot) {
  if (screen !== 'levelup') return;
  lastPick = performance.now();
  Sound.play('click');
  const st = ex.game_choose(handle, slot);
  lastState = st;
  if (st === 1) showChoices();
  else show('game');
}

// ── frame ─────────────────────────────────────────────────────────────────────────────────────

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastTime) / 1000 || 0);
  lastTime = now;
  if (!ex) return;
  if (handle && !paused && screen !== 'settings' && screen !== 'howto') {
    const [ax, ay] = axis();
    const wx = mouseX - vw / 2 + cam.x, wy = mouseY - vh / 2 + cam.y;
    const st = ex.game_step(handle, dt, ax, ay, wx, wy, buttons());
    if (st !== lastState) onState(st);
    lastState = st;
  }
  render(now / 1000);
}

function onState(st) {
  if (st === 1) showChoices();
  if (st === 0 && screen === 'levelup') show('game');
  if (st === 2) { Sound.play('death'); Sound.stopMusic(2.5); setTimeout(() => { if (handle && lastState === 2) showDeath(); }, 1300); }
}

function readHud() {
  if (!handle) return;
  const n = ex.game_hud(handle, hudPtr, HUD_LEN);
  hud = new Float32Array(mem.buffer, hudPtr, n).slice();
}

function showChoices() {
  readHud();
  const ids = [hud[15], hud[16], hud[17]];
  $('lvsub').textContent = `Level ${hud[5]}: your genome destabilises. Choose an adaptation.` +
    (hud[25] > 1 ? `  (${hud[25]} mutations waiting)` : '');
  $('cards').innerHTML = ids.map((id, i) => {
    const m = MUTATIONS[id], gr = GRADES[hud[42 + i]] || GRADES[0];
    const have = hud[45 + i], cap = hud[48 + i], gain = Math.min(hud[42 + i] + 1, cap - have);
    const ranks = id === 13 ? '' : `<div class="rk">Rank ${have} → ${have + gain} <span>of ${cap}</span></div>`;
    return `<div class="card g-${gr.cls}" data-slot="${i}"><span class="k">${i + 1}</span><div class="ic">${m.ic}</div>` +
      `<div class="grade">${gr.nm}${gain > 1 ? ` · +${gain} ranks` : ''}</div><div class="tag">${m.tag}</div>` +
      `<div class="nm">${m.nm}</div>${ranks}<div class="ds">${m.ds}</div></div>`;
  }).join('');
  $('cards').querySelectorAll('.card').forEach((c) => { c.onclick = () => choose(+c.dataset.slot); });
  $('randomHint').textContent = hud[25] > 1 ? 'Hold 1, 2 or 3 to keep taking that slot, or hold R to pick at random.' : '';
  show('levelup');
}
function chooseRandom() { choose(Math.floor(Math.random() * 3)); }
$('randomBtn').onclick = chooseRandom;

function updateHud(t) {
  readHud();
  const [state, hp, maxHp, blood, next, lv, time, kills] = hud;
  $('hpbar').firstElementChild.style.width = `${Math.max(0, hp / maxHp) * 100}%`;
  $('hpbar').lastElementChild.textContent = `${Math.ceil(hp)} / ${Math.round(maxHp)}`;
  $('xpbar').firstElementChild.style.width = `${Math.min(1, blood / next) * 100}%`;
  $('lv').textContent = lv;
  $('time').textContent = fmtTime(time);
  $('score').textContent = fmtNum(hud[40]);
  $('kills').textContent = fmtNum(kills);
  $('mapLv').textContent = hud[20];
  $('quota').textContent = hud[73] ? `${hud[72]} / ${hud[73]} kills` : 'BOSS LEVEL';
  const manual = hud[28] === 1;
  cvs.classList.toggle('manual', manual && state !== 2 && screen === 'game');
  if (prevEv) for (const [i, name] of EVENTS) if (hud[i] > prevEv[i]) Sound.play(name);
  prevEv = hud;
  Sound.setState(hud[20], hud[21] > 0, paused || state === 1 || screen !== 'game');
  $('boss').style.display = hud[21] > 0 ? 'block' : 'none';
  $('boss').querySelector('i').style.width = `${hud[21] * 100}%`;
  const maxCd = [Math.max(2.5, 9 - 1.2 * hud[12]), Math.max(1, 4 - 0.6 * hud[13]), Math.max(7, 18 - 2.2 * hud[14])];
  const sigEl = $('abSig'), sig = skin().sig;
  sigEl.querySelector('.icon').textContent = sig.ic;
  sigEl.title = `${sig.nm}: ${sig.ds}`;
  sigEl.classList.toggle('ready', hud[101] <= 0);
  sigEl.classList.toggle('active', hud[104] > 0);
  sigEl.querySelector('.cd').style.height = `${Math.min(1, hud[101] / Math.max(1, hud[102])) * 100}%`;
  for (let i = 0; i < 3; i++) {
    const el = $('ab' + i), lvl = hud[12 + i], cd = hud[9 + i];
    el.classList.toggle('locked', lvl === 0);
    el.classList.toggle('ready', lvl > 0 && cd <= 0);
    el.querySelector('.lv').textContent = lvl > 0 ? `Lv${lvl}` : '';
    el.querySelector('.cd').style.height = lvl > 0 ? `${Math.min(1, cd / maxCd[i]) * 100}%` : '0';
  }
  if (state === 0 && t > unlockCheckAt) {
    unlockCheckAt = t + 0.5;
    checkUnlocks(progress());
  }
}

// ── rendering ─────────────────────────────────────────────────────────────────────────────────

function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function background(t) {
  const g = ctx.createRadialGradient(vw / 2, vh / 2, 0, vw / 2, vh / 2, Math.hypot(vw, vh) / 1.6);
  g.addColorStop(0, '#5c0610');
  g.addColorStop(0.6, '#36030a');
  g.addColorStop(1, '#170003');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, vw, vh);
  // Plasma specks on two parallax layers drifting with the flow.
  for (const [depth, cell, alpha] of [[0.35, 140, 0.10], [0.7, 110, 0.16]]) {
    const ox = cam.x * depth - t * 18 * depth, oy = cam.y * depth;
    const x0 = Math.floor(ox / cell) - 1, y0 = Math.floor(oy / cell) - 1;
    const nx = Math.ceil(vw / cell) + 2, ny = Math.ceil(vh / cell) + 2;
    ctx.fillStyle = `rgba(255,140,140,${alpha})`;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const cx = x0 + i, cy = y0 + j, r = hash(cx, cy);
      const sx = cx * cell + r * cell - ox, sy = cy * cell + hash(cy, cx) * cell - oy;
      ctx.beginPath();
      ctx.arc(sx, sy, 1 + r * 2.5 * depth, 0, 6.283);
      ctx.fill();
    }
  }
  // Faint vessel wall ridges.
  ctx.strokeStyle = 'rgba(255,80,90,0.05)';
  ctx.lineWidth = 40;
  const wave = 520;
  const base = Math.floor((cam.y - vh) / wave);
  for (let k = base; k < base + Math.ceil(vh * 2 / wave) + 2; k++) {
    const y = k * wave - cam.y + vh / 2;
    ctx.beginPath();
    for (let x = -20; x <= vw + 20; x += 20) {
      const wx = x + cam.x;
      ctx.lineTo(x, y + Math.sin(wx / 260 + k) * 50);
    }
    ctx.stroke();
  }
}

function drawRbc(x, y, r, spin) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(spin);
  ctx.scale(1, 0.82 + Math.sin(spin * 2) * 0.08);
  const g = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r);
  g.addColorStop(0, '#9b0a16');
  g.addColorStop(0.45, '#c3121f');
  g.addColorStop(0.85, '#ef2a35');
  g.addColorStop(1, '#a10b17');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fill();
  ctx.restore();
}

function blob(x, y, r, lobes, wob, phase) {
  ctx.beginPath();
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * 6.283;
    const rr = r * (1 + wob * Math.sin(a * lobes + phase) + wob * 0.5 * Math.sin(a * (lobes + 2) - phase * 1.3));
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath();
}

function drawEnemy(x, y, r, kind, flash, hpFrac, spin) {
  ctx.save();
  if (kind === 0) { // neutrophil: pale cell with a lobed purple nucleus
    blob(x, y, r, 5, 0.06, spin * 2);
    ctx.fillStyle = 'rgba(240,226,255,0.92)'; ctx.fill();
    ctx.fillStyle = '#7e3fb0';
    for (let i = 0; i < 3; i++) {
      const a = spin * 0.7 + i * 2.1;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * 0.35, y + Math.sin(a) * r * 0.35, r * 0.32, 0, 6.283); ctx.fill();
    }
  } else if (kind === 1) { // T-cell: bristling with receptors
    ctx.strokeStyle = '#9fd6ff'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * 6.283 + spin;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      ctx.lineTo(x + Math.cos(a) * r * 1.45, y + Math.sin(a) * r * 1.45);
      ctx.stroke();
    }
    ctx.fillStyle = '#d9f0ff'; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#3b6fb8'; ctx.beginPath(); ctx.arc(x, y, r * 0.66, 0, 6.283); ctx.fill();
  } else if (kind === 2) { // macrophage: big amoeboid with pseudopods
    blob(x, y, r, 4, 0.16, spin * 1.4);
    const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 1.2);
    g.addColorStop(0, '#fff1c9'); g.addColorStop(1, '#d8b87a');
    ctx.fillStyle = g; ctx.fill();
    ctx.fillStyle = 'rgba(120,80,30,0.55)';
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + spin * 0.3;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * 0.55, y + Math.sin(a * 1.3) * r * 0.5, r * 0.09, 0, 6.283); ctx.fill();
    }
    ctx.fillStyle = '#8a5a26'; ctx.beginPath(); ctx.arc(x - r * 0.1, y, r * 0.3, 0, 6.283); ctx.fill();
  } else if (kind === 3) { // B-cell: lavender, studded with antibodies
    ctx.fillStyle = '#e3c7ff'; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#7a3cc4'; ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, 6.283); ctx.fill();
    for (let i = 0; i < 6; i++) drawY(x + Math.cos(i + spin) * r, y + Math.sin(i + spin) * r, 5, i + spin, '#ffd84a');
  } else if (kind === 5) { // Eosinophil boss: bilobed nucleus packed with glowing orange granules
    blob(x, y, r, 7, 0.05, spin * 0.8);
    const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r * 1.1);
    g.addColorStop(0, '#ffd2a0'); g.addColorStop(0.75, '#e0702a'); g.addColorStop(1, '#5a1a06');
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,170,80,0.7)'; ctx.stroke();
    ctx.fillStyle = '#7a1f3a';
    for (const sgn of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(x + sgn * r * 0.3, y, r * 0.26, r * 0.34, sgn * 0.4 + spin * 0.2, 0, 6.283); ctx.fill();
    }
    for (let i = 0; i < 26; i++) {
      const a = i * 2.39 + spin * 0.5, d = r * (0.2 + (i % 7) * 0.1);
      ctx.fillStyle = `rgba(255,${150 + (i % 4) * 25},60,${0.55 + 0.45 * Math.sin(spin * 5 + i)})`;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 3.2, 0, 6.283); ctx.fill();
    }
  } else { // Natural Killer boss
    const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r * 1.1);
    g.addColorStop(0, '#6a2aa0'); g.addColorStop(0.8, '#2b0b47'); g.addColorStop(1, '#14031f');
    blob(x, y, r, 6, 0.07, spin);
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(200,120,255,0.6)'; ctx.stroke();
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4 + spin * 0.4, d = r * (0.25 + (i % 5) * 0.13);
      ctx.fillStyle = `rgba(255,${120 + (i % 3) * 40},255,${0.5 + 0.5 * Math.sin(spin * 4 + i)})`;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 3.5, 0, 6.283); ctx.fill();
    }
  }
  if (flash > 0) {
    ctx.globalAlpha = Math.min(1, flash * 8);
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (hpFrac < 0.999 && kind < 4) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x - r, y - r - 9, r * 2, 4);
    ctx.fillStyle = '#ff5a5a'; ctx.fillRect(x - r, y - r - 9, r * 2 * Math.max(0, hpFrac), 4);
  }
  ctx.restore();
}

function drawY(x, y, s, a, color) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(a);
  ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, s * 0.35); ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-s, 0); ctx.lineTo(0, 0);
  ctx.lineTo(s * 0.8, -s * 0.7); ctx.moveTo(0, 0); ctx.lineTo(s * 0.8, s * 0.7);
  ctx.stroke();
  ctx.restore();
}

function crosshair(x, y, t) {
  const r = 11 + Math.sin(t * 6) * 1.5;
  ctx.save();
  ctx.strokeStyle = '#b9ff7a'; ctx.lineWidth = 2;
  ctx.shadowColor = '#7dff4f'; ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + t;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r + 3), y + Math.sin(a) * (r + 3));
    ctx.lineTo(x + Math.cos(a) * (r + 9), y + Math.sin(a) * (r + 9));
    ctx.stroke();
  }
  ctx.fillStyle = '#e8ffd0';
  ctx.beginPath(); ctx.arc(x, y, 2, 0, 6.283); ctx.fill();
  ctx.restore();
}

// Red cells drifting behind the menus.
const menuCells = Array.from({ length: 26 }, (_, i) => ({
  x: hash(i, 1) * 2000, y: hash(i, 2) * 1400, r: 9 + hash(i, 3) * 6, spin: hash(i, 4) * 6, v: 14 + hash(i, 5) * 20,
}));

function drawPreview(canvas, s, t, locked) {
  const w = canvas.clientWidth;
  if (!w) return;
  if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(w * dpr); }
  const c = canvas.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, w);
  const r = w * 0.23;
  if (locked) c.filter = 'brightness(0.12) saturate(0)';
  drawSkin(c, s, w / 2, w / 2, r, t * 0.8, 0, 12, 0, false, t, locked ? undefined : Math.sin(t * 0.7) * 0.9);
  c.filter = 'none';
  if (locked) {
    c.fillStyle = 'rgba(255,200,200,0.55)';
    c.font = `700 ${Math.round(w * 0.16)}px "Segoe UI", system-ui, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('?', w / 2, w / 2);
  }
}

function renderMenu(t) {
  cam.x = t * 25; cam.y = Math.sin(t * 0.1) * 60;
  background(t);
  for (const m of menuCells) {
    const x = ((m.x + t * m.v) % (vw + 80)) - 40, y = (m.y % (vh + 80)) - 40;
    drawRbc(x, y + Math.sin(t + m.spin) * 10, m.r, m.spin + t * 0.3);
  }
  if (screen === 'menu') drawPreview($('menuPreview'), skin(), t, false);
  if (screen === 'strains') {
    document.querySelectorAll('[data-preview]').forEach((cv) => {
      const id = cv.dataset.preview;
      drawPreview(cv, SKIN_BY_ID[id], t, !Save.data.unlocked.includes(id));
    });
  }
}

function render(t) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!handle) { renderMenu(t); return; }
  updateHud(t);
  cam.x = hud[18]; cam.y = hud[19];
  background(t);
  const shake = screen === 'game' ? hud[22] : 0;
  const sx = (Math.random() - 0.5) * shake, sy = (Math.random() - 0.5) * shake;
  ctx.setTransform(dpr, 0, 0, dpr, (vw / 2 - cam.x + sx) * dpr, (vh / 2 - cam.y + sy) * dpr);

  const sk = skin(), spore = skinSpore(sk, t), glow = skinGlow(sk, t);
  dtRender = Math.min(0.1, t - lastRender || 0); lastRender = t;
  const n = ex.game_draw(handle, drawPtr, DRAW_CAP);
  const d = new Float32Array(mem.buffer, drawPtr, n);
  const left = cam.x - vw / 2 - 80, right = cam.x + vw / 2 + 80;
  const top = cam.y - vh / 2 - 80, bottom = cam.y + vh / 2 + 80;
  for (let i = 0; i < n; i += 8) {
    const k = d[i], x = d[i + 1], y = d[i + 2], r = d[i + 3];
    const a = d[i + 4], b = d[i + 5], c = d[i + 6], e = d[i + 7];
    if (x + r < left || x - r > right || y + r < top || y - r > bottom) {
      if (k !== 13 && k !== 15) continue;
    }
    switch (k) {
      case 1: {
        // Turn smoothly toward the mouse.
        const want = Math.atan2(mouseY - vh / 2 + cam.y - y, mouseX - vw / 2 + cam.x - x);
        let diff = want - face; diff -= Math.round(diff / 6.283) * 6.283;
        face += diff * Math.min(1, dtRender * 12);
        drawSkin(ctx, sk, x, y, r, a, b, c, e, false, t, face);
        break;
      }
      case 2: drawRbc(x, y, r, a); break;
      case 3: drawEnemy(x, y, r, a, b, c, e); break;
      case 8: {
        ctx.globalAlpha = 0.3;
        ctx.fillStyle = spore;
        ctx.beginPath(); ctx.arc(x - Math.cos(a) * r * 2, y - Math.sin(a) * r * 2, r * 1.3, 0, 6.283); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
        break;
      }
      case 9: drawY(x, y, r * 1.3, a, '#ffd84a'); break;
      case 10: {
        const pulse = 1 + Math.sin(t * 6 + x) * 0.1;
        const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r * pulse);
        g.addColorStop(0, '#ff8a8a'); g.addColorStop(0.4, '#d0101c'); g.addColorStop(1, '#5a0008');
        ctx.globalAlpha = a < 3 ? Math.max(0, a / 3) : 1;
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, r * pulse, 0, 6.283); ctx.fill();
        ctx.globalAlpha = 1;
        break;
      }
      case 11: drawSkin(ctx, sk, x, y, r, a * 2, 0, 0, 0, true, t); break;
      case 12: drawSkin(ctx, sk, x, y, r, t * 5 + x, 0, 0, b < 1.5 && Math.floor(b * 10) % 2 ? 1 : 0, true, t); break;
      case 13: {
        ctx.strokeStyle = PALETTE[b | 0] || '#fff';
        ctx.globalAlpha = a;
        ctx.lineWidth = 2 + 6 * a;
        ctx.beginPath(); ctx.arc(x, y, r * (1.15 - a * 0.6), 0, 6.283); ctx.stroke();
        ctx.globalAlpha = 1;
        break;
      }
      case 14: {
        ctx.globalAlpha = a;
        ctx.fillStyle = PALETTE[b | 0] || '#fff';
        ctx.beginPath(); ctx.arc(x, y, r * (0.4 + a * 0.6), 0, 6.283); ctx.fill();
        ctx.globalAlpha = 1;
        break;
      }
      case 15: {
        const g = ctx.createRadialGradient(x, y, r * 0.3, x, y, r);
        g.addColorStop(0, `rgba(${glow},0)`);
        g.addColorStop(0.85, `rgba(${glow},${0.10 + Math.sin(a * 4) * 0.04})`);
        g.addColorStop(1, `rgba(${glow},0.22)`);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
        break;
      }
    }
  }
  if (hud[28] === 1 && hud[0] !== 2 && screen === 'game') crosshair(mouseX - vw / 2 + cam.x, mouseY - vh / 2 + cam.y, t);
  // Vignette, plus a red pulse when the virus is hurt or low.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const low = hud[2] > 0 ? 1 - hud[1] / hud[2] : 0;
  const v = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.35, vw / 2, vh / 2, Math.hypot(vw, vh) / 1.7);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, `rgba(${low > 0.6 ? 120 : 0},0,0,${0.55 + (low > 0.6 ? 0.2 * Math.sin(t * 6) : 0)})`);
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, vw, vh);
}

resize();
applySound();
show('menu');
loadWasm().then(() => requestAnimationFrame(frame)).catch((err) => {
  document.querySelector('#menu .sub').textContent = 'Could not load the Blood module: ' + err;
});
