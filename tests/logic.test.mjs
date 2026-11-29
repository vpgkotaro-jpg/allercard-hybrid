import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLERGEN_IDS, EXTRACTION_SCHEMA, normalizeProfile, parseModelJson, toAllergenId, matchMenu, buildCard,
  describeSource, runExtraction, deviceOnlyNote, scanMenuText,
} from '../logic.js';

test('normalizeProfile keeps only known ids, unique, in official order', () => {
  assert.deepEqual(normalizeProfile(['wheat', 'egg', 'wheat', 'bogus']), ['egg', 'wheat']);
  assert.deepEqual(normalizeProfile(undefined), []);
});

test('parseModelJson accepts valid output; unknown entries go to uncertain, not dropped', () => {
  const r = parseModelJson('{"found":["egg","peanut","pizza"],"uncertain":["醤油ダレ"]}');
  assert.deepEqual(r.found, ['egg', 'peanut']);
  assert.deepEqual(r.uncertain, ['pizza', '醤油ダレ']);
  assert.equal(r.empty, false);
});

test('Japanese, English, plural and katakana spellings map to the same ids', () => {
  assert.equal(toAllergenId('卵'), 'egg');
  assert.equal(toAllergenId('たまご'), 'egg');
  assert.equal(toAllergenId('Egg'), 'egg');
  assert.equal(toAllergenId('eggs'), 'egg');
  assert.equal(toAllergenId('Wheat'), 'wheat');
  assert.equal(toAllergenId('小麦粉'), 'wheat');
  assert.equal(toAllergenId('ピーナッツ'), 'peanut');
  assert.equal(toAllergenId('Peanuts'), 'peanut');
  assert.equal(toAllergenId('カシューナッツ'), 'cashew');
  assert.equal(toAllergenId('えび（海老）'), 'shrimp');
  assert.equal(toAllergenId('ＥＧＧ'), 'egg');
  assert.equal(toAllergenId('egg '), 'egg');
});

test('values outside the nine ids (and ambiguous ones) are not mapped', () => {
  assert.equal(toAllergenId('soy'), null);
  assert.equal(toAllergenId('アーモンド'), null);
  assert.equal(toAllergenId('ピスタチオ'), null);
  assert.equal(toAllergenId('flour'), null);
});

test('model output in other spellings still reports the allergens (safety)', () => {
  const r = parseModelJson('{"found":["卵","Wheat","ピーナッツ","soy"],"uncertain":[]}');
  assert.deepEqual(r.found, ['egg', 'wheat', 'peanut']);
  assert.deepEqual(r.uncertain, ['soy']);
  const m = matchMenu(['egg'], r.found, r.uncertain);
  assert.equal(m.status, 'conflict');
});

test('a result with only unmapped words is "check", never "not-detected"', () => {
  const r = parseModelJson('{"found":["soy"],"uncertain":[]}');
  assert.deepEqual(r.found, []);
  assert.equal(matchMenu(['egg'], r.found, r.uncertain, r.empty).status, 'check');
});

test('an empty model answer means the menu was not read, not "nothing detected"', () => {
  const r = parseModelJson('{"found":[],"uncertain":[]}');
  assert.equal(r.empty, true);
  assert.equal(matchMenu(['egg'], r.found, r.uncertain, r.empty).status, 'unreadable');
});

test('parseModelJson rejects non-JSON and wrong shapes', () => {
  assert.throws(() => parseModelJson('not json'), /JSON/);
  assert.throws(() => parseModelJson('{"found":"egg"}'), /shape/);
  assert.throws(() => parseModelJson('null'), /shape/);
});

test('matchMenu reports conflicts only for allergens in the profile', () => {
  const m = matchMenu(['egg', 'wheat'], ['wheat', 'shrimp'], []);
  assert.equal(m.status, 'conflict');
  assert.deepEqual(m.conflicts, ['wheat']);
});

test('matchMenu never says safe: no detection is "not-detected" and uncertain text needs a check', () => {
  assert.equal(matchMenu(['egg'], [], []).status, 'not-detected');
  assert.equal(matchMenu(['egg'], ['milk'], ['醤油ダレ']).status, 'check');
  assert.equal(matchMenu(['egg'], [], []).conflicts.length, 0);
});

