/**
 * Single-plate hologram renderer (45° acrylic in the MDF box).
 *
 * The whole tablet screen is ONE reflected image (5:3, landscape):
 *   avatar on one side, age-group / emotion panel on the other, pure black
 *   everywhere else (black = invisible in the reflection).
 * The stage is mirrored / flipped with a CSS transform (see
 * reflectionTransform) so the viewer sees it upright and readable.
 *
 * Reuses: AvatarModel (same avatar as the dashboard: realistic GLB or the
 * procedural fallback) and drawHud (age bar, emotion,
 * confidence, DEMO tag) from the previous hologram implementation.
 *
 * The avatar is centred on the whole screen (= centre of the box); the
 * hologram panel's scale / X / Y / Z / rotation move ONLY this avatar group,
 * never the dashboard avatar.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import AvatarModel from '../avatar/AvatarModel.jsx';
import { EMOTION_META } from '../../utils/emotionMapping.js';
import { drawHud, HUD_H, HUD_W } from './hologramHud.js';
import { activityFromState, reflectionTransform } from './hologramSettings.js';

// Full-body framing (AvatarModel): feet at y = −1.2, head top ≈ 2.55 → body centre ≈ 0.68.
const BODY_CENTER_Y = 0.68;
const LOOK_AT_Y = BODY_CENTER_Y;
const BASE_DISTANCE = 8.2;

// Narrower screens (portrait / split view) pull the camera back so nothing is cropped.
const REFERENCE_ASPECT = 0.87;

function CameraRig() {
  const camera = useThree((s) => s.camera);
  const viewport = useThree((s) => s.size);
  useFrame(() => {
    const aspect = viewport.width / Math.max(viewport.height, 1);
    const fit = Math.max(1, REFERENCE_ASPECT / aspect);
    camera.position.set(0, LOOK_AT_Y + 0.2, BASE_DISTANCE * fit);
    camera.lookAt(0, LOOK_AT_Y, 0);
  });
  return null;
}

/**
 * Dev-only probe for the automated orientation test: projects the avatar's
 * head, feet and hands to canvas pixels so the test can follow them through
 * the CSS flip and a simulated 45° reflection.
 */
function DebugProbe() {
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    const find = (re) => {
      let hit = null;
      scene.traverse((o) => {
        if (!hit && re.test(o.name || '')) hit = o;
      });
      return hit;
    };
    const toPx = (v) => {
      const p = v.clone().project(camera);
      return [((p.x + 1) / 2) * size.width, ((1 - p.y) / 2) * size.height];
    };
    window.__holoDebug = {
      project() {
        const out = {};
        const box = new THREE.Box3();
        const root = find(/^avatar-root$/);
        if (root) {
          box.setFromObject(root);
          out.top = toPx(new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2));
          out.bottom = toPx(new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2));
        }
        const named = { head: /(^|[:_]|rig)head$/i, leftHand: /(^|[:_]|rig)lefthand$/i, rightHand: /(^|[:_]|rig)righthand$/i };
        for (const [k, re] of Object.entries(named)) {
          const o = find(re);
          if (o) out[k] = toPx(o.getWorldPosition(new THREE.Vector3()));
        }
        out.canvas = [size.width, size.height];
        return out;
      },
    };
    return () => {
      delete window.__holoDebug;
    };
  }, [scene, camera, size]);
  return null;
}

