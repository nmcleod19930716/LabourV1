
# Labour Events Timer — PWA (iPad-friendly)

This is a **Progressive Web App** that runs offline and can be installed on your iPad home screen via Safari.

## Features
- One-tap logging for common labour events
- Edit/delete any event; add custom events
- Apgar reminders after logging Birth
- Offline storage (IndexedDB)
- Export CSV, Print / Save as PDF
- Install as an app (no App Store / Xcode needed)

## Quick Deploy (easiest from iPad)
### Option A — Netlify Drop (no account required)
1. Go to https://app.netlify.com/drop in Safari.
2. Upload the contents of this folder (or the ZIP).
3. Netlify gives you a live URL. Open it, then **Share → Add to Home Screen**.

### Option B — GitHub Pages
1. Create a new repo (public is fine).
2. Upload all files.
3. In repo settings → Pages → Source: Deploy from Branch → select `main` and root (`/`). 
4. Visit the Pages URL. Share → Add to Home Screen.

### Option C — Glitch/Replit
- Create a static site and upload these files.

## Local testing on iPad (Files app)
iOS Safari restricts service workers from `file://` URLs. Host it using the options above for proper offline install.

## Notes
- Data is kept locally in the browser storage on your device.
- If you uninstall the PWA or clear website data, the events will be removed.
