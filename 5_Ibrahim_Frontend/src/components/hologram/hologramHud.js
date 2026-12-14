/**
 * Draws the hologram HUD (age group + emotion) onto a 2D canvas that is used
 * as a texture above the avatar's head. Everything shown comes from the
 * published result — confidence only when the backend sent one, and mock
 * results are tagged DEMO.
 */
import { EMOTION_META } from '../../utils/emotionMapping.js';

export const HUD_W = 1024;
export const HUD_H = 420;

const AGE_MIN = 10;
const AGE_MAX = 70;

/** "18-24" → [18,24], "50+" → [50,70], "under 18" → [10,18], "35" → [35,35]; otherwise null. */
export function parseAgeRange(label) {
  if (!label) return null;
  const s = String(label).toLowerCase().replace(/–|—/g, '-');
  let m = s.match(/(\d{1,3})\s*(?:-|to)\s*(\d{1,3})/);
  if (m) return [Number(m[1]), Number(m[2])];
  m = s.match(/(\d{1,3})\s*\+/) || s.match(/(?:over|above|>)\s*(\d{1,3})/);
  if (m) return [Number(m[1]), Math.max(Number(m[1]) + 10, AGE_MAX)];
  m = s.match(/(?:under|below|<)\s*(\d{1,3})/);
  if (m) return [AGE_MIN, Number(m[1])];
  m = s.match(/^\D*(\d{1,3})\D*$/);
  if (m) return [Number(m[1]), Number(m[1])];
  return null;
}

function spaced(ctx, text, x, y, spacing) {
  // letter-spaced centered text
  const chars = [...text];
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
  let cx = x - total / 2;
  ctx.textAlign = 'left';
  chars.forEach((c, i) => {
    ctx.fillText(c, cx, y);
    cx += widths[i] + spacing;
  });
  ctx.textAlign = 'center';
}

const pct = (v) => `${Math.round(v * 100)}%`;

export function drawHud(ctx, state) {
  const s = state || { status: 'idle', expression: 'neutral' };
  const meta = EMOTION_META[s.expression] || EMOTION_META.neutral;
  const color = meta.color;
  const display = 'Space Grotesk Variable, Space Grotesk, Inter Variable, Arial, sans-serif';

  ctx.clearRect(0, 0, HUD_W, HUD_H);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, HUD_W, HUD_H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // Frame corners
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
  ctx.lineWidth = 5;
  const m = 14;
  const L = 46;
  [
    [m, m, 1, 1],
    [HUD_W - m, m, -1, 1],
    [m, HUD_H - m, 1, -1],
    [HUD_W - m, HUD_H - m, -1, -1],
  ].forEach(([x, y, dx, dy]) => {
    ctx.beginPath();
    ctx.moveTo(x + dx * L, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + dy * L);
    ctx.stroke();
  });

  // Line 1 — label
  ctx.fillStyle = '#22d3ee';
  ctx.font = `600 34px ${display}`;
  spaced(ctx, 'AGE GROUP', HUD_W / 2, 66, 9);

  // Line 2 — age value
  const hasAge = s.status === 'success' && s.ageLabel;
  ctx.shadowColor = '#22d3ee';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${hasAge ? 112 : 90}px ${display}`;
  let ageText = '—';
  if (hasAge) ageText = s.ageLabel;
  else if (s.status === 'loading') ageText = '· · ·';
  ctx.fillText(ageText, HUD_W / 2, 172, HUD_W - 120);
  ctx.shadowBlur = 0;

  // Line 3 — age range bar (only when the label contains numbers)
  const range = hasAge ? parseAgeRange(s.ageLabel) : null;
  const barY = 214;
  const bx0 = 182;
  const bx1 = HUD_W - 182;
  if (range) {
    const toX = (a) => bx0 + ((Math.min(Math.max(a, AGE_MIN), AGE_MAX) - AGE_MIN) / (AGE_MAX - AGE_MIN)) * (bx1 - bx0);
    ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
    ctx.fillRect(bx0, barY - 5, bx1 - bx0, 10);
    ctx.fillStyle = 'rgba(160, 240, 255, 0.85)';
    ctx.font = `500 22px ${display}`;
    for (let a = AGE_MIN; a <= AGE_MAX; a += 10) {
      const x = toX(a);
      ctx.fillRect(x - 1.5, barY - 14, 3, 28);
      ctx.fillText(a === AGE_MAX ? `${a}+` : String(a), x, barY + 44);
    }
    let x0 = toX(range[0]);
    let x1 = toX(range[1]);
    if (x1 - x0 < 16) {
      x0 -= 8;
      x1 += 8;
    }
    ctx.shadowColor = '#22d3ee';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#5eead4';
    ctx.fillRect(x0, barY - 11, x1 - x0, 22);
    ctx.shadowBlur = 0;
    if (s.ageConfidence != null) {
      ctx.fillStyle = 'rgba(200, 245, 255, 0.95)';
      ctx.font = `600 26px ${display}`;
      ctx.textAlign = 'left';
      ctx.fillText(pct(s.ageConfidence), bx1 + 22, barY + 9);
      ctx.textAlign = 'center';
    }
  } else if (hasAge && s.ageConfidence != null) {
    ctx.fillStyle = 'rgba(200, 245, 255, 0.95)';
    ctx.font = `600 30px ${display}`;
    ctx.fillText(`confidence ${pct(s.ageConfidence)}`, HUD_W / 2, barY + 18);
  }

  // Line 4 — emotion
  let emotionText;
  let emotionColor = color;
  if (s.status === 'loading') {
    emotionText = 'ANALYZING…';
    emotionColor = '#22d3ee';
  } else if (s.status === 'error') {
    emotionText = 'NO RESULT';
    emotionColor = '#f87171';
  } else if (s.status === 'success' || s.preview) {
    const label = (s.emotionLabel || meta.label).toUpperCase();
    emotionText = s.emotionConfidence != null && !s.preview ? `${label}  ${pct(s.emotionConfidence)}` : label;
  } else {
    emotionText = 'AWAITING TEXT';
    emotionColor = '#7dd3fc';
  }
  ctx.font = `700 64px ${display}`;
  ctx.shadowColor = emotionColor;
  ctx.shadowBlur = 26;
  ctx.fillStyle = emotionColor;
  const ew = Math.min(ctx.measureText(emotionText).width, HUD_W - 180);
  const showDot = s.status === 'success' || s.preview;
  if (showDot) {
    ctx.beginPath();
    ctx.arc(HUD_W / 2 - ew / 2 - 34, 326, 14, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillText(emotionText, HUD_W / 2 + (showDot ? 12 : 0), 348, HUD_W - 180);
  ctx.shadowBlur = 0;

  // Line 5 — source tag
  let tag = null;
  if (s.preview) tag = { text: 'EXPRESSION PREVIEW', color: '#94a3b8' };
  else if (s.status === 'success' && s.source === 'mock') tag = { text: 'DEMO · MOCK DATA', color: '#fbbf24' };
  else if (s.status === 'success' && s.source === 'api') tag = { text: 'AI PREDICTION', color: '#34d399' };
  if (tag) {
    ctx.font = `600 24px ${display}`;
    ctx.fillStyle = tag.color;
    spaced(ctx, tag.text, HUD_W / 2, 396, 5);
  }
}
