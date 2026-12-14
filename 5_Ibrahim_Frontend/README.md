# Age & Emotion Detector: Frontend & 3D Avatar

React + Vite frontend for the **Age & Emotion Detector** NLP university project.
The user enters text. The backend models predict the writer's **age group** and the **emotion** in the text, and an interactive **3D avatar** shows the matching facial expression.

Frontend & 3D: **Ibrahim** · Backend (FastAPI): **Menna** · Team lead: **Ahmed**

![Desktop result](docs/screenshots/desktop-result.png)

| Happy · Sad · Angry · Neutral · Fear |
|---|
| ![Expressions](docs/screenshots/expressions.png) |

---

## 1. Quick start

Requirements: **Node.js 18+** (20 or 22 recommended).

```bash
npm install
cp .env.example .env        # Windows (PowerShell): copy .env.example .env
npm run dev                 # open http://localhost:5173
```

`.env.example` starts in **demo mode** (`VITE_USE_MOCK_API=true`), so the interface works without the backend.
To use Menna's real backend, set `VITE_USE_MOCK_API=false` (see section 4).

| Command | What it does |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Lint with oxlint |

> Restart `npm run dev` after editing `.env`. Vite reads env files only at startup.

### One-click start on Windows (`START.bat`) — for the team leader

**One time only:** install **Node.js LTS** from https://nodejs.org (the project needs Node **20.19+ or 22.12+**; current LTS is fine). Use the default options.

**Every time:**
1. Extract the project folder somewhere normal (e.g. `D:\projects\`). Don't run it from inside the ZIP.
2. **Double-click `START.bat`.** A black window opens:
   - `[OK] Node.js ...` and `[OK] npm found`
   - `npm install` runs **only the first time**, or whenever `node_modules` is missing. It needs internet and takes about 1–3 minutes.
   - `.env` is created from `.env.example` if it doesn't exist (demo/mock mode).
   - Vite starts on `0.0.0.0:5173`, so other devices on the same network can reach it.
   - The window prints **This computer** `http://localhost:5173/`, plus the **Network** and **Hologram** URLs, using this computer's current IP, e.g. `http://192.168.x.x:5173/hologram`.
   - After about 5 seconds the app opens in the browser.
3. On the tablet (same Wi-Fi), open the **Hologram** URL shown in the window.
4. **Keep the black window open** while using the app.

**To stop:** press `Ctrl+C` in the window (answer `Y`), close the window, or double-click **`STOP.bat`**.

**Safety and edge cases**
- **Already running:** double-clicking `START.bat` again only shows the URLs. It never starts a second copy.
- **Port 5173 taken by another program:** `START.bat` says so and doesn't start.
- **`STOP.bat` stops only this project's server.** The process must be `node.exe` *and* answer `/__hologram/info` (this project's relay). Other Node.js programs are never touched.
- **Firewall:** the first time, Windows Firewall may ask about Node.js. Tick **Private networks** and click **Allow**, or the tablet can't connect. The PC's Wi-Fi/Ethernet network should be set to *Private*.
- **Real backend:** to use it instead of demo data, set `VITE_USE_MOCK_API=false` in `.env` and restart.

**خطوات سريعة (عربي):** ثبّت Node.js LTS مرة واحدة من nodejs.org ← فك الضغط عن المشروع ← دبل كليك على `START.bat` ← افتح رابط الـ Hologram اللي ظاهر في الشاشة على التابلت (نفس الواي فاي) ← سيب الشاشة السوداء مفتوحة ← للإيقاف: `STOP.bat` أو اقفل الشاشة.

---

## 2. Features

