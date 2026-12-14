/**
 * Hologram display settings for the single-plate MDF box
 * (hologram_box_sheet_cm.pdf), remembered per device in localStorage.
 * They belong to the /hologram page only — the dashboard avatar never reads them.
 *
 * Physical design (side section of the drawing):
 *   - Samsung Galaxy Tab A7 10.4 lies SCREEN-DOWN on the tablet frame on top
 *     of the box, over the 23 × 14 cm lid window.
 *   - ONE clear acrylic plate at exactly 45°: high edge at the BACK
 *     (14.3 cm), low edge at the FRONT (0.2 cm).
 *   - The viewer looks in from the front and sees the screen reflected as a
 *     vertical image floating inside the box.
 *
 * What the reflection does to the screen image (mirror plane y = −z, see
 * tests/holo): a screen point at depth z ends up at height −z, so
 *   - the screen edge at the BACK of the box becomes the TOP of the image;
 *   - left/right are mirrored.
 *   So with the tablet's top edge toward the back, the page is mirrored
 *   horizontally; with the top edge toward the front, it is flipped vertically
 *   (the 180° turn and the mirror cancel left/right). Both give an upright,
 *   readable image.
 *
 * "Top edge" is the tablet's PHYSICAL top in its normal landscape position
 * (landscape-primary). When Android's auto-rotate turns the page 180° while
 * the tablet lies flat (landscape-secondary), the page compensates, so the
 * image no longer flips upside-down on its own between sessions.
 *
 *   tabletTop  'back' | 'front' — which way the tablet's top edge points
 *              (UI: "Flip upside-down" = 'front')
 *   swapLR     extra left/right mirror, only if the image still reads reversed
 *   scale      avatar scale (0.5–1.6)
 *   posX/posY  move the avatar left/right, up/down (scene units; 1 ≈ 20 % of the screen height)
 *   posZ       depth: + toward the viewer (bigger), − away (smaller)
 *   rotation   turn the avatar around its vertical axis, degrees (−180…180)
 *   hud        show the age-group / emotion panel beside the avatar
 *   guides     show placement labels (which edge goes to the back)
 *   testCard   show an orientation test card (TOP / LEFT / RIGHT) in the reflected image
 */
export const DEFAULT_SETTINGS = {
  tabletTop: 'back',
  swapLR: false,
  scale: 1,
  posX: 0,
  posY: 0,
  posZ: 0,
  rotation: 0,
  hud: true,
  guides: false,
  testCard: false,
};

/** Values that the "Reset size/position" button restores (orientation is kept). */
export const PLACEMENT_KEYS = ['scale', 'posX', 'posY', 'posZ', 'rotation'];

export const LIMITS = {
  scale: [0.5, 1.6, 0.01],
  posX: [-2.5, 2.5, 0.01],
  posY: [-1.5, 1.5, 0.01],
  posZ: [-3, 3, 0.05],
  rotation: [-180, 180, 1],
};

const KEY = 'aed-hologram-settings-v2';
const OLD_KEY = 'aed-plate-settings-v1'; // previous version: { tabletTop, swapLR, size, offsetY, hud, guides }
const PANEL_KEY = 'aed-hologram-panel-open';

const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));

/** Keep only known keys with valid values (protects against old / hand-edited storage). */
export function sanitizeSettings(raw) {
  const s = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object') return s;
  if (raw.tabletTop === 'back' || raw.tabletTop === 'front') s.tabletTop = raw.tabletTop;
  for (const k of ['swapLR', 'hud', 'guides', 'testCard']) if (typeof raw[k] === 'boolean') s[k] = raw[k];
  for (const k of Object.keys(LIMITS)) {
    const v = Number(raw[k]);
    if (raw[k] !== undefined && raw[k] !== null && Number.isFinite(v)) s[k] = clamp(v, LIMITS[k]);
  }
  return s;
}

/** v1 → v2: orientation / HUD / guides carry over; old size becomes scale, old offsetY (fraction of height) becomes posY. */
export function migrateV1(old) {
  const out = {};
  if (!old || typeof old !== 'object') return out;
  for (const k of ['tabletTop', 'swapLR', 'hud', 'guides']) if (old[k] !== undefined) out[k] = old[k];
  if (Number.isFinite(Number(old.size))) out.scale = Number(old.size);
  if (Number.isFinite(Number(old.offsetY))) out.posY = Number(old.offsetY) * 5; // ~5 scene units = full screen height
  return out;
}

export function loadSettings() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return sanitizeSettings(JSON.parse(saved));
    const old = localStorage.getItem(OLD_KEY);
    if (old) return sanitizeSettings(migrateV1(JSON.parse(old)));
  } catch {
    /* storage unavailable or corrupt */
  }
  return { ...DEFAULT_SETTINGS };
}

/** True once this device has saved v2 settings (used to open the panel on the first run). */
export function hasSavedSettings() {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

export function saveSettings(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify(sanitizeSettings(s)));
  } catch {
    /* storage unavailable */
  }
}

export function loadPanelOpen(fallback) {
  try {
    const v = localStorage.getItem(PANEL_KEY);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}

export function savePanelOpen(open) {
  try {
    localStorage.setItem(PANEL_KEY, open ? '1' : '0');
  } catch {
    /* storage unavailable */
  }
}

/**
 * Is the browser showing the page rotated 180° from the tablet's normal
 * landscape (auto-rotate picked landscape-secondary while lying flat)?
 */
export function osUpsideDown(orientationType) {
  return orientationType === 'landscape-secondary' || orientationType === 'portrait-secondary';
}

/**
 * CSS transform for the screen content so that, after the 45° reflection,
 * the viewer sees an upright, correctly-oriented image.
 * `osFlipped` = the OS currently shows the page rotated 180° (see osUpsideDown);
 * a 180° turn is scale(−1, −1), so it is undone by negating both axes.
 */
export function reflectionTransform(s, osFlipped = false) {
  let sx = 1;
  let sy = 1;
  if (s.tabletTop === 'front') sy = -1; // rotate 180° + mirror = vertical flip
  else sx = -1; // top edge toward back: mirror left/right
  if (s.swapLR) sx *= -1;
  if (osFlipped) {
    sx *= -1;
    sy *= -1;
  }
  return { sx, sy, css: `scale(${sx}, ${sy})` };
}

/** Avatar behaviour from the synced state ('thinking' while the main page analyzes; later stages send listening / speaking). */
export function activityFromState(state) {
  if (state?.activity) return state.activity;
  return state?.status === 'loading' ? 'thinking' : 'idle';
}
