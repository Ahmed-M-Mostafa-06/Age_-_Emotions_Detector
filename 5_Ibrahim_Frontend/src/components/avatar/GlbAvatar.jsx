/**
 * GLB / GLTF avatar (realistic model path).
 *
 * Enabled by VITE_AVATAR_MODEL_URL (e.g. /models/avatar.glb) or ?avatar=/models/x.glb.
 *
 * Layers, combined every frame (later layers win where they overlap):
 *   1. emotion     ARKit / VRM blendshape weights for the 5 expressions (morphMap.js)
 *   2. idle        blinking, eye saccades, head micro-motion, breathing (idleMotion.js)
 *   3. activity    small listening / thinking face (ACTIVITY_MORPHS)
 *   4. speech      lip-sync weights from `speechRef` take over the mouth while talking;
 *                  speech loudness adds small brow raises and head nods
 * Head / neck / eye bones are rotated ON TOP of their rest pose, so rigs whose
 * bones are not at zero rotation keep their shape.
 *
 * On load the model is inspected (faceRig.js) and its real capabilities are
 * reported through `onCapabilities` — nothing is claimed that the file cannot do.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { EMOTION_META } from '../../utils/emotionMapping.js';
import { buildFaceRig } from './faceRig.js';
import { createIdleMotion } from './idleMotion.js';
import { findArmBones, relaxPose } from './poseRig.js';
import { ACTIVITY_MORPHS, MORPH_MAP, MOUTH_KEYS } from './morphMap.js';

const FRAMING = (import.meta.env.VITE_AVATAR_FRAMING || 'full').trim(); // 'full' (head to feet) | 'bust'
// T-pose / A-pose models are relaxed into a natural standing pose (bone rotations only). 'false' keeps the exported pose.
const RELAX_POSE = String(import.meta.env.VITE_AVATAR_RELAX_POSE ?? 'true').toLowerCase() !== 'false';
// Full-body framing: same space in the dashboard and on the hologram (feet on the hologram rings).
const FULL_HEIGHT = 3.75;
const FEET_Y = -1.2;
const DRACO_PATH = '/decoders/draco/';

let ktx2Loader = null;
function withKtx2(gl) {
  return (loader) => {
    if (!ktx2Loader) ktx2Loader = new KTX2Loader().setTranscoderPath('/decoders/basis/');
    ktx2Loader.detectSupport(gl);
    loader.setKTX2Loader(ktx2Loader);
  };
}

function findClipForExpression(clips, expression) {
  const aliases = EMOTION_META[expression]?.aliases ?? [expression];
  return clips.find((c) => aliases.some((a) => c.name.toLowerCase().includes(a)));
}

/**
 * Scale / position so the model fits the same space as the procedural avatar.
 *   full-body model, 'full' framing (default) → whole body, head to feet, feet at the hologram rings
 *   full-body model, 'bust' framing           → head and shoulders fill the view
 *   head-only / bust model                    → fitted to the head area
 * Computed AFTER the pose is relaxed, so lowered arms are taken into account.
 */
function computeFraming(scene, headBone) {
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const aspect = size.y / Math.max(size.x, size.z, 1e-6);
  // A head bone near the top of a tall model = full body, even in a T-pose
  // (arms out make the model wide, so the aspect test alone fails).
  const headY = headBone ? headBone.getWorldPosition(new THREE.Vector3()).y : null;
  const headNearTop = headY !== null && size.y > 0 && (box.max.y - headY) / size.y < 0.2;
  const fullBody = aspect > 2.2 || headNearTop;
  let scale;
  let topY;
  if (fullBody && FRAMING === 'bust') {
    const headHeight = size.y / 7.5; // average adult proportions
    scale = 1.75 / headHeight; // head + shoulders + upper chest in view, with headroom
    topY = 2.4;
  } else if (!fullBody) {
    scale = 2.5 / Math.max(size.y, 1e-6);
    topY = 2.62;
  } else {
    scale = FULL_HEIGHT / size.y;
    topY = FEET_Y + FULL_HEIGHT;
  }
  return {
    scale,
    position: [-center.x * scale, topY - box.max.y * scale, -center.z * scale],
    fullBody,
  };
}

const tmpQ = new THREE.Quaternion();
const tmpP = new THREE.Quaternion();
const tmpE = new THREE.Euler(0, 0, 0, 'YXZ');

/** Rotate `node` by a model-space delta (yaw, pitch, roll) on top of its rest rotation. */
function applyDelta(node, rest, rootQ, yaw, pitch, roll) {
  if (!node) return;
  tmpE.set(pitch, yaw, roll);
  const d = tmpQ.setFromEuler(tmpE);
  // world-space delta = root * d * root⁻¹ ; local = parent⁻¹ * delta * parent * rest
  d.premultiply(rootQ).multiply(tmpP.copy(rootQ).invert());
  node.parent.getWorldQuaternion(tmpP);
  const parentInv = tmpP.clone().invert();
  node.quaternion.copy(parentInv).multiply(d).multiply(tmpP).multiply(rest);
}