- **Text input**: multi-paragraph textarea, placeholder, character counter, 5,000-character limit, example texts, **Ctrl/⌘ + Enter** to analyze.
- **Validation**: rejects empty input, whitespace-only input, input shorter than 3 characters, and input with no letters, with a clear message.
- **UI states**: initial (empty), typing, loading (spinner, skeleton cards, disabled button), success, API error (with Retry / Dismiss / technical details), validation error.
- **Results dashboard**: age group card and emotion card. A confidence bar appears **only if the backend returns a confidence**. Otherwise the card says "Confidence score not provided by the model". If the backend returns per-class scores, they appear in an expandable "All class scores" list.
- **3D avatar** (React Three Fiber): five facial expressions with smooth transitions, idle blinking and breathing, a head that follows the mouse, limited orbit rotation and zoom, lighting and shadows.
- **Emotion mapping**: one central file maps backend labels such as `sadness`, `ANGER` or `fearful` to the five expressions. Unknown labels are shown as-is and the avatar falls back to **Neutral**.
- **Mock API mode**: every mock result is labelled **DEMO RESULT — mock data, not an AI prediction**.
- **Hologram mode**: a full-screen black stage for the tablet hologram box (section 7).
- **No repeated requests**: the Analyze button is disabled while a request runs. Re-analyzing the same text is skipped. A new request cancels the old one (`AbortController`).
- **Responsive** for desktop, laptop, tablet and mobile. Animations respect `prefers-reduced-motion`.

---

## 3. Project structure

```
src/
  components/
    TextInput.jsx           text area, counter, examples, Analyze / Clear
    ResultsDashboard.jsx    results section and state handling
    AgeResult.jsx           age card
    EmotionResult.jsx       emotion card
    ConfidenceBar.jsx       confidence meter (only when a real value exists)
    ProbabilityList.jsx     per-class scores (only when the backend sends them)
    LoadingIndicator.jsx
    ErrorMessage.jsx        API error banner (network / timeout / server / invalid)
    StatusBadge.jsx         "Mock API" / "Backend online" / "Backend unreachable"
    AvatarPanel.jsx         viewer card, expression preview buttons, capability note
    Avatar3D.jsx            <Canvas>, lights, camera, controls, GLB-or-procedural switch
    HologramView.jsx        full-screen hologram stage
    avatar/
      ProceduralAvatar.jsx  original avatar built from 3D primitives, parametric face
      expressionPresets.js  face parameters for each of the 5 expressions
      GlbAvatar.jsx         optional GLB/GLTF loader (morph targets / animation clips)
      morphMap.js           blend-shape weights per expression (ARKit + VRM names)
  hooks/
    usePrediction.js        request lifecycle, cancel, duplicate guard
  services/
    config.js               reads all VITE_* variables
    api.js                  centralized API service (axios)
    predictionAdapter.js    backend JSON → app format (edit this when the schema is final)
    mockApi.js              demo results
    errors.js               ApiError type
  utils/
    emotionMapping.js       centralized label → expression mapping
  pages/
    Home.jsx
  App.jsx                   routes ?view=hologram to the stand-alone hologram stage
  main.jsx
  index.css                 design tokens and all styles
public/
  models/                   put avatar.glb here if you use a model (optional)
tools/
  test_backend.py           stand-in FastAPI server used to test the integration
docs/screenshots/
.env.example
```

---

## 4. Connecting to the backend (Menna's FastAPI)

### 4.1 Frontend side

In `.env`:

```env
VITE_USE_MOCK_API=false
VITE_API_BASE_URL=http://localhost:8000     # wherever uvicorn runs
VITE_API_MODE=auto                          # /all/predict, falls back to /age + /emotion
VITE_API_TEXT_FIELD=text                    # request body field name
```

Restart `npm run dev`. The badge at the top right shows **Backend online** when the base URL answers.

Request sent by the frontend (default):

```http
POST {VITE_API_BASE_URL}/all/predict
Content-Type: application/json

{ "text": "the user's text" }
```

If the backend expects another field name (for example `{"sentence": ...}`), change `VITE_API_TEXT_FIELD`.
In `auto` mode, if `/all/predict` returns 404 or 405, the frontend calls `/age/predict` and `/emotion/predict` in parallel and merges the results.

### 4.2 Backend side: CORS (required)

The browser blocks calls from `http://localhost:5173` unless FastAPI allows them. Add this to the FastAPI app:

