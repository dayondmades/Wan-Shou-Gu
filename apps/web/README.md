# Character viewer

A small Three.js page to test exported characters in the browser.

## Run
```
cd apps/web
npm install
npm run dev
```
Open the printed address (usually http://localhost:5173).

## Use
- The viewer loads `public/models/elder-shiba.glb` (change `MODEL_URL` in `src/main.js` for other models).
- Pick an animation from the dropdown; shape keys appear as sliders.
- The panel shows fps, triangle count, mesh, material and clip counts.
- Check the brief's targets: 15,000 triangles or fewer, GLB under 3 MB, 60 fps on desktop, 30 fps or better on a mid-range phone.

The Draco decoder loads from gstatic.com, so the first load needs internet.
