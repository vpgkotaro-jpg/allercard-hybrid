import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHybridEngine } from '../adapter.js';
import { EXTRACTION_SCHEMA } from '../logic.js';

// A stand-in for the firebase/ai module namespace. It records every call so the
// test can check the same calls the real SDK receives (names from firebase/ai 3.1.0).
function makeSdk({ inferenceSource = 'on_device', text = '{"found":["egg"],"uncertain":[]}' } = {}) {
  const calls = { getAI: null, getGenerativeModel: null, initializeDeviceModel: 0, generateContent: null };
  const sdk = {
    InferenceMode: {
      PREFER_ON_DEVICE: 'prefer_on_device',
      ONLY_ON_DEVICE: 'only_on_device',
      PREFER_IN_CLOUD: 'prefer_in_cloud',
      ONLY_IN_CLOUD: 'only_in_cloud',
    },
    GoogleAIBackend: class { },
    getAI(app, options) { calls.getAI = { app, options }; return { fake: 'ai' }; },
    getGenerativeModel(ai, params) {
      calls.getGenerativeModel = { ai, params };
      return {
        async initializeDeviceModel(cb) { calls.initializeDeviceModel += 1; cb && cb(0.5); },
        async generateContent(parts) {
          calls.generateContent = parts;
          return { response: { text: () => text, inferenceSource } };
        },
      };
    },
  };
  return { sdk, calls };
}

test('auto mode uses PREFER_ON_DEVICE with cloud and device configs, and the shared schema', () => {
  const { sdk, calls } = makeSdk();
  createHybridEngine({ sdk, app: { name: 'app' }, mode: 'auto' });
  assert.equal(calls.getAI.app.name, 'app');
  assert.ok(calls.getAI.options.backend instanceof sdk.GoogleAIBackend);
  const p = calls.getGenerativeModel.params;
  assert.equal(p.mode, 'prefer_on_device');
  assert.equal(p.inCloudParams.model, 'gemini-3.5-flash-lite');
  assert.equal(p.inCloudParams.generationConfig.responseMimeType, 'application/json');
  assert.deepEqual(p.inCloudParams.generationConfig.responseSchema, EXTRACTION_SCHEMA);
  assert.deepEqual(p.onDeviceParams.promptOptions.responseConstraint, EXTRACTION_SCHEMA);
  assert.deepEqual(p.onDeviceParams.createOptions.expectedInputs.map((x) => x.type), ['text', 'image']);
});

test('device-only mode maps to ONLY_ON_DEVICE', () => {
  const { sdk, calls } = makeSdk();
  createHybridEngine({ sdk, app: {}, mode: 'deviceOnly' });
  assert.equal(calls.getGenerativeModel.params.mode, 'only_on_device');
});

test('unknown mode is rejected', () => {
  const { sdk } = makeSdk();
  assert.throws(() => createHybridEngine({ sdk, app: {}, mode: 'cloudOnly' }), /unknown mode/);
});

test('prepareDevice calls initializeDeviceModel and reports progress', async () => {
  const { sdk, calls } = makeSdk();
  const engine = createHybridEngine({ sdk, app: {}, mode: 'auto' });
  const seen = [];
  await engine.prepareDevice((p) => seen.push(p));
  assert.equal(calls.initializeDeviceModel, 1);
  assert.deepEqual(seen, [0.5]);
});

test('extract sends the prompt and the image as an inlineData part, and returns inferenceSource', async () => {
  // The real SDK returns InferenceSource.IN_CLOUD, which is the string 'in_cloud'.
  const { sdk, calls } = makeSdk({ inferenceSource: 'in_cloud' });
  const engine = createHybridEngine({ sdk, app: {}, mode: 'auto' });
  const out = await engine.extract({ menuText: '卵焼き', image: { data: 'QUJD', mimeType: 'image/png' } });
  assert.equal(out.inferenceSource, 'IN_CLOUD');
  assert.match(out.text, /found/);
  const [prompt, image] = calls.generateContent;
  assert.match(prompt, /MENU:\n卵焼き/);
  assert.deepEqual(image, { type: 'inlineData', inlineData: { data: 'QUJD', mimeType: 'image/png' } });
});

test('extract without an image sends only the text prompt', async () => {
  const { sdk, calls } = makeSdk();
  const engine = createHybridEngine({ sdk, app: {}, mode: 'auto' });
  await engine.extract({ menuText: 'ごはん' });
  assert.equal(calls.generateContent.length, 1);
});

test('the allergy profile is never part of what the engine receives', async () => {
  const { sdk, calls } = makeSdk();
  const engine = createHybridEngine({ sdk, app: {}, mode: 'auto' });
  await engine.extract({ menuText: 'サラダ' });
  const sent = JSON.stringify(calls.generateContent);
  assert.doesNotMatch(sent, /allercard-hybrid\.profile|あなた|my allerg/i);
});