```python
from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)
```

Without this, the UI shows **"Cannot reach the backend … CORS"**.

### 4.3 Response schema

**The backend response format has not been published yet**, so the frontend does not assume one.
All parsing lives in **`src/services/predictionAdapter.js`**. It checks a short, explicit list of field names (`FIELD_CANDIDATES`). If none match, the UI shows an **"Unexpected response from the server"** error with the raw JSON, so a mismatch is never hidden.

The adapter already understands these shapes (all were tested):

```jsonc
// nested
{ "age": { "label": "25-34", "confidence": 0.71 }, "emotion": { "label": "joy", "confidence": 0.88 } }
// flat, no confidence (no confidence is displayed)
{ "age_group": "18-24", "emotion": "SADNESS" }
// confidence as 0–100 or "91%"
{ "age": "35-49", "age_confidence": 64, "emotion": "anger", "emotion_confidence": "91%" }
// probability distributions only (top class becomes the prediction)
{ "age_probabilities": { "18-24": 0.6, "25-34": 0.3 }, "emotion_probabilities": [{ "label": "fear", "score": 0.7 }] }
```

**Suggested contract for Menna** (a suggestion only; any shape works after a small adapter edit):

```json
{
  "age":     { "label": "18-24",   "confidence": 0.82 },
  "emotion": { "label": "sadness", "confidence": 0.91 },
  "model":   "roberta-base-finetuned"
}
```

**If the real schema is different:** open `predictionAdapter.js` and put the real field paths first in `FIELD_CANDIDATES` (dot notation works, e.g. `"result.age_group"`). Nothing else needs to change. Error bodies in FastAPI's format (`{"detail": "..."}`, including 422 validation lists) are shown under "technical details".

### 4.4 Emotion labels

`src/utils/emotionMapping.js` maps labels case-insensitively and ignores punctuation:

| Avatar expression | Accepted labels (examples) |
|---|---|
| Happy | happy, happiness, joy, love, excited |
| Sad | sad, sadness, sorrow, grief |
| Angry | angry, anger, mad, rage, annoyed |
| Neutral | neutral, none, calm |
| Fear | fear, fearful, afraid, scared, anxious, worried |

To support another label, add it to the `aliases` array. An unknown label (for example `surprise`) is shown as-is on the dashboard, and the avatar uses Neutral.

### 4.5 Testing the integration without the real backend

`tools/test_backend.py` is a stand-in FastAPI server that returns each of the shapes above, plus errors:

```bash
cd tools
pip install fastapi uvicorn
uvicorn test_backend:app --port 8000
curl -X POST http://localhost:8000/schema/flat_noconf   # switch response shape
```

Shapes: `nested`, `flat_noconf`, `percent`, `probs`, `separate_only` (no `/all/predict`), `malformed`, `error500`, `slow` (timeout).

---

## 5. Mock API mode

`VITE_USE_MOCK_API=true` uses `src/services/mockApi.js` instead of the network. It is a small **keyword lookup, not a model**. The page shows a yellow "Demo mode is on" banner, and every result is marked **DEMO RESULT**.

Test inputs:

| Input contains | Result |
|---|---|
| happy, love, excited, … | Happy |
| sad, miss, lonely, … | Sad |
| furious, angry, hate, … | Angry |
| scared, terrified, worried, … | Fear |
| none of these | Neutral |
| `#unknown` | label "surprise", avatar falls back to Neutral |
| `#error` | simulated HTTP 500 |
| `#invalid` | simulated malformed response |

`VITE_MOCK_DELAY_MS` controls how long the loading state lasts.

---

## 6. The 3D avatar

### Built-in procedural avatar (default)

No GLB model came with the project, so the default avatar is an **original character built from Three.js primitives** (`ProceduralAvatar.jsx`). Its face is parametric. Each expression changes real geometry:

