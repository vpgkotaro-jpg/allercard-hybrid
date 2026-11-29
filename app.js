import { FIREBASE_CONFIG, APP_CHECK_SITE_KEY, USE_APP_CHECK_DEBUG_TOKEN } from './firebase-config.js';
import {
  ALLERGENS, normalizeProfile, matchMenu, buildCard, describeSource, runExtraction, labelEn, deviceOnlyNote, scanMenuText,
} from './logic.js';
import { createHybridEngine, fileToBase64 } from './adapter.js';

// Pinned Firebase Web SDK (13.4.0 bundles firebase/ai 3.1.0).
const FB = 'https://www.gstatic.com/firebasejs/13.4.0/';
const PROFILE_KEY = 'allercard-hybrid.profile';

const $ = (id) => document.getElementById(id);
const els = {
  stFirebase: $('st-firebase'),
  stDevice: $('st-device'),
  stSource: $('st-source'),
  configReason: $('config-reason'),
  profile: $('profile'),
  manualChips: $('manual-chips'),
  menuText: $('menu-text'),
  menuImage: $('menu-image'),
  btnPrepare: $('btn-prepare'),
  btnCheck: $('btn-check'),
  btnManual: $('btn-manual'),
  btnFull: $('btn-full'),
  progress: $('prepare-progress'),
  result: $('result'),
  manualResult: $('manual-result'),
  card: $('card'),
  cardText: $('card-text'),
};

const state = {
  engines: {},          // mode -> engine (created lazily, only after Firebase is set up)
  firebaseOk: false,
  deviceAi: typeof globalThis.LanguageModel !== 'undefined',
  reasons: [],
};

// ---------- profile (kept in this browser only) ----------
function loadProfile() {
  try {
    return normalizeProfile(JSON.parse(localStorage.getItem(PROFILE_KEY) || '[]'));
  } catch {
    return [];
  }
}
function saveProfile(ids) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(ids));
  } catch {
    // Storage can be blocked (for example in a private window). The list still works for this page view.
  }
}
function currentProfile() {
  return normalizeProfile([...els.profile.querySelectorAll('input:checked')].map((i) => i.value));
}

function renderChips(container, name, selected) {
  container.textContent = '';
  for (const a of ALLERGENS) {
    const lab = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.name = name;
    cb.value = a.id;
    cb.checked = selected.includes(a.id);
    lab.append(cb, document.createTextNode(`${a.en} (${a.ja})`));
    container.append(lab);
  }
}

// ---------- status ----------
function setSource(source) {
  els.stSource.className = 'badge';
  if (source === 'ON_DEVICE') {
    els.stSource.classList.add('badge-device');
    els.stSource.textContent = 'on device';
  } else if (source === 'IN_CLOUD') {
    els.stSource.classList.add('badge-cloud');
    els.stSource.textContent = 'cloud (fallback)';
  } else {
    els.stSource.classList.add('badge-none');
    els.stSource.textContent = source ? 'unknown' : 'none yet';
  }
}

function showReasons() {
  els.configReason.hidden = state.reasons.length === 0;
  els.configReason.textContent = state.reasons.join(' ');
}

function refreshButtons() {
  els.btnPrepare.disabled = !(state.firebaseOk && state.deviceAi);
}

// Chrome's Prompt API state, or 'unavailable' when the API is missing.
async function deviceAvailability() {
  if (!state.deviceAi) return 'unavailable';
  try {
    return await globalThis.LanguageModel.availability();
  } catch {
    return 'unknown';
  }
}

// Chrome reports the Prompt API state; this shows whether the flag and the model are ready.
async function checkDeviceAvailability() {
  if (!state.deviceAi) return;
  const labels = {
    available: 'available in this Chrome',
    downloadable: 'model download needed (click "Prepare on-device model")',
    downloading: 'model downloading',
    unavailable: 'unavailable (check the Chrome flag and model)',
  };
  try {
    const status = await globalThis.LanguageModel.availability();
    els.stDevice.textContent = labels[status] || `status: ${status}`;
  } catch (err) {
    els.stDevice.textContent = `could not check (${err.message})`;
  }
}

// ---------- Firebase setup (optional: the page works without it) ----------
function configLooksReal() {
  const c = FIREBASE_CONFIG;
  return [c.apiKey, c.projectId, c.appId].every((v) => v && !String(v).startsWith('YOUR_'));
}

