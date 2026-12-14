/**
 * Procedural 3D avatar — original character built from Three.js primitives.
 *
 * Used when no GLB/GLTF model is configured (see VITE_AVATAR_MODEL_URL).
 * The face is fully parametric (brows, eyelids, pupils, mouth curve, cheeks,
 * tears, sweat, head pose), so all five expressions are real geometry changes,
 * not texture swaps. Parameters ease toward the target preset every frame.
 * Idle life (blinks, eye saccades, head micro-motion, breathing) comes from the
 * shared idleMotion engine, the same one the realistic GLB avatar uses.
 *
 * Kept as the permanent fallback when no GLB model is configured or it fails to load.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { getPreset, PARAM_KEYS } from './expressionPresets.js';
import { createIdleMotion } from './idleMotion.js';

const SKIN = new THREE.Color('#e9b994');
const FLUSH = new THREE.Color('#e2604f');
const LIP = '#b5524a';
const HAIR = '#1b2338';
const CLOTH = '#17304f';

const MOUTH_SEGMENTS = 20;
const LIP_RADIUS = 0.022;
const FACE_CURVE = 0.55; // how much the mouth wraps around the face

function bezier(p0, c, p1, t) {
  const u = 1 - t;
  return u * u * p0 + 2 * u * t * c + t * t * p1;
}

/** Build upper/lower lip curves from the face parameters. */
function mouthCurves({ smile, open, width }) {
  const s = smile;
  const upperMid = open * 0.06;
  const lowerMid = -open * 0.32;
  const cu = 2 * upperMid - s;
  const cl = 2 * lowerMid - s;
  const upper = [];
  const lower = [];
  for (let i = 0; i <= MOUTH_SEGMENTS; i += 1) {
    const t = i / MOUTH_SEGMENTS;
    const x = -width + 2 * width * t;
    const z = -FACE_CURVE * x * x;
    upper.push(new THREE.Vector3(x, bezier(s, cu, s, t), z));
    lower.push(new THREE.Vector3(x, bezier(s, cl, s, t), z));
  }
  return { upper, lower };
}

function buildMouthGeometries(params) {
  const { upper, lower } = mouthCurves(params);
  const upperTube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(upper), 32, LIP_RADIUS, 8, false);
  const lowerTube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lower), 32, LIP_RADIUS * 1.15, 8, false);

  // Mouth interior: polygon upper (L→R) then lower (R→L).
  const shape = new THREE.Shape();
  upper.forEach((p, i) => (i === 0 ? shape.moveTo(p.x, p.y) : shape.lineTo(p.x, p.y)));
  for (let i = lower.length - 1; i >= 0; i -= 1) shape.lineTo(lower[i].x, lower[i].y);
  const inner = new THREE.ShapeGeometry(shape, 1);
  const pos = inner.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    pos.setZ(i, -FACE_CURVE * x * x - 0.01);
  }
  pos.needsUpdate = true;
  return { upperTube, lowerTube, inner };
}