| Expression | What changes |
|---|---|
| Happy | open smile, raised cheeks (squint), blush, bouncy idle, head tilt |
| Sad | frown, inner brows raised, heavy lids, falling tear, head down, shoulders drop |
| Angry | brows pulled down and in, narrowed eyes, tight mouth, red flush, slight shake |
| Neutral | relaxed face, slight smile, normal blink |
| Fear | wide eyes, small pupils, brows raised, open "o" mouth, sweat drop, trembling, shoulders up |

Transitions are smoothed every frame. The avatar blinks, breathes and follows the mouse. You can drag to rotate (limited angle) and scroll to zoom. The **Preview expressions** buttons show any expression without calling the model.

### One avatar everywhere (`avatar/AvatarModel.jsx`)

The dashboard viewer, the same-device hologram view and `/hologram` on the tablet all render **the same component**, `AvatarModel.jsx`. It picks the realistic GLB model when one is configured and loads; otherwise the procedural avatar (kept as the permanent fallback). The choice is made once per page (`avatarSource.js`), so the PC and the tablet always show the same character.

### Idle life (`avatar/idleMotion.js`)

Both avatars share one idle engine:

- **Blinks**: about 15–20 per minute, fast close and slower open, about 15 % double blinks, extra blinks on big gaze shifts. A blink is never skipped on slow frames.
- **Eyes**: small saccades every 1–3.5 s, occasional glances away, smooth eye movement with the head partly following.
- **Head**: slow, non-repeating micro-motion, plus a head pose per expression.
- **Breathing**: chest / body movement.
- **Activity** changes the behaviour: `idle`, `thinking` (eyes up and to the side while the text is analyzed, also on the tablet), and `listening` / `speaking` for the next stages.

### Using a realistic GLB model

1. Put the file at `public/models/avatar.glb`.
2. Set `VITE_AVATAR_MODEL_URL=/models/avatar.glb` and restart. To try a file without editing `.env`, add `?avatar=/models/other.glb` to the URL; `?avatar=procedural` forces the fallback.

On load the app **inspects the model** (`faceRig.js`) and shows what it really supports under the viewer, for example `52/52 ARKit blendshapes · 15/15 visemes · eye bones · lip-sync ready`. The full report, including unmatched blendshape names, is printed in the browser console as `[avatar] Model capabilities`.

- **ARKit blendshapes** are matched in any common spelling: `mouthSmileLeft`, `mouthSmile_L`, `blendShape1.mouthSmile_L`, `ARKit_jawOpen`.
- **Oculus visemes** (`viseme_sil … viseme_U`, also `v_aa`, `vrc.v_aa`) are detected for lip-sync. VRM expressions (`Fcl_ALL_Joy`, …) are also supported.
- **Eyes, head, neck and spine bones** are rotated on top of their rest pose (blinks, gaze, head motion, breathing). Models without eye bones use the `eyeLook*` blendshapes instead.
- **Framing**: full-body models are shown **head to feet** (`VITE_AVATAR_FRAMING=full`, default), standing on the hologram rings, in both the dashboard and the hologram. Set `bust` for head-and-shoulders (bigger face, easier to read expressions and lips).
- **Natural pose** (`avatar/poseRig.js`): a model exported in T-pose / A-pose is relaxed **with bone rotations only** (file, mesh and blendshapes untouched): shoulders dropped 6°, arms down 10° away from the body, elbows bent 14°, wrists and fingers relaxed, thumb next to the index finger. It detects the pose first and does nothing if the arms already hang down. `VITE_AVATAR_RELAX_POSE=false` keeps the exported pose.
- **Idle body motion** (no animation clips in the file): breathing (chest + shoulders), slow weight shift, small arm sway and elbow flex, tiny hand movement, plus blinking, eye saccades and head motion; while speaking, the hands lift slightly on stressed syllables.
- **Compressed models** (Draco, meshopt, KTX2 textures) load **offline**: the decoders are served from `node_modules` at `/decoders/` (`vite-plugins/decoderAssets.js`).
- If the file is missing or broken, the app falls back to the procedural avatar and says why.

See `public/models/README.md` for the export checklist (MetaPerson).

---

## 6b. Talk to the hologram (voice conversation)

