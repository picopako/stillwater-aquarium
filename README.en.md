# Stillwater Aquarium for PicoPako

[简体中文](README.md) · [Open the aquarium](https://picopako.github.io/stillwater-aquarium/) · [Original project](https://github.com/Candela683/stillwater-aquarium)

A PICO Space Pro adaptation of [Candela683](https://github.com/Candela683)'s Stillwater Aquarium. It keeps the original schooling fish, procedural plants, rippling water, aquascape, and orbit view. The same aquarium also renders in native stereoscopic WebXR.

![Actual desktop screenshot of Stillwater Aquarium in balanced mode](docs/preview.webp)

[Headset checklist](PICO.md) · This preview is from a desktop browser, not a headset.

## Visit the aquarium

- **Window or desktop:** Drag to orbit, scroll or pinch to zoom, and tap the tank to scatter the fish and send out ripples. Detailed Optics optionally enables the original, more demanding ray-traced water and glass.
- **PICO Full Space:** Open the HTTPS page in a WebXR headset browser and enter Full Space. Point at the tank or exit plaque and pinch; runtime-provided pointing is also accepted where available. A pinch fires once until released. Open your hand after tracking recovers. The controller trigger is a fallback when there is no usable gesture input. To exit hands-free, aim your head at the plaque for about 1.4 seconds, or use the system menu. Head aim is not eye tracking.
- **No immersive WebXR:** Continue in the window. The page shows startup and graphics errors, and offers English and Simplified Chinese.

The immersive mode uses lighter water and glass shaders with separate highlights for each eye, 24 visible fish, fewer substrate instances, and less frequent plant updates. Both eyes draw the same simulation, updated once per frame. Window quality is restored when the session ends. Real PICO hardware, frame rate, and pinch behavior across firmware releases have not been verified.

## Develop and deploy

Requires Node.js 22.12 or later.

```bash
npm ci
npm test
npm run dev
npm run build
```

Open the localhost URL printed by the dev server. Publish `dist/` to GitHub Pages; the build uses relative paths and can run under the repository's subpath. For the included deployment workflow, select GitHub Actions as the Pages source first.

**Hands first:** aim and pinch once to ripple the glass. An optional browser system-aim ray can be confirmed by a pinch; otherwise the hand ray aims. Holding a pinch or reacquiring a closed hand does not repeat it. A browser-managed pinch can work without joint data; a tracked controller is a fallback when no hand is tracked. Hold your aim on the exit plaque to leave hands-free. An available system ray does not prove eye-tracking access; the hands-free exit uses head direction when no system ray is available.

## Credits and licenses

Thank you to [Candela683](https://github.com/Candela683), creator of the [original Stillwater Aquarium](https://github.com/Candela683/stillwater-aquarium). This version adapts upstream revision `f2dcf01`. Code is [MIT](LICENSE) with the original copyright retained. Thanks to [Evan Wallace for WebGL Water](https://madebyevan.com/webgl-water/) (MIT); [AeroPlankton for Neon Tetra Automated Swimming Rig](https://sketchfab.com/3d-models/neon-tetra-automated-swimming-rig-22cddb626d9f417e9baec7894e86cb73) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), normalized geometry and adjusted animation/materials); and [Jenelle van Heerden / Poly Haven for Rock 07](https://polyhaven.com/a/rock_07) ([CC0](https://polyhaven.com/license), simplified geometry and adjusted scale/tint). See the [third-party notices](THIRD_PARTY_NOTICES.md).
