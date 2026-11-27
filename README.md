# AllerCard Hybrid

A static Chrome web app. It checks a restaurant menu for food allergens. The allergy list stays in the browser. The menu is read with Gemini Nano on the device through Firebase AI Logic hybrid inference, and falls back to the cloud model when the device model is not ready. The page shows which one ran.

Built for #BuildHybridAI 2026 (Firebase / Google).

Live demo: https://vpgkotaro-jpg.github.io/allercard-hybrid/ (Chrome on desktop)

## Run it

1. Put your Firebase project values in `firebase-config.js` (`FIREBASE_CONFIG`). Set `APP_CHECK_SITE_KEY` to your reCAPTCHA Enterprise (Fraud Defense) site key, and register it in App Check.
2. Serve the folder over HTTP (ES modules do not load from `file://`):
   ```
   python3 -m http.server 8080
   ```
3. Open `http://localhost:8080` in Chrome on desktop, version 139 or later.

Without a Firebase configuration, the page still works: use "Check by hand".

## On-device model (Chrome)

- Enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, then restart Chrome.
- Check the state in DevTools with `await LanguageModel.availability();`.
- Click "Prepare on-device model" once. The model download can take several minutes.

## Checked on a real device

Chrome 157 on macOS 15.5 (Apple silicon), November 27, 2026, while the on-device model was still downloading:

- Auto: the cloud model checked a Japanese menu and found egg and wheat. The result said "Checked in the cloud".
- Device only: the app did not call the model, said the model was not ready, and sent nothing to the cloud.
- Check by hand and the staff card (Japanese / English, full screen) worked.

Not yet checked on a device:

- The on-device model itself ("Checked on this device"), with Japanese menu text and `expectedInputs: [{ type: 'text', languages: ['en'] }]` (the documented example form).
- The `{ type: 'image' }` entry in `expectedInputs` for photos.

## App Check (local development)

Firebase AI Logic requires App Check. For local work, set `USE_APP_CHECK_DEBUG_TOKEN = true` in `firebase-config.js`, copy the debug token printed in the console, and register it under App Check > Apps > Manage debug tokens in the Firebase console. Do not commit a debug token to a public repository.

## Tests

```
npm test
```

The tests use a mock of the Firebase AI SDK. They check how the hybrid engine is configured (`PREFER_ON_DEVICE` or `ONLY_ON_DEVICE`, structured output schema), that the allergy list is never sent to the model, and the matching rules.

## Files

- `index.html`, `style.css`, `app.js`: the page.
- `logic.js`: allergen list, matching and the card text (no network).
- `adapter.js`: the Firebase AI Logic hybrid engine (SDK passed in, so it can be tested).
- `firebase-config.js`: your Firebase values.
- `tests/`: unit tests.

## Limits

- The check is an estimate. Menus may not list every ingredient. Confirm with the staff before eating.
- The on-device model takes one turn at a time and no tools.
- Only the nine 特定原材料 are checked: えび, かに, 小麦, そば, 卵, 乳, 落花生, くるみ, カシューナッツ. Source: Consumer Affairs Agency notice of April 1, 2026 (令和8年4月1日事務連絡), https://www.caa.go.jp/policies/policy/food_labeling/food_sanitation/allergy/assets/food_labeling_cms204_260401_01.pdf . 特定原材料に準ずるもの (for example almond and pistachio) are not covered.
- Matching is done in the browser. Only the menu (text or photo) and a fixed instruction are sent to the model.

## License

MIT. See `LICENSE`.
