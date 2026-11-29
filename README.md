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

- Check the state in DevTools with `await LanguageModel.availability();`.
- Click "Prepare on-device model" once. The model download can take several minutes. Chrome needs at least 22 GB of free disk space to download it.
- On Chrome 158 (macOS) no flag was needed. On older versions you may need `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`.

## Checked on a real device

Chrome 157 on macOS 15.5 (Apple silicon), November 27, 2026, while the on-device model was still downloading:

- Auto: the cloud model checked a Japanese menu and found egg and wheat. The result said "Checked in the cloud".
- Device only: the app did not call the model, said the model was not ready, and sent nothing to the cloud.
- Check by hand and the staff card (Japanese / English, full screen) worked.

Chrome 158 on macOS (Apple silicon), November 29, 2026, after the on-device model finished downloading (`availability()` returned `available` for text and for text + image):

- Auto and Device only, Japanese menu text with egg and wheat: found egg and wheat, "Checked on this device". Japanese text with `languages: ['en']` gave no warning or error.
- Device only, a picture of the same menu text: found egg and wheat on the device, both as PNG (about 40 seconds) and as JPEG (about 20 seconds).
- Network blocked inside the page (fetch and XHR made to fail; not a real airplane-mode test): Auto still ran on the device and made no network request.
- A menu with none of the nine allergens: the on-device model did not answer clearly, so the app said it could not read the menu and asked the user to confirm with the staff.
- The on-device model is not deterministic. In one run it reported only wheat for a menu that says 卵 (egg). Because of this, the app also matches allergen words in the menu text in plain code (`scanMenuText` in `logic.js`). This can only add allergens to the result, never remove them. It does not help with photos.

## App Check (local development)

Firebase AI Logic requires App Check. For local work, set `USE_APP_CHECK_DEBUG_TOKEN = true` in `firebase-config.js`, copy the debug token printed in the console, and register it under App Check > Apps > Manage debug tokens in the Firebase console. Do not commit a debug token to a public repository.

## Tests

```
npm test
```

The tests use a mock of the Firebase AI SDK. They check how the hybrid engine is configured (`PREFER_ON_DEVICE` or `ONLY_ON_DEVICE`, structured output schema), that the allergy list is never sent to the model, the matching rules, and the word match on menu text.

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
- The word match on menu text uses a short fixed word list and simple substring matching, so it can flag words that only look like an allergen (for example 豆乳, soy milk, counts as milk).
- Matching is done in the browser. Only the menu (text or photo) and a fixed instruction are sent to the model.

## License

MIT. See `LICENSE`.