export default function GlbAvatar({ url, expression = 'neutral', activity = 'idle', speechRef, onCapabilities }) {
  const gl = useThree((s) => s.gl);
  const gltf = useGLTF(url, DRACO_PATH, true, withKtx2(gl));
  const scene = useMemo(() => cloneSkinned(gltf.scene), [gltf.scene]);
  const group = useRef();
  const { actions } = useAnimations(gltf.animations, group);

  const rig = useMemo(() => {
    scene.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false; // skinned/morphed meshes can be culled wrongly
      }
    });
    // Natural pose first: the rest pose stored below is the RELAXED pose, so all motion layers work on top of it.
    const pose = RELAX_POSE ? relaxPose(scene) : { applied: false, reason: 'disabled (VITE_AVATAR_RELAX_POSE=false)' };
    const arms = findArmBones(scene);
    const r = buildFaceRig(scene);
    const rest = new Map();
    Object.values(r.nodes).forEach((n) => n && rest.set(n, n.quaternion.clone()));
    for (const side of ['L', 'R']) {
      ['shoulder', 'arm', 'fore', 'hand'].forEach((k) => arms[side][k] && rest.set(arms[side][k], arms[side][k].quaternion.clone()));
    }
    const weights = new Map([...r.keys].map((k) => [k, 0]));
    return { ...r, rest, weights, arms, pose, framing: computeFraming(scene, r.nodes.head) };
  }, [scene]);

  const idle = useMemo(() => createIdleMotion(), []);

  useEffect(() => {
    const s = rig.summary;
    const clipMatches = ['happy', 'sad', 'angry', 'neutral', 'fear'].filter((e) => findClipForExpression(gltf.animations, e));
    const facialSupport = s.arkitCount > 0 || s.vrmCount > 0 ? 'morph' : clipMatches.length > 0 ? 'clips' : 'none';
    const report = {
      kind: 'glb',
      url,
      facialSupport,
      arkitCount: s.arkitCount,
      visemeCount: s.visemeCount,
      vrmCount: s.vrmCount,
      hasEyeNodes: s.hasEyeNodes,
      hasHeadBone: s.hasHeadBone,
      fullBody: rig.framing.fullBody,
      pose: rig.pose.reason,
      poseApplied: rig.pose.applied,
      animationClips: gltf.animations.map((a) => a.name),
      emotionClips: clipMatches,
      arkitMissing: s.arkitMissing,
      visemesMissing: s.visemesMissing,
      unknownMorphs: s.unknownMorphs,
    };
    console.info('[avatar] Model capabilities', report);
    onCapabilities?.(report);
  }, [rig, gltf.animations, url, onCapabilities]);

  // Emotion animation clips (only for models without facial blendshapes).
  useEffect(() => {
    if (rig.summary.arkitCount > 0) return undefined;
    const clip = findClipForExpression(gltf.animations, expression);
    if (!clip) return undefined;
    const action = actions[clip.name];
    action?.reset().fadeIn(0.4).play();
    return () => action?.fadeOut(0.4);
  }, [expression, actions, gltf.animations, rig]);

  const emotion = MORPH_MAP[expression] ?? MORPH_MAP.neutral;
  const rootQ = useRef(new THREE.Quaternion());
  const headPose = useRef({ pitch: 0, roll: 0 });
  const nod = useRef(0);
  const expressionPose = useMemo(() => {
    const p = { happy: [-0.04, 0.05], sad: [0.14, -0.06], angry: [0.06, 0], fear: [-0.05, 0.03], neutral: [0, 0] }[expression] || [0, 0];
    return { pitch: p[0], roll: p[1] };
  }, [expression]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const m = idle.update(t, dt, activity);
    const speech = speechRef?.current;
    const speaking = Boolean(speech?.active);

    // ---- blendshape targets ----
    const w = rig.weights;
    const keys = rig.keys;
    const act = ACTIVITY_MORPHS[activity] || ACTIVITY_MORPHS.idle;
    const energy = speaking ? speech.energy || 0 : 0;
    for (const k of keys) {
      let v = Math.min(1, (emotion[k] ?? 0) + (act[k] ?? 0));
      const mouth = MOUTH_KEYS.has(k);
      if (speaking && mouth) v *= 0.35; // lip-sync owns the mouth while talking
      if (speaking && speech.weights && speech.weights[k] != null) v = Math.max(v, speech.weights[k]);
      if (speaking && k === 'browInnerUp') v = Math.min(1, v + energy * 0.15);
      const rate = mouth && speaking ? 26 : mouth ? 12 : k.startsWith('viseme_') ? 18 : 7;
      w.set(k, THREE.MathUtils.damp(w.get(k), v, rate, dt));
    }
    // Blink is fast — written directly, not smoothed.
    const lookDown = Math.max(0, -m.gaze.y);
    const blink = Math.min(1, m.blink + lookDown * 0.3);
    for (const k of ['eyeBlinkLeft', 'eyeBlinkRight', 'vrm:blink']) {
      if (keys.has(k)) w.set(k, Math.max(w.get(k), blink));
    }
    if (!rig.summary.hasEyeNodes) {
      const gx = m.gaze.x / 0.35;
      const gy = m.gaze.y / 0.3;
      const set = (k, v) => keys.has(k) && w.set(k, Math.max(w.get(k), Math.min(1, Math.max(0, v))));
      set('eyeLookOutLeft', gx);
      set('eyeLookInRight', gx);
      set('eyeLookInLeft', -gx);
      set('eyeLookOutRight', -gx);
      set('eyeLookUpLeft', gy);
      set('eyeLookUpRight', gy);
      set('eyeLookDownLeft', -gy);
      set('eyeLookDownRight', -gy);
    }
    for (const { mesh, slots } of rig.meshes) {
      const inf = mesh.morphTargetInfluences;
      for (const { key, idx } of slots) inf[idx] = w.get(key);
    }

    // ---- head, neck, eyes, breathing ----
    scene.getWorldQuaternion(rootQ.current);
    headPose.current.pitch = THREE.MathUtils.damp(headPose.current.pitch, expressionPose.pitch, 3, dt);
    headPose.current.roll = THREE.MathUtils.damp(headPose.current.roll, expressionPose.roll, 3, dt);
    const { head, neck, spine, eyeL, eyeR } = rig.nodes;
    // Parents before children: spine → arms → neck → head → eyes.
    if (spine) applyDelta(spine, rig.rest.get(spine), rootQ.current, 0, m.breathe * 0.008, Math.sin(t * 0.23) * 0.008);
    // Arms: shoulders rise with each breath, arms sway a little, elbows flex; small hand lift when stressing words.
    for (const [side, s, ph] of [['L', 1, 0], ['R', -1, 1.7]]) {
      const a = rig.arms[side];
      if (!a.arm || !a.fore) continue;
      if (a.shoulder) applyDelta(a.shoulder, rig.rest.get(a.shoulder), rootQ.current, 0, 0, s * m.breathe * 0.012);
      applyDelta(a.arm, rig.rest.get(a.arm), rootQ.current, 0, 0.02 * Math.sin(t * 0.43 + ph), s * m.breathe * 0.006);
      applyDelta(a.fore, rig.rest.get(a.fore), rootQ.current, 0, -(0.02 * Math.sin(t * 0.37 + ph * 1.3) + energy * 0.09), 0);
      if (a.hand) applyDelta(a.hand, rig.rest.get(a.hand), rootQ.current, 0.03 * Math.sin(t * 0.29 + ph), 0, 0);
    }
    nod.current = THREE.MathUtils.damp(nod.current, energy * 0.035, 10, dt); // small nod on stressed syllables
    const pitch = m.head.pitch + headPose.current.pitch + nod.current;
    const roll = m.head.roll + headPose.current.roll;
    if (neck && head) {
      applyDelta(neck, rig.rest.get(neck), rootQ.current, m.head.yaw * 0.4, pitch * 0.4, roll * 0.4);
      applyDelta(head, rig.rest.get(head), rootQ.current, m.head.yaw * 0.6, pitch * 0.6, roll * 0.6);
    } else if (head) {
      applyDelta(head, rig.rest.get(head), rootQ.current, m.head.yaw, pitch, roll);
    } else if (group.current) {
      // No bones (head-only scans): move the whole model a little instead.
      group.current.rotation.set(pitch * 0.6, m.head.yaw * 0.6, roll * 0.6);
    }
    if (eyeL && eyeR) {
      applyDelta(eyeL, rig.rest.get(eyeL), rootQ.current, m.gaze.x, -m.gaze.y, 0);
      applyDelta(eyeR, rig.rest.get(eyeR), rootQ.current, m.gaze.x, -m.gaze.y, 0);
    }
    if (group.current) group.current.position.y = m.breathe * 0.006;
    if (import.meta.env.DEV) {
      // Dev-only hook for automated tests (blink / gaze / activity checks).
      const dbg = (window.__avatarDebug ||= {});
      dbg[url] = { frames: (dbg[url]?.frames || 0) + 1, t, activity, blink: m.blink, gaze: m.gaze, expression, eyeBlinkLeft: w.get('eyeBlinkLeft'), mouthSmileLeft: w.get('mouthSmileLeft'), jawOpen: w.get('jawOpen'), maxJaw: Math.max(dbg[url]?.maxJaw || 0, w.get('jawOpen') || 0), pose: rig.pose.reason, handL: rig.arms.L.hand ? rig.arms.L.hand.getWorldPosition(new THREE.Vector3()).toArray() : null };
    }
  });

  const f = rig.framing;
  return (
    <group ref={group}>
      <primitive object={scene} scale={f.scale} position={f.position} />
    </group>
  );
}