The **Talk to the hologram** card on the dashboard turns the avatar into a voice assistant.

```
PC microphone → speech-to-text → (English: project's age/emotion analysis) → AI reply → voice on the TABLET → lip sync + face
```

### Setup (once)
1. Rename `env-local-template.txt` to `.env.local` (same folder) and paste a free API key, for example Groq (`AI_PROVIDER=groq`, key from console.groq.com/keys) or Gemini (`AI_PROVIDER=gemini`).
2. Restart START.bat. The console prints `[assistant] AI: groq · openai/gpt-oss-120b · voice: browser`.
3. On the dashboard, press **Test AI**: the chip turns green ("AI connected").
4. On the tablet, open `/hologram` and **tap the screen once** (full-screen + sound on), then place it in the box.

### Using it
- Choose **عربي (مصري)** or **English**, press **Start Conversation**, and speak. The avatar listens (attentive face), thinks (looks up / aside), and answers aloud from the tablet with lip movement, then listens again.
- **Stop Listening** sends what was heard; **Stop reply** interrupts; **Mute** silences the voice (lips still move); **End Conversation** stops everything.
- **Type instead** works without a microphone.
- **Voice from**: *auto* = tablet when connected and its sound is on, otherwise this computer.

### How it works
| Part | Implementation |
|---|---|
| Speech-to-text | Browser Web Speech API on the PC (`ar-EG` / `en-US`). Chrome or Edge, internet needed. The mic is closed while the avatar speaks (no echo loop). |
| AI | `vite-plugins/assistantProxy.js`, server side inside the Vite server. OpenAI-compatible adapter (Groq, Gemini, OpenAI, Ollama, custom). Keys only in `.env.local`. Timeout, rate limit, local-only by default, clear errors. If the AI fails, nothing is spoken. |
| Context | Last 12 messages + the project's analysis of the user's message: **real** results when `VITE_USE_MOCK_API=false`, labelled **DEMO** when mock mode is on, and **not available** for Arabic (the model is trained on English text). Nothing is invented. |
| Voice | Default: the device's own voice (`speechSynthesis`). Optional server TTS (`TTS_PROVIDER=openai`): audio is stored on the PC and the tablet downloads it from `/__hologram/audio/<id>` — never inside the JSON relay. |
| Lip sync | `src/services/lipsync.js`: text → mouth shapes (Arabic + English letters) on ARKit jaw / mouth blendshapes (the model has no visemes), re-synced on word boundaries; with server audio, scaled by real loudness. The mouth closes exactly when speech ends. |
| Hologram | The PC publishes `activity`, `expression` and `speech` through the relay; the tablet speaks and reports `speech-start` / `speech-end` back (`/__hologram/display`). Mirror / orientation unchanged. |

### Troubleshooting: black page, "Server needs restart", 404 on `/__hologram/display-events`
These mean an **older copy of the server is still running** (started before an update), so the new server features are missing while the page code is new.
- **START.bat** now detects this and restarts the server automatically.
- Manually: run **STOP.bat** (or close the START.bat window), then **START.bat**.
- The page itself no longer goes black: the panel shows "Server needs restart", and any other crash shows an error page with the message instead of a black screen.

### Troubleshooting: AI timeout / "overloaded" (Gemini)
- Press **Diagnose AI** in the conversation card (or run `node tools\test_gemini.mjs`). It sends 3 real requests from this PC and prints HTTP status, timings and the provider's message in the START.bat window (the key is masked).
- `GET /models` 200 but chat **HTTP 503 UNAVAILABLE "high demand"** (or no answer at all) = the model is overloaded on Google's side; the key and network are fine. The server retries automatically (`AI_MAX_RETRIES`, `AI_ATTEMPT_TIMEOUT_MS`) within `AI_TIMEOUT_MS` (60 s). If it persists, wait or set `AI_FALLBACK_MODEL` in `.env.local`.
- Every AI request is logged in the START.bat window: `[assistant] gemini/<model> → HTTP 200 OK (1.2 s)`.