function OrbitRings({ color, loading }) {
  const a = useRef();
  const b = useRef();
  const col = useMemo(() => new THREE.Color(color), [color]);
  const cur = useRef(new THREE.Color(color));
  useFrame((_, d) => {
    const speed = loading ? 3 : 0.6;
    if (a.current) a.current.rotation.z += d * speed;
    if (b.current) b.current.rotation.z -= d * speed * 0.7;
    cur.current.lerp(col, 1 - Math.exp(-4 * d));
    [a, b].forEach((r) => r.current && r.current.material.color.copy(cur.current));
  });
  return (
    <group position={[0, -1.15, 0]} rotation={[Math.PI / 2 - 0.12, 0, 0]}>
      <mesh ref={a}>
        <torusGeometry args={[1.75, 0.03, 8, 96, Math.PI * 1.6]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
      <mesh ref={b} scale={1.18}>
        <torusGeometry args={[1.75, 0.018, 8, 96, Math.PI * 1.1]} />
        <meshBasicMaterial color={color} toneMapped={false} transparent opacity={0.7} />
      </mesh>
    </group>
  );
}

function AvatarStage({ state, speechRef, settings }) {
  const expression = state?.expression || 'neutral';
  const color = (EMOTION_META[expression] || EMOTION_META.neutral).color;
  const { scale = 1, posX = 0, posY = 0, posZ = 0, rotation = 0 } = settings || {};
  return (
    <>
      <ambientLight intensity={0.55} />
      <hemisphereLight args={['#e0f7ff', '#0b1430', 1.2]} />
      <directionalLight position={[2.5, 5, 6]} intensity={2.6} />
      <directionalLight position={[-4, 2, 4]} intensity={1.1} color="#a5f3fc" />
      {/* Hologram placement: scale / turn around the body centre, then move. */}
      <group position={[posX, posY + BODY_CENTER_Y, posZ]} rotation={[0, THREE.MathUtils.degToRad(rotation), 0]} scale={scale}>
        <group position={[0, -BODY_CENTER_Y, 0]}>
          <pointLight position={[0, 2.5, -2.5]} intensity={14} distance={9} color={color} />
          <group name="avatar-root">
            <AvatarModel expression={expression} activity={activityFromState(state)} speechRef={speechRef} accentColor={color} hologram interactive={false} />
          </group>
          <OrbitRings color={color} loading={state?.status === 'loading'} />
          <Sparkles count={36} scale={[4.2, 5, 2]} position={[0, 1, 0]} size={3} speed={0.35} color={color} opacity={0.8} />
        </group>
      </group>
    </>
  );
}

/** Orientation test card: must read upright and NOT mirrored when seen in the acrylic plate. */
function TestCard() {
  return (
    <div className="plate-testcard" data-testid="hologram-testcard" aria-hidden="true">
      <span className="tc-top">▲ TOP</span>
      <span className="tc-left">◀ LEFT</span>
      <span className="tc-right">RIGHT ▶</span>
      <span className="tc-bottom">BOTTOM ▼</span>
      <span className="tc-centre">ABC 123</span>
    </div>
  );
}

/** Age-group / emotion panel drawn with the existing HUD painter. */
function HudPanel({ state }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const draw = () => drawHud(ctx, state);
    draw();
    document.fonts?.ready?.then(draw).catch(() => {});
  }, [state]);
  return (
    <canvas
      ref={ref}
      width={HUD_W}
      height={HUD_H}
      className={`plate-hud ${state?.status === 'loading' ? 'is-loading' : ''}`}
      data-testid="hologram-hud"
      aria-hidden="true"
    />
  );
}

export default function HologramPlate({ state, settings, speechRef, osFlipped = false, cssOverride = null }) {
  const css = cssOverride || reflectionTransform(settings, osFlipped).css;
  return (
    <div className="plate-stage" style={{ transform: css }} data-testid="hologram-stage" data-transform={css}>
      <div className="plate-content">
        <div className="plate-avatar">
          <Canvas
            camera={{ position: [0, LOOK_AT_Y + 0.2, BASE_DISTANCE], fov: 34, near: 0.1, far: 100 }}
            dpr={[1, 2]}
            gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
            onCreated={({ gl }) => gl.setClearColor('#000000', 1)}
          >
            <CameraRig />
            <AvatarStage state={state} speechRef={speechRef} settings={settings} />
            {import.meta.env.DEV && <DebugProbe />}
          </Canvas>
        </div>
        {settings.hud && (
          <div className="plate-side">
            <HudPanel state={state} />
          </div>
        )}
        {settings.testCard && <TestCard />}
      </div>
    </div>
  );
}