async function setupFirebase() {
  if (!configLooksReal()) {
    state.reasons.push('Firebase is not configured yet: set your project values in firebase-config.js (FIREBASE_CONFIG). The manual check still works.');
    els.stFirebase.textContent = 'not configured';
    return;
  }
  if (!APP_CHECK_SITE_KEY && !USE_APP_CHECK_DEBUG_TOKEN) {
    state.reasons.push('App Check site key is missing. Firebase AI Logic requires App Check.');
  }
  try {
    const [{ initializeApp }, sdk, appCheck] = await Promise.all([
      import(`${FB}firebase-app.js`),
      import(`${FB}firebase-ai.js`),
      import(`${FB}firebase-app-check.js`),
    ]);
    const app = initializeApp(FIREBASE_CONFIG);
    if (USE_APP_CHECK_DEBUG_TOKEN) self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    if (APP_CHECK_SITE_KEY || USE_APP_CHECK_DEBUG_TOKEN) {
      appCheck.initializeAppCheck(app, {
        provider: new appCheck.ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY),
        isTokenAutoRefreshEnabled: true,
      });
    }
    state.app = app;
    state.sdk = sdk;
    state.firebaseOk = true;
    els.stFirebase.textContent = 'connected';
  } catch (err) {
    state.reasons.push(`The Firebase SDK could not be loaded (${err.message}).`);
    els.stFirebase.textContent = 'failed to load';
  }
}

function engineFor(mode) {
  if (!state.firebaseOk) return null;
  if (!state.engines[mode]) {
    state.engines[mode] = createHybridEngine({ sdk: state.sdk, app: state.app, mode });
  }
  return state.engines[mode];
}

function selectedMode() {
  return document.querySelector('input[name="mode"]:checked').value;
}

// ---------- results ----------
function showResult(kind, title, lines, source) {
  els.result.hidden = false;
  els.result.className = `result ${kind}`;
  els.result.textContent = '';
  const h = document.createElement('p');
  h.textContent = title;
  h.style.fontWeight = '700';
  els.result.append(h);
  for (const line of lines) {
    const p = document.createElement('p');
    p.textContent = line;
    els.result.append(p);
  }
  if (source !== undefined) {
    const s = document.createElement('p');
    s.className = 'src';
    s.textContent = describeSource(source);
    els.result.append(s);
  }
}

function renderMatch(match, source, keywordIds = []) {
  const extra = match.uncertain.length ? [`Unclear wording: ${match.uncertain.join(', ')}`] : [];
  const kwHits = keywordIds.filter((id) => match.conflicts.includes(id));
  if (kwHits.length) {
    extra.push(`Found by word match in the menu text (the model did not report it): ${kwHits.map(labelEn).join(', ')}`);
  }
  if (match.status === 'conflict') {
    showResult('conflict', 'May contain your allergens', [
      `Found: ${match.conflicts.map(labelEn).join(', ')}`,
      ...extra,
      'Please confirm with the staff before eating.',
    ], source);
  } else if (match.status === 'unreadable') {
    showResult('check', 'Could not read the menu (please confirm)', [
      'The model returned no readable result for this text or photo.',
      'Please check the menu with the staff.',
    ], source);
  } else if (match.status === 'check') {
    showResult('check', 'Please confirm with the staff', [
      'Some of the menu wording could not be judged.',
      ...extra,
    ], source);
  } else {
    showResult('neutral', 'No match in the text we could read', [
      'This is not a guarantee of safety.',
      'Check the menu and any label with the staff before you eat.',
    ], source);
  }
}

// ---------- actions ----------
async function onPrepare() {
  const engine = engineFor(selectedMode() === 'deviceOnly' ? 'deviceOnly' : 'auto');
  if (!engine) return;
  els.btnPrepare.disabled = true;
  els.progress.textContent = 'Preparing the on-device model...';
  try {
    // Called from this click, as the SDK requires.
    await engine.prepareDevice((p) => {
      els.progress.textContent = `Downloading the on-device model: ${Math.round(p * 100)}%`;
    });
    els.progress.textContent = 'The on-device model is ready.';
    await checkDeviceAvailability();
  } catch (err) {
    els.progress.textContent = `The on-device model is not ready (${err.message}). The cloud model can still check the menu in Auto mode.`;
  } finally {
    els.btnPrepare.disabled = false;
  }
}