### Arabic voice on the tablet
If the panel says "no Arabic voice on the tablet": tablet **Settings → General management → Text-to-speech → Preferred engine: Google → install Arabic**.

---

## 7. Hologram mode (tablet hologram box)

The **Hologram mode** button opens a full-screen, pure black stage. Black becomes transparent in the reflection, so only the avatar and the emotion label show up. It is designed for the team's Pepper's-ghost box: a Samsung Galaxy Tab A7 10.4 lies screen-down on top, and the image reflects off the 45° acrylic plate.

- **Mirror** (key `H`), **Flip** (key `V`) and **180°** controls fix the orientation of the reflection. Try them once with the tablet on the box until the avatar stands upright and faces the viewer. The browser remembers the setting.
- **Fullscreen** hides the browser chrome. Controls auto-hide after 3 seconds and come back on touch or mouse movement.
- **Esc** or **Exit** returns to the main page.
- `http://<host>:5173/?view=hologram` opens the stage in its own window. It follows the emotion shown in the main window **on the same device** (for example on a second monitor).

To run it on the tablet over Wi-Fi: `npm run dev -- --host`, then open the shown network address on the tablet.

## 7b. Hologram box on the tablet (`/hologram`) — single 45° acrylic plate

Physical design: `hologram_box_sheet_cm.pdf`. Black MDF box, 28.4 × 21.5 × 17 cm. The Samsung Galaxy Tab A7 10.4 lies **screen-down** in the tablet frame on top, over the 23 × 14 cm lid window. **One** clear acrylic plate sits at exactly 45°: its high edge is at the back (14.3 cm) and its low edge at the front (0.2 cm). The viewer looks in from the front and sees the screen reflected as an image floating inside the box.

The computer runs the app and processes the text. The tablet only shows the hologram.

**What `/hologram` shows**
- The whole tablet screen is one reflected image on pure black: the avatar (five expressions), and next to it the **age group** (with an age-range bar), the **emotion**, confidence values only if the backend sent them, and a **DEMO · MOCK DATA** tag in mock mode.
- The reflection turns the screen's back edge into the top of the image and swaps left/right. The page compensates:
  - tablet top edge (address-bar side) **toward the back** → the page is mirrored left/right (default);
  - tablet top edge **toward the front** → the page is flipped vertically.
  Either way the viewer sees an upright image with readable text.
- Results arrive from the main page through the Vite relay (`vite-plugins/hologramRelay.js`) within about a second.

**Use it**
1. `npm run dev` on the computer. The **Hologram display** card on the main page shows the tablet URL, e.g. `http://192.168.1.113:5173/hologram`.
2. On the tablet (same Wi-Fi), open the URL in Chrome and tap once for full-screen landscape.
3. Place the tablet screen-down in the frame with its **top edge toward the back** of the box. Tap the screen before placing it if you want the **Placement guide**, which labels which edge goes where.
4. Submit text on the computer and look into the box from the front.

**Control panel** (side panel on the tablet; open/hide with a second tap, the ⚙ button bottom-left, or the **S** key — the hologram keeps playing while it is open or hidden). It opens by itself the first time this version runs, so the box can be calibrated once.

| Control | What it does |
|---|---|
| **Flip upside-down** | Use when the avatar is upside-down in the box (tablet top edge toward the viewer). |
| **Mirror left/right** | Use when the test card text reads backwards. |
| **Test card** | Shows `▲ TOP`, `◀ LEFT`, `RIGHT ▶`, `ABC 123` in the reflected image. Correct = `▲ TOP` at the top and `ABC 123` readable when you look through the acrylic. |
| **Scale** | 50–160 % (around the body centre). |
| **Position X / Y** | Left/right and up/down **as seen in the box** (1 unit ≈ 20 % of the screen height). |
| **Position Z** | Depth: + toward the viewer (larger), − away (smaller). |
| **Rotation** | Turns the avatar around its vertical axis, −180…180°. |
| **Reset size/position** | Scale, X, Y, Z, rotation back to default; keeps the orientation. |
| **Reset all** | Every hologram setting back to default (including orientation). |
| Age/emotion panel · Placement guide · Fullscreen | As before. |

