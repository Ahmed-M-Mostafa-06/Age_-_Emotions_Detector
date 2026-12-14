/**
 * Facial expression presets for the procedural avatar.
 *
 * Each expression is a set of numeric face parameters. The avatar smoothly
 * interpolates from its current parameters to the target preset every frame,
 * so switching emotions animates instead of snapping.
 *
 * Parameter reference
 *   browY        brow height offset (+ up)
 *   browAngle    inner-brow tilt (+ inner ends raised = worried/sad, − lowered = angry)
 *   lidUpper     0 = fully open … 1 = closed (resting upper-lid position)
 *   lidLower     0 = relaxed … 1 = raised (squint / cheek push from smiling)
 *   eyeScale     overall eye size (fear widens)
 *   pupilScale   pupil size (fear shrinks pupils)
 *   smile        mouth-corner height (+ smile, − frown)
 *   open         mouth opening (0 closed … 1 wide open)
 *   width        mouth half-width
 *   blush        cheek blush opacity
 *   tear         tear visibility
 *   redness      skin tint toward red (anger flush)
 *   sweat        sweat-drop visibility
 *   headPitch    head nod (+ looks down)
 *   headRoll     head tilt sideways
 *   tremble      high-frequency shake amount (fear)
 *   bounce       idle bounce energy (happy)
 *   shoulders    shoulder raise (fear hunches up, sad drops)
 */
import { EXPRESSIONS } from '../../utils/emotionMapping.js';

export const FACE_PRESETS = {
  [EXPRESSIONS.NEUTRAL]: {
    browY: 0, browAngle: 0, lidUpper: 0.12, lidLower: 0.05, eyeScale: 1, pupilScale: 1,
    smile: 0.015, open: 0, width: 0.24, blush: 0.08, tear: 0, redness: 0, sweat: 0,
    headPitch: 0, headRoll: 0, tremble: 0, bounce: 0.15, shoulders: 0,
  },
  [EXPRESSIONS.HAPPY]: {
    browY: 0.05, browAngle: 0.05, lidUpper: 0.1, lidLower: 0.55, eyeScale: 1, pupilScale: 1.08,
    smile: 0.11, open: 0.55, width: 0.3, blush: 0.55, tear: 0, redness: 0, sweat: 0,
    headPitch: -0.06, headRoll: 0.07, tremble: 0, bounce: 1, shoulders: 0.02,
  },
  [EXPRESSIONS.SAD]: {
    browY: 0.02, browAngle: 0.38, lidUpper: 0.42, lidLower: 0.05, eyeScale: 0.97, pupilScale: 1.05,
    smile: -0.085, open: 0.06, width: 0.2, blush: 0.04, tear: 1, redness: 0, sweat: 0,
    headPitch: 0.2, headRoll: -0.09, tremble: 0, bounce: 0, shoulders: -0.08,
  },
  [EXPRESSIONS.ANGRY]: {
    browY: -0.06, browAngle: -0.45, lidUpper: 0.32, lidLower: 0.35, eyeScale: 0.95, pupilScale: 0.9,
    smile: -0.06, open: 0.16, width: 0.22, blush: 0, tear: 0, redness: 0.75, sweat: 0,
    headPitch: 0.1, headRoll: 0, tremble: 0.12, bounce: 0, shoulders: 0.05,
  },
  [EXPRESSIONS.FEAR]: {
    browY: 0.09, browAngle: 0.32, lidUpper: 0, lidLower: 0, eyeScale: 1.22, pupilScale: 0.6,
    smile: -0.045, open: 0.42, width: 0.17, blush: 0, tear: 0, redness: 0, sweat: 1,
    headPitch: -0.08, headRoll: 0.04, tremble: 1, bounce: 0, shoulders: 0.12,
  },
};

export const PARAM_KEYS = Object.keys(FACE_PRESETS[EXPRESSIONS.NEUTRAL]);

export function getPreset(expression) {
  return FACE_PRESETS[expression] ?? FACE_PRESETS[EXPRESSIONS.NEUTRAL];
}