async function onCheck() {
  const profile = currentProfile();
  if (profile.length === 0) {
    showResult('error', 'Select your allergens first (section 1)', []);
    return;
  }
  const menuText = els.menuText.value.trim();
  const file = els.menuImage.files && els.menuImage.files[0];
  if (!menuText && !file) {
    showResult('error', 'Paste the menu text or choose a menu photo', []);
    return;
  }
  const engine = engineFor(selectedMode());
  if (!engine) {
    showResult('error', 'The AI check is not available yet', [
      state.reasons.join(' ') || 'Check the Firebase settings.',
      'Use "Check by hand" below for a manual check.',
    ]);
    return;
  }
  if (file && !['image/png', 'image/jpeg'].includes(file.type)) {
    showResult('error', 'The photo must be PNG or JPEG', []);
    return;
  }
  const deviceOnly = selectedMode() === 'deviceOnly';
  if (deviceOnly) {
    // Device only never falls back to the cloud. Check the state before calling,
    // and run only when the model is ready (otherwise the SDK request waits for a download).
    const avail = await deviceAvailability();
    if (avail !== 'available') {
      showResult('error', 'Device only: the check did not run', [deviceOnlyNote(avail)]);
      return;
    }
  }
  els.btnCheck.disabled = true;
  els.result.hidden = false;
  els.result.className = 'result';
  els.result.textContent = 'Checking...';
  try {
    const input = { menuText: menuText || undefined };
    if (file) input.image = { data: await fileToBase64(file), mimeType: file.type };
    const out = await runExtraction(engine, input);
    setSource(out.source);
    // Words written in the menu text are also matched in plain code, so an
    // allergen the model missed is still reported (see scanMenuText).
    const keywordIds = scanMenuText(menuText).filter((id) => !out.found.includes(id));
    const found = [...out.found, ...keywordIds];
    // Pass out.empty unchanged: a word match on someone else's allergen must not turn
    // "could not read" into "no match". matchMenu checks conflicts first, so a word
    // match on the user's own allergen is still reported.
    const match = matchMenu(profile, found, out.uncertain, out.empty);
    renderMatch(match, out.source, keywordIds);
  } catch (err) {
    setSource(null);
    if (deviceOnly) {
      showResult('error', 'Device only: the check did not run', [
        deviceOnlyNote(await deviceAvailability()),
        `SDK message: ${err.message}`,
        'Use "Check by hand" below for a manual check.',
      ]);
    } else {
      showResult('error', 'The check could not be completed', [
        `Reason: ${err.message}`,
        'Use "Check by hand" below for a manual check.',
      ]);
    }
  } finally {
    els.btnCheck.disabled = false;
  }
}

function onManual() {
  const picked = [...els.manualChips.querySelectorAll('input:checked')].map((i) => i.value);
  const profile = currentProfile();
  const hit = normalizeProfile(picked).filter((id) => profile.includes(id));
  if (profile.length === 0) {
    els.manualResult.textContent = 'Select your allergens first (section 1).';
  } else if (hit.length > 0) {
    els.manualResult.textContent = `May contain your allergens: ${hit.map(labelEn).join(', ')}. Please confirm with the staff.`;
  } else {
    els.manualResult.textContent = 'None of the ingredients you ticked match your list. This is a helper for your own check, not a guarantee of safety. Ask the staff about anything you did not check.';
  }
}

function renderCard() {
  const lang = document.querySelector('input[name="lang"]:checked').value;
  els.cardText.textContent = buildCard(currentProfile(), lang);
}

// ---------- init ----------
async function init() {
  const saved = loadProfile();
  renderChips(els.profile, 'profile', saved);
  renderChips(els.manualChips, 'manual', []);
  els.profile.addEventListener('change', () => {
    saveProfile(currentProfile());
    renderCard();
  });
  document.querySelectorAll('input[name="lang"]').forEach((r) => r.addEventListener('change', renderCard));
  els.btnCheck.addEventListener('click', onCheck);
  els.btnPrepare.addEventListener('click', onPrepare);
  els.btnManual.addEventListener('click', onManual);
  els.btnFull.addEventListener('click', () => els.card.classList.toggle('fullscreen'));

  if (!state.deviceAi) {
    state.reasons.push('This browser has no on-device AI (Chrome Prompt API). Use Chrome 139 or later on desktop. The cloud model can still be used when Firebase is configured.');
    els.stDevice.textContent = 'not supported in this browser';
  }

  await setupFirebase();
  await checkDeviceAvailability();
  showReasons();
  refreshButtons();
  renderCard();
}

init();