test('buildCard lists only the user profile, in both languages, identically for the same profile', () => {
  const ja = buildCard(['wheat', 'egg'], 'ja');
  const en = buildCard(['egg', 'wheat'], 'en');
  assert.match(ja, /卵、小麦/);
  assert.match(en, /egg, wheat/);
  assert.equal(buildCard(['egg', 'wheat'], 'ja'), ja);
  assert.doesNotMatch(ja, /えび|そば/);
});

test('buildCard with empty profile asks the user to set it', () => {
  assert.match(buildCard([], 'ja'), /未設定/);
  assert.match(buildCard([], 'en'), /No allergies are set/);
});

test('describeSource labels both paths and the unknown case', () => {
  assert.match(describeSource('ON_DEVICE'), /on this device/);
  assert.match(describeSource('IN_CLOUD'), /Your allergy list was not sent/);
  assert.match(describeSource(undefined), /unknown/);
});

test('runExtraction passes the source through and parses the model text', async () => {
  const engine = { extract: async () => ({ text: '{"found":["egg"],"uncertain":[]}', inferenceSource: 'ON_DEVICE' }) };
  const r = await runExtraction(engine, { menuText: 'たまご焼き' });
  assert.deepEqual(r, { found: ['egg'], uncertain: [], empty: false, source: 'ON_DEVICE' });
});

test('the schema constrains found to the nine ids', () => {
  assert.deepEqual(EXTRACTION_SCHEMA.properties.found.items.enum, ALLERGEN_IDS);
});

test('ALLERGEN_IDS has nine entries (特定原材料 list used in the app)', () => {
  assert.equal(ALLERGEN_IDS.length, 9);
});

test('deviceOnlyNote explains each Chrome state without suggesting a cloud fallback', () => {
  assert.match(deviceOnlyNote('unavailable'), /not available in this Chrome.*Nothing was sent to the cloud/);
  assert.match(deviceOnlyNote('downloadable'), /Prepare on-device model/);
  assert.match(deviceOnlyNote('downloadable'), /Nothing was sent to the cloud/);
  assert.match(deviceOnlyNote('downloading'), /still downloading.*Nothing was sent to the cloud/);
  assert.match(deviceOnlyNote('unknown'), /Nothing was sent to the cloud/);
});

test('describeSource no longer claims the menu was sent nowhere', () => {
  assert.doesNotMatch(describeSource('ON_DEVICE'), /anywhere/);
  assert.match(describeSource('ON_DEVICE'), /not sent to the cloud/);
});

test('scanMenuText finds allergen words written in the menu text (Japanese and English)', () => {
  // The menu the on-device model once read as "wheat" only.
  assert.deepEqual(scanMenuText('鶏の唐揚げ定食（衣に小麦粉・卵を使用）、ざるそば、チーズケーキ'),
    ['egg', 'milk', 'wheat', 'buckwheat']);
  assert.deepEqual(scanMenuText('Chicken karaage with soy glaze (wheat, egg), white fish meunière with butter sauce, rice'),
    ['egg', 'milk', 'wheat']);
  assert.deepEqual(scanMenuText('ＥＧＧ　サンド'), ['egg']); // full-width letters
});

test('scanMenuText returns nothing for a menu without the listed words, or for no text', () => {
  assert.deepEqual(scanMenuText('焼き鮭定食（白ごはん、わかめの酢の物）、グリーンサラダ（レタス・トマト・オリーブオイル）'), []);
  assert.deepEqual(scanMenuText(''), []);
  assert.deepEqual(scanMenuText(undefined), []);
});

test('a word match turns a model miss into a conflict', () => {
  const model = ['wheat']; // the model missed egg
  const kw = scanMenuText('衣に小麦粉・卵を使用').filter((id) => !model.includes(id));
  const m = matchMenu(['egg'], [...model, ...kw], [], false);
  assert.equal(m.status, 'conflict');
  assert.deepEqual(m.conflicts, ['egg']);
});

test('a word match on another allergen does not turn an empty model answer into "no match"', () => {
  // Profile egg, menu mentions only wheat, model gave an empty answer.
  const kw = scanMenuText('小麦のパン');
  assert.deepEqual(kw, ['wheat']);
  assert.equal(matchMenu(['egg'], kw, [], true).status, 'unreadable');
  // A word match on the user's own allergen still wins over "unreadable".
  assert.equal(matchMenu(['wheat'], kw, [], true).status, 'conflict');
});
