# Aetheris — AI Hand Tracking Visual Effects Studio

**Aetheris** is a real-time interactive visual effects studio controlled entirely by your hands through your webcam. Raise one or two hands in front of your camera to drive a 3D radiographic X-Ray skeleton and fluid 60 FPS particle effects with zero controllers or wearables.

---

## What It Does

- **Real-Time 21-Landmark Hand Tracking**: Uses MediaPipe Hand Landmarker in your browser to track up to **two hands simultaneously** with adaptive One-Euro smoothing and brief occlusion recovery.
- **3D X-Ray Vision Mode (Featured)**: Transforms your hands into translucent, anatomically sculpted 3D skeletal hands rendered with Three.js/WebGL custom radiographic Fresnel shaders—complete with finger phalanges, knuckles, metacarpals, wrist carpals, forearm bones, a glowing dermal outline, a sweeping blue scanner beam, and 5–10 second 3D ghost pose trails.
- **8 Fluid Particle & Ribbon Presets**: Switch seamlessly between **X-Ray Vision**, **Galaxy**, **Neon Flow**, **Fire Energy**, **Magic Dust**, **Aurora**, **Liquid Light**, **Plasma**, and **Rainbow**.
- **AI Studio Tools**:
  - **Mood Director** (`gemini-3.1-flash-lite`): Describe any atmosphere in plain English (e.g., *"slow bioluminescent deep-sea ribbons"*) to automatically tune the preset, particle physics, and background.
  - **Video Insights** (`gemini-4-hydrogen`): Record a 6-second clip straight from the canvas (or upload a video) to analyze motion dynamics, timestamps, and visual composition.

---

## How to Use It

1. **Launch & Allow Camera Access**: Open the app and click **Start Experience**. When prompted by your browser, allow webcam access. *(Video frames for hand tracking are processed locally on your device.)*
2. **Raise Your Hands**: Step back slightly so your hands are clearly visible in good lighting. You can toggle the corner **Camera Feed** preview on or off at any time.
3. **Switch Presets**: Use the bottom dock to jump between **X-Ray Vision** and the 8 particle presets.
4. **Customize Live**: Open **Settings** (top-right) to tune:
   - **Particle & Trail Physics**: Trail Duration (`2–10s`), Particle Size, Particle Density, Emission Rate, Glow Intensity, and Animation Speed.
   - **Hand Tracking Calibration**: 1-Hand / 2-Hand Mode, Movement Sensitivity, Tracking Smoothing, Detection Confidence, Hand Skeleton overlay, and Webcam Preview visibility.
   - **Canvas Background**: Curated dark space swatches or any custom hex color.
5. **Studio Controls**: Use the top-right toolbar to **Record** a 6-second clip, open **AI Studio**, **Pause/Resume**, **Clear** active trails, or enter **Fullscreen**.

---

## Hand Gestures & Interactions

| Gesture | Standard Particle Modes | X-Ray Vision Mode |
| :--- | :--- | :--- |
| **Open Palm** | Radial particle explosion + shockwave ring | Full skeletal clarity + brief radiographic flash |
| **Closed Fist** | Gravitational vortex pulls particles inward | Compresses energy into a 3D glowing sphere + particle explosion |
| **Thumb & Index Pinch** | Concentrated orbiting energy orb | Concentrated 3D plasma point between fingertips |
| **Peace Sign** | Twin helical light ribbons from index & middle fingers | Synchronized dual fingertip streams |
| **Fast Sweep** | High-velocity kinetic streaks | Dense multi-silhouette 3D skeletal ghost trails |
| **Fingers Spreading Apart** | Finger stream widening | Radiating energy wave from palm and fingertips |
| **Two Hands Together** | Particle convergence & plasma bridge | Large combined 3D X-Ray energy field |
| **Two Hands Apart** | Expanding harmonic wave ring | Wide radial wave expansion |

---

## Running Locally

### Prerequisites
- **Node.js 22+**
- A webcam and a modern browser with WebGL support (Chrome, Edge, Firefox, or Safari)
- A `GEMINI_API_KEY` environment variable *(optional, only required for the AI Studio Mood Director and Video Insights features)*

### Setup

```bash
npm install
```

Create a `.env` file based on `.env.example` if you want to enable the AI Studio endpoints:

```env
GEMINI_API_KEY="your_gemini_api_key"
```

Start the development server on `http://localhost:3000`:

```bash
npm run dev
```

Build and run for production:

```bash
npm run build
npm start
```

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Hand Tracking**: `@mediapipe/tasks-vision` (`HandLandmarker`) + One-Euro adaptive filtering
- **Graphics**: Three.js / WebGL (`EffectComposer`, `UnrealBloomPass`, custom GLSL radiographic shaders) + 60 FPS HTML5 Canvas particle & Bezier ribbon engine
- **Backend & AI**: Express, `@google/genai` (`gemini-3.1-flash-lite` and `gemini-4-hydrogen`)