function Eye({ side, lidUpperRef, lidLowerRef, irisRef, pupilRef, groupRef }) {
  return (
    <group ref={groupRef} position={[0.34 * side, 0.12, 0.86]}>
      <group scale={[1, 1, 0.65]}>
        <mesh castShadow>
          <sphereGeometry args={[0.17, 32, 24]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.25} />
        </mesh>
        <group ref={irisRef}>
          <mesh position={[0, 0, 0.145]} scale={[1, 1, 0.35]}>
            <sphereGeometry args={[0.095, 24, 16]} />
            <meshStandardMaterial color="#0e7490" roughness={0.3} />
          </mesh>
          <mesh ref={pupilRef} position={[0, 0, 0.172]} scale={[1, 1, 0.3]}>
            <sphereGeometry args={[0.05, 20, 12]} />
            <meshStandardMaterial color="#020617" roughness={0.1} />
          </mesh>
          <mesh position={[0.03, 0.035, 0.19]}>
            <sphereGeometry args={[0.018, 10, 8]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
        </group>
        {/* Upper lid: top hemisphere, rotated forward to close */}
        <mesh ref={lidUpperRef}>
          <sphereGeometry args={[0.182, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={SKIN} roughness={0.6} side={THREE.DoubleSide} />
        </mesh>
        {/* Lower lid: bottom hemisphere, rotated up to squint */}
        <mesh ref={lidLowerRef}>
          <sphereGeometry args={[0.18, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
          <meshStandardMaterial color={SKIN} roughness={0.6} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  );
}

export default function ProceduralAvatar({ expression = 'neutral', activity = 'idle', speechRef, accentColor = '#22d3ee', hologram = false, interactive = true }) {
  const current = useRef({ ...getPreset('neutral') });
  const target = useMemo(() => getPreset(expression), [expression]);
  const accent = useMemo(() => new THREE.Color(accentColor), [accentColor]);
  const accentNow = useRef(new THREE.Color(accentColor));

  const root = useRef();
  const head = useRef();
  const torso = useRef();
  const armL = useRef();
  const armR = useRef();
  const collarMat = useRef();
  const emblemMat = useRef();
  const browL = useRef();
  const browR = useRef();
  const eyeL = useRef();
  const eyeR = useRef();
  const lidUL = useRef();
  const lidUR = useRef();
  const lidLL = useRef();
  const lidLR = useRef();
  const irisL = useRef();
  const irisR = useRef();
  const pupilL = useRef();
  const pupilR = useRef();
  const blushL = useRef();
  const blushR = useRef();
  const tear = useRef();
  const sweat = useRef();
  const upperLip = useRef();
  const lowerLip = useRef();
  const mouthInner = useRef();
  const skinMats = useRef([]);
  const lastMouth = useRef(null);
  const idle = useMemo(() => createIdleMotion(), []);
  const look = useRef({ x: 0, y: 0 });

  const skinMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: SKIN.clone(), roughness: 0.62 }), []);
  useEffect(() => {
    skinMats.current = [skinMaterial];
    return () => skinMaterial.dispose();
  }, [skinMaterial]);

  // Initial mouth geometry
  const initialMouth = useMemo(() => buildMouthGeometries(getPreset('neutral')), []);

  useEffect(
    () => () => {
      [upperLip, lowerLip, mouthInner].forEach((r) => r.current?.geometry?.dispose());
    },
    [],
  );

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const p = current.current;

    // Ease every face parameter toward the target preset.
    PARAM_KEYS.forEach((k) => {
      p[k] = THREE.MathUtils.damp(p[k], target[k], 6, delta);
    });
    accentNow.current.lerp(accent, 1 - Math.exp(-4 * delta));

    // Blinks, saccades, head micro-motion and breathing (shared idle engine).
    const life = idle.update(t, delta, activity);
    const blinkAmt = life.blink;
    if (import.meta.env.DEV) {
      const dbg = (window.__avatarDebug ||= {});
      dbg[hologram ? 'procedural-hologram' : 'procedural'] = { activity, blink: life.blink, gaze: life.gaze, expression };
    }

    // Pointer follow (subtle), only when interactive.
    const px = interactive ? state.pointer.x : 0;
    const py = interactive ? state.pointer.y : 0;
    look.current.x = THREE.MathUtils.damp(look.current.x, px, 3, delta);
    look.current.y = THREE.MathUtils.damp(look.current.y, py, 3, delta);

    const tremble = p.tremble;
    const shakeX = Math.sin(t * 47) * 0.012 * tremble + Math.sin(t * 31) * 0.006 * tremble;
    const shakeY = Math.cos(t * 41) * 0.006 * tremble;

    // Body
    const breathe = life.breathe * 0.012;
    const bounce = Math.abs(Math.sin(t * 3.2)) * 0.05 * p.bounce;
    if (root.current) {
      root.current.position.y = bounce + shakeY;
      root.current.position.x = shakeX * 0.6;
    }
    if (torso.current) {
      torso.current.scale.set(1.15 + breathe, 1 + breathe * 0.6 + p.shoulders * 0.25, 0.75 + breathe);
    }
    if (armL.current && armR.current) {
      const swing = Math.sin(t * 3.2) * 0.06 * p.bounce;
      armL.current.position.y = -0.18 + p.shoulders * 0.6;
      armR.current.position.y = -0.18 + p.shoulders * 0.6;
      armL.current.rotation.z = -0.14 - p.shoulders * 0.6 + swing;
      armR.current.rotation.z = 0.14 + p.shoulders * 0.6 - swing;
    }

    // Head pose
    if (head.current) {
      head.current.rotation.x = p.headPitch - look.current.y * 0.12 + life.head.pitch + shakeY * 2;
      head.current.rotation.y = look.current.x * 0.28 + life.head.yaw + shakeX * 2;
      head.current.rotation.z = p.headRoll + life.head.roll + Math.sin(t * 3.2) * 0.04 * p.bounce;
      head.current.position.y = 1.75 + p.shoulders * -0.25 + breathe * 0.5;
    }

    // Skin flush (anger)
    skinMaterial.color.copy(SKIN).lerp(FLUSH, p.redness * 0.45);

    // Brows
    if (browL.current && browR.current) {
      const y = 0.37 + p.browY;
      browL.current.position.set(-0.34, y, 0.9);
      browR.current.position.set(0.34, y, 0.9);
      browL.current.rotation.z = p.browAngle;
      browR.current.rotation.z = -p.browAngle;
    }

    // Eyes
    const es = p.eyeScale;
    [eyeL, eyeR].forEach((r) => r.current && r.current.scale.setScalar(es));
    const upperClose = Math.max(p.lidUpper, blinkAmt);
    const upperAngle = -0.8 + upperClose * 2.3; // -0.8 open → 1.5 closed
    const lowerAngle = 0.8 - Math.max(p.lidLower, blinkAmt * 0.4) * 1.25;
    [lidUL, lidUR].forEach((r) => r.current && (r.current.rotation.x = upperAngle));
    [lidLL, lidLR].forEach((r) => r.current && (r.current.rotation.x = lowerAngle));
    // Eyes: pointer follow (dashboard) + saccades / thinking glances.
    const ix = THREE.MathUtils.clamp(look.current.x * 0.035 + life.gaze.x * 0.17, -0.05, 0.05);
    const iy = THREE.MathUtils.clamp(look.current.y * 0.025 + life.gaze.y * 0.15, -0.04, 0.04);
    [irisL, irisR].forEach((r) => r.current && r.current.position.set(ix, iy, 0));
    [pupilL, pupilR].forEach((r) => r.current && r.current.scale.set(p.pupilScale, p.pupilScale, 0.3));

    // Cheeks, tear, sweat
    [blushL, blushR].forEach((r) => r.current && (r.current.material.opacity = p.blush * 0.7));
    if (tear.current) {
      const cycle = (t * 0.45) % 1;
      tear.current.position.set(-0.36, 0.0 - cycle * 0.45, 0.93 - cycle * 0.06);
      tear.current.material.opacity = p.tear * (cycle < 0.85 ? 0.85 : (1 - cycle) * 5.6);
      tear.current.visible = p.tear > 0.02;
    }
    if (sweat.current) {
      const cycle = (t * 0.35) % 1;
      sweat.current.position.set(0.7, 0.55 - cycle * 0.3, 0.62);
      sweat.current.material.opacity = p.sweat * 0.85;
      sweat.current.visible = p.sweat > 0.02;
    }

    // Mouth: rebuild geometry only when its parameters actually moved.
    // Lip sync: the speech weights (ARKit jaw / mouth shapes) drive the parametric mouth.
    const sp = speechRef?.current;
    let open = p.open;
    let width = p.width;
    if (sp?.active && sp.weights) {
      const sw = sp.weights;
      const talk = (sw.jawOpen || 0) * 1.5 + ((sw.mouthLowerDownLeft || 0) + (sw.mouthStretchLeft || 0)) * 0.4;
      open = Math.min(0.9, Math.max(p.open * 0.3, talk));
      width = p.width * (1 + (sw.mouthStretchLeft || 0) * 0.5 - ((sw.mouthPucker || 0) + (sw.mouthFunnel || 0)) * 0.45);
    }
    const m = { smile: p.smile, open, width };
    const lm = lastMouth.current;
    if (!lm || Math.abs(lm.smile - m.smile) > 0.0008 || Math.abs(lm.open - m.open) > 0.0015 || Math.abs(lm.width - m.width) > 0.0008) {
      const g = buildMouthGeometries(m);
      if (upperLip.current) {
        upperLip.current.geometry.dispose();
        upperLip.current.geometry = g.upperTube;
      }
      if (lowerLip.current) {
        lowerLip.current.geometry.dispose();
        lowerLip.current.geometry = g.lowerTube;
      }
      if (mouthInner.current) {
        mouthInner.current.geometry.dispose();
        mouthInner.current.geometry = g.inner;
        mouthInner.current.visible = m.open > 0.03;
      }
      lastMouth.current = m;
    }

    // Accent glow
    if (collarMat.current) {
      collarMat.current.emissive.copy(accentNow.current);
      collarMat.current.color.copy(accentNow.current);
    }
    if (emblemMat.current) {
      emblemMat.current.emissive.copy(accentNow.current);
      emblemMat.current.emissiveIntensity = 1.4 + Math.sin(t * 2.4) * 0.4;
    }
  });

  return (
    <group ref={root} position={[0, -0.2, 0]}>
      {/* Body */}
      <mesh ref={torso} position={[0, -0.25, 0]} castShadow receiveShadow>
        <capsuleGeometry args={[0.7, 0.5, 8, 24]} />
        <meshStandardMaterial color={CLOTH} roughness={0.55} metalness={0.15} />
      </mesh>
      <mesh position={[0, -0.05, 0.585]} rotation={[-0.05, 0, 0]}>
        <circleGeometry args={[0.13, 32]} />
        <meshStandardMaterial ref={emblemMat} color="#0b1220" emissive={accentColor} emissiveIntensity={1.4} toneMapped={false} />
      </mesh>
      <group ref={armL} position={[-0.92, -0.18, 0]}>
        <mesh castShadow position={[0, -0.25, 0]}>
          <capsuleGeometry args={[0.17, 0.75, 6, 16]} />
          <meshStandardMaterial color={CLOTH} roughness={0.55} metalness={0.15} />
        </mesh>
        <mesh castShadow position={[0, -0.8, 0]} material={skinMaterial}>
          <sphereGeometry args={[0.15, 20, 16]} />
        </mesh>
      </group>
      <group ref={armR} position={[0.92, -0.18, 0]}>
        <mesh castShadow position={[0, -0.25, 0]}>
          <capsuleGeometry args={[0.17, 0.75, 6, 16]} />
          <meshStandardMaterial color={CLOTH} roughness={0.55} metalness={0.15} />
        </mesh>
        <mesh castShadow position={[0, -0.8, 0]} material={skinMaterial}>
          <sphereGeometry args={[0.15, 20, 16]} />
        </mesh>
      </group>
      {/* Collar ring */}
      <mesh position={[0, 0.62, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.36, 0.05, 16, 48]} />
        <meshStandardMaterial ref={collarMat} color={accentColor} emissive={accentColor} emissiveIntensity={1.2} toneMapped={false} />
      </mesh>
      {/* Neck */}
      <mesh position={[0, 0.82, 0]} castShadow material={skinMaterial}>
        <cylinderGeometry args={[0.24, 0.28, 0.45, 24]} />
      </mesh>

      {/* Head */}
      <group ref={head} position={[0, 1.75, 0]}>
        <mesh castShadow material={skinMaterial} scale={[0.96, 1.05, 0.95]}>
          <sphereGeometry args={[1, 64, 48]} />
        </mesh>
        {/* Hair */}
        <mesh rotation={[-0.38, 0, 0]} scale={[0.99, 1.07, 0.98]} castShadow>
          <sphereGeometry args={[1.04, 48, 32, 0, Math.PI * 2, 0, Math.PI * 0.43]} />
          <meshStandardMaterial color={HAIR} roughness={0.8} />
        </mesh>
        {/* Fringe */}
        {[
          [-0.42, 0.8, 0.5, 0.5],
          [-0.12, 0.88, 0.52, 0.15],
          [0.2, 0.86, 0.52, -0.2],
          [0.5, 0.76, 0.48, -0.55],
        ].map(([x, y, z, rz]) => (
          <mesh key={x} position={[x, y, z]} rotation={[0.5, 0, rz]} scale={[1.25, 0.55, 0.6]} castShadow>
            <sphereGeometry args={[0.26, 24, 16]} />
            <meshStandardMaterial color={HAIR} roughness={0.8} />
          </mesh>
        ))}
        {/* Ears */}
        {[-1, 1].map((s) => (
          <mesh key={s} position={[0.93 * s, 0.02, -0.05]} scale={[0.45, 1, 0.75]} material={skinMaterial}>
            <sphereGeometry args={[0.17, 20, 16]} />
          </mesh>
        ))}
        {/* Nose */}
        <mesh position={[0, -0.1, 0.97]} scale={[0.8, 1, 0.9]} material={skinMaterial}>
          <sphereGeometry args={[0.085, 20, 16]} />
        </mesh>

        <Eye side={-1} groupRef={eyeL} lidUpperRef={lidUL} lidLowerRef={lidLL} irisRef={irisL} pupilRef={pupilL} />
        <Eye side={1} groupRef={eyeR} lidUpperRef={lidUR} lidLowerRef={lidLR} irisRef={irisR} pupilRef={pupilR} />

        <RoundedBox ref={browL} args={[0.3, 0.065, 0.06]} radius={0.028} smoothness={3}>
          <meshStandardMaterial color={HAIR} roughness={0.7} />
        </RoundedBox>
        <RoundedBox ref={browR} args={[0.3, 0.065, 0.06]} radius={0.028} smoothness={3}>
          <meshStandardMaterial color={HAIR} roughness={0.7} />
        </RoundedBox>

        {/* Cheeks */}
        <mesh ref={blushL} position={[-0.56, -0.17, 0.8]} rotation={[0, -0.6, 0]}>
          <circleGeometry args={[0.13, 24]} />
          <meshBasicMaterial color="#f472b6" transparent opacity={0} depthWrite={false} />
        </mesh>
        <mesh ref={blushR} position={[0.56, -0.17, 0.8]} rotation={[0, 0.6, 0]}>
          <circleGeometry args={[0.13, 24]} />
          <meshBasicMaterial color="#f472b6" transparent opacity={0} depthWrite={false} />
        </mesh>

        {/* Tear (sad) and sweat drop (fear) */}
        <mesh ref={tear} scale={[0.6, 1, 0.6]} visible={false}>
          <sphereGeometry args={[0.05, 16, 12]} />
          <meshStandardMaterial color="#7dd3fc" transparent opacity={0} roughness={0.05} emissive="#38bdf8" emissiveIntensity={0.4} />
        </mesh>
        <mesh ref={sweat} scale={[0.7, 1.1, 0.7]} visible={false}>
          <sphereGeometry args={[0.06, 16, 12]} />
          <meshStandardMaterial color="#bae6fd" transparent opacity={0} roughness={0.05} emissive="#7dd3fc" emissiveIntensity={0.3} />
        </mesh>

        {/* Mouth */}
        <group position={[0, -0.4, 0.935]}>
          <mesh ref={mouthInner} geometry={initialMouth.inner} visible={false}>
            <meshStandardMaterial color="#3b0d14" roughness={0.9} side={THREE.DoubleSide} />
          </mesh>
          <mesh ref={upperLip} geometry={initialMouth.upperTube}>
            <meshStandardMaterial color={LIP} roughness={0.45} />
          </mesh>
          <mesh ref={lowerLip} geometry={initialMouth.lowerTube}>
            <meshStandardMaterial color={LIP} roughness={0.45} />
          </mesh>
        </group>
      </group>

      {!hologram && (
        <group position={[0, -1.32, 0]}>
          <mesh receiveShadow>
            <cylinderGeometry args={[1.7, 1.85, 0.14, 64]} />
            <meshStandardMaterial color="#0c1733" roughness={0.4} metalness={0.5} />
          </mesh>
          <mesh position={[0, 0.075, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <ringGeometry args={[1.55, 1.64, 96]} />
            <meshBasicMaterial color="#22d3ee" toneMapped={false} />
          </mesh>
        </group>
      )}
    </group>
  );
}
