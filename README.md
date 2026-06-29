# Page Scanner Web

A privacy-first, mobile-browser document scanner. Pages are captured from the device camera, processed locally, stored in IndexedDB, and exported as a PDF without uploading document data.

## Features

- Mobile-first rear-camera capture
- Local OpenCV.js worker for page edge detection
- Manual four-corner crop adjustment
- IndexedDB session recovery with Dexie
- Gallery reorder/delete flow
- Local PDF export with jsPDF
- GitHub Pages deployment workflow

## Development

```sh
npm install
npm run dev
```

The app is configured for GitHub Pages at `/page-scanner/`.

## Verification

```sh
npm test
npm run build
npm run test:e2e
```

Playwright browser binaries are required for `npm run test:e2e`.