Settings are saved in this tablet's browser (`localStorage` key `aed-hologram-settings-v2`; settings from the previous version are carried over). They only affect `/hologram` — the dashboard avatar never reads them.

**Upside-down after a while?** Lying flat, Android's auto-rotate may switch to the other landscape. The page now locks the tablet's normal landscape (`landscape-primary`) after the first tap and, if the browser still turns the page 180°, compensates automatically, so a calibrated box stays correct.

**Windows Firewall**: allow Node.js on **Private networks**, with the PC's network set to *Private*.

Other routes still work: the **Open Hologram Display** button opens `/hologram` in a new tab, and `/?view=hologram` is the in-page single-plate overlay.

---

## 8. Environment variables

See `.env.example` for the full, commented list.

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:8000` | FastAPI base URL |
| `VITE_API_MODE` | `auto` | `auto` / `combined` / `separate` |
| `VITE_API_ALL_ENDPOINT` | `/all/predict` | combined endpoint |
| `VITE_API_AGE_ENDPOINT` | `/age/predict` | age endpoint |
| `VITE_API_EMOTION_ENDPOINT` | `/emotion/predict` | emotion endpoint |
| `VITE_API_TEXT_FIELD` | `text` | request body field |
| `VITE_API_TIMEOUT_MS` | `20000` | request timeout |
| `VITE_USE_MOCK_API` | `false` (code) / `true` (`.env.example`) | demo mode |
| `VITE_MOCK_DELAY_MS` | `1200` | fake latency in demo mode |
| `VITE_MAX_INPUT_LENGTH` | `5000` | input limit |
| `VITE_MIN_INPUT_LENGTH` | `3` | minimum input length |
| `VITE_SHOW_RAW_RESPONSE` | `true` | show the raw JSON under the results |
| `VITE_AVATAR_MODEL_URL` | empty | optional realistic GLB model |
| `VITE_AVATAR_FRAMING` | `bust` | `bust` = head and shoulders, `full` = whole body (full-body models only) |

---

## 9. Testing done

Automated browser tests (headless Chrome with WebGL) were run against the dev server:

- **Mock mode, 32/32 passed**: validation (empty, whitespace, symbols), loading state, all five emotions (dashboard and avatar), confidence display, duplicate-request guard, unknown label fallback, server error with Retry and Dismiss, invalid response, Ctrl+Enter, 5,000-character limit, preview buttons, Clear, hologram open / mirror / Esc, `?view=hologram` sync, no horizontal overflow at 1280 / 820 / 390 px, no console errors.
- **Against a stand-in FastAPI backend, 13/13 passed**: four response shapes, the no-confidence case, the sadness → Sad mapping, `/all/predict` 404 → separate-endpoint fallback, malformed JSON, HTTP 500 with FastAPI `detail`, timeout, backend offline.
- **GLB loading**: a test model with ARKit morph targets was detected and used. A missing model fell back to the procedural avatar with no errors.

These tests used a stand-in backend. **They must be repeated against Menna's real backend** once its response format is final.

## 10. Troubleshooting

| Symptom | Fix |
|---|---|
| "Cannot reach the backend" | Is uvicorn running? Is `VITE_API_BASE_URL` correct? Is CORS enabled (section 4.2)? |
| "Endpoint not found (HTTP 404)" | Check the endpoint paths, or set `VITE_API_MODE=separate` |
| "Rejected the request format (HTTP 422)" | The backend expects another body field: set `VITE_API_TEXT_FIELD` |
| "Unexpected response from the server" | Open "Raw response" and update `FIELD_CANDIDATES` in `predictionAdapter.js` |
| First request times out | Large models load slowly on CPU: raise `VITE_API_TIMEOUT_MS` |
| Avatar area is blank | The browser or GPU has WebGL disabled: enable hardware acceleration |
| `.env` changes ignored | Restart `npm run dev` |
