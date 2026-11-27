// Firebase web config of the allercard-hybrid project.
// A Firebase web apiKey is not a secret: it identifies the project, and
// App Check (below) is what blocks calls that do not come from this app.
// To run your own copy, replace these with your project values.
// Do not commit a debug token or a production secret to a public repository.

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyA05Nr3pBx05xPwkUR1s0-iZ9-erNmE-sQ',
  authDomain: 'allercard-hybrid.firebaseapp.com',
  projectId: 'allercard-hybrid',
  storageBucket: 'allercard-hybrid.firebasestorage.app',
  messagingSenderId: '852121867495',
  appId: '1:852121867495:web:fdead6a3343bdcb2e97e42',
};

// App Check is required by Firebase AI Logic (docs: "Firebase AI Logic requires App Check").
// reCAPTCHA Enterprise (Fraud Defense) site key, registered in App Check. A site key is public.
export const APP_CHECK_SITE_KEY = '6LffGDUuAAAAALBEARix6kBBCPFh_p-v1h4Nx9ZD';

// Local development only: set to true to use an App Check debug token
// (the token is printed in the browser console; register it in the console).
// The site key above is still needed, because the provider is created with it.
export const USE_APP_CHECK_DEBUG_TOKEN = false;
