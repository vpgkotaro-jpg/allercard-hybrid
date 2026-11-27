// Thin wrapper around Firebase AI Logic hybrid inference (Web SDK).
// The SDK is passed in (dependency injection) so tests can use a mock.
// API names are from firebase/ai 3.1.0 (bundled in firebase 13.4.0):
//   getAI, GoogleAIBackend, getGenerativeModel, InferenceMode,
//   model.initializeDeviceModel(onProgress), result.response.inferenceSource.
// Docs: https://firebase.google.com/docs/ai-logic/hybrid/web/get-started
//       https://firebase.google.com/docs/ai-logic/hybrid/web/configuration-options
//       https://firebase.google.com/docs/ai-logic/hybrid/web/generate-structured-output

import { EXTRACTION_SCHEMA, buildExtractionPrompt } from './logic.js';

export const MODES = Object.freeze({
  // Use the device model if it is ready; otherwise the cloud model.
  auto: 'PREFER_ON_DEVICE',
  // Never send the menu to the cloud: throws if the device model is not available.
  deviceOnly: 'ONLY_ON_DEVICE',
});

// Create a hybrid engine. `sdk` is the module namespace of firebase/ai.
export function createHybridEngine({ sdk, app, mode = 'auto' }) {
  const modeName = MODES[mode];
  if (!modeName) throw new Error(`unknown mode: ${mode}`);
  const ai = sdk.getAI(app, { backend: new sdk.GoogleAIBackend() });
  const model = sdk.getGenerativeModel(ai, {
    mode: sdk.InferenceMode[modeName],
    inCloudParams: {
      // Required once inCloudParams is given (the SDK throws AI/no-model otherwise).
      // This is the documented default cloud model for hybrid inference.
      model: 'gemini-3.5-flash-lite',
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: EXTRACTION_SCHEMA,
      },
    },
    onDeviceParams: {
      // Same shape as the documented example (configuration-options: languages ["en"]).
      // The docs do not show Japanese input or an image entry here; both are
      // checked on a real device (see README and 本人に出してほしいもの.md).
      createOptions: {
        expectedInputs: [
          { type: 'text', languages: ['en'] },
          { type: 'image' },
        ],
        expectedOutputs: [{ type: 'text', languages: ['en'] }],
      },
      promptOptions: {
        responseConstraint: EXTRACTION_SCHEMA,
      },
    },
  });

  return {
    mode,
    // Must run from a user action (button click), per the SDK docs.
    async prepareDevice(onProgress) {
      await model.initializeDeviceModel(onProgress);
    },
    // input: { menuText?: string, image?: { data: base64, mimeType: 'image/png'|'image/jpeg' } }
    async extract(input) {
      const prompt = buildExtractionPrompt();
      const menuText = input.menuText ? `\n\nMENU:\n${input.menuText}` : '';
      const parts = [prompt + menuText];
      if (input.image) {
        // Same part shape as the documented multimodal example (get-started, Step 7: type "inlineData").
        parts.push({
          type: 'inlineData',
          inlineData: { data: input.image.data, mimeType: input.image.mimeType },
        });
      }
      const result = await model.generateContent(parts);
      return {
        text: result.response.text(),
        // The SDK's InferenceSource values are lowercase ('on_device' / 'in_cloud');
        // the app works with 'ON_DEVICE' / 'IN_CLOUD'.
        inferenceSource: normalizeSource(result.response.inferenceSource),
      };
    },
  };
}

// 'on_device' -> 'ON_DEVICE', 'in_cloud' -> 'IN_CLOUD'; anything else is left as is.
export function normalizeSource(source) {
  return typeof source === 'string' ? source.toUpperCase() : source;
}

// Read a File/Blob as base64 without the data: prefix.
export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(file);
  });
}
