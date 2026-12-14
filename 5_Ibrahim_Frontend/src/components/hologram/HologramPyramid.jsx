/**
 * Four-sided hologram pyramid renderer.
 *
 * 1. The avatar, HUD and effects live in an off-screen scene that is rendered
 *    ONCE per frame into a square texture (one avatar simulation, cheap).
 * 2. That texture is drawn on 4 quads arranged in a cross around an empty
 *    centre square, rotated so every head points outward, mirrored for the
 *    reflection, and clipped to its own pyramid face (triangular sector).
 * 3. Additive blending on pure black → black stays black (invisible in the
 *    reflection) and overlapping corners never hide each other.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Canvas, createPortal, useFrame, useThree } from '@react-three/fiber';
import { Sparkles, useFBO } from '@react-three/drei';
import * as THREE from 'three';
import ProceduralAvatar from '../avatar/ProceduralAvatar.jsx';
import { EMOTION_META } from '../../utils/emotionMapping.js';
import { computeLayout } from './hologramSettings.js';
import { drawHud, HUD_H, HUD_W } from './hologramHud.js';

// Off-screen framing (world units of the avatar scene)
const FRAME_CENTER_Y = 1.55;
const CAM_DISTANCE = 10.4;
const CAM_FOV = 34;

const panelVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const panelFragment = /* glsl */ `
  uniform sampler2D map;
  uniform float maskK;     // half-width of the face at the image's inner edge, in image widths
  uniform float useMask;
  uniform float inward;
  uniform float brightness;
  varying vec2 vUv;
  void main() {
    // distance from the screen centre grows from the inner edge (feet) outward
    float v = inward > 0.5 ? 1.0 - vUv.y : vUv.y;
    float edge = maskK + v - abs(vUv.x - 0.5);
    if (useMask > 0.5 && edge < 0.0) discard;
    vec4 c = texture2D(map, vUv);
    float feather = useMask > 0.5 ? smoothstep(0.0, 0.012, edge) : 1.0;
    gl_FragColor = vec4(c.rgb * brightness * feather, 1.0);
    #include <colorspace_fragment>
  }
`;

function HudPlane({ state }) {
  const canvas = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = HUD_W;
    c.height = HUD_H;
    return c;
  }, []);
  const texture = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [canvas]);
  const mat = useRef();

  useEffect(() => {
    const ctx = canvas.getContext('2d');
    const draw = () => {
      drawHud(ctx, state);
      texture.needsUpdate = true;
    };
    draw();
    // Redraw once web fonts are ready (first paint may use a fallback font).
    document.fonts?.ready?.then(draw).catch(() => {});
  }, [state, canvas, texture]);

  useEffect(() => () => texture.dispose(), [texture]);

  useFrame(({ clock }) => {
    if (!mat.current) return;
    mat.current.opacity = state?.status === 'loading' ? 0.6 + Math.sin(clock.elapsedTime * 6) * 0.4 : 1;
  });

  const width = 5.0;
  return (
    <mesh position={[0, 3.68, 0.4]}>
      <planeGeometry args={[width, (width * HUD_H) / HUD_W]} />
      <meshBasicMaterial ref={mat} map={texture} transparent toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
    </mesh>
  );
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

function AvatarStage({ state, showHud }) {
  const expression = state?.expression || 'neutral';
  const color = (EMOTION_META[expression] || EMOTION_META.neutral).color;
  return (
    <>
      <ambientLight intensity={0.55} />
      <hemisphereLight args={['#e0f7ff', '#0b1430', 1.2]} />
      <directionalLight position={[2.5, 5, 6]} intensity={2.6} />
      <directionalLight position={[-4, 2, 4]} intensity={1.1} color="#a5f3fc" />
      <pointLight position={[0, 2.5, -2.5]} intensity={14} distance={9} color={color} />
      <ProceduralAvatar expression={expression} accentColor={color} hologram interactive={false} />
      <OrbitRings color={color} loading={state?.status === 'loading'} />
      <Sparkles count={36} scale={[4.2, 5, 2]} position={[0, 1, 0]} size={3} speed={0.35} color={color} opacity={0.8} />
      {showHud && <HudPlane state={state} />}
    </>
  );
}

function Panel({ texture, panel, settings }) {
  const uniforms = useMemo(
    () => ({
      map: { value: texture },
      maskK: { value: 0 },
      useMask: { value: 1 },
      inward: { value: 0 },
      brightness: { value: 1.15 },
    }),
    [texture],
  );
  uniforms.maskK.value = panel.maskK;
  uniforms.useMask.value = settings.mask && settings.mode === 'pyramid' ? 1 : 0;
  uniforms.inward.value = settings.inward ? 1 : 0;

  return (
    <mesh position={[panel.x, panel.y, 0]} rotation={[0, 0, panel.rot]} scale={[panel.size * (settings.mirror ? -1 : 1), panel.size, 1]}>
      <planeGeometry args={[1, 1]} />
      <shaderMaterial
        vertexShader={panelVertex}
        fragmentShader={panelFragment}
        uniforms={uniforms}
        transparent
        blending={THREE.AdditiveBlending}
        depthTest={false}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

function PyramidRig({ state, settings, onLayout }) {
  const { size: viewport, gl } = useThree();
  const layout = useMemo(() => computeLayout(viewport.width, viewport.height, settings), [viewport.width, viewport.height, settings]);

  useEffect(() => {
    onLayout?.(layout);
  }, [layout, onLayout]);

  const dpr = gl.getPixelRatio();
  const texSize = THREE.MathUtils.clamp(Math.round(((layout.panels[0]?.size || 512) * dpr) / 64) * 64, 256, 1024);
  const fbo = useFBO(texSize, texSize, { samples: 4 });

  const offScene = useMemo(() => {
    const s = new THREE.Scene();
    s.background = new THREE.Color('#000000');
    return s;
  }, []);
  const offCam = useMemo(() => {
    const c = new THREE.PerspectiveCamera(CAM_FOV, 1, 0.1, 100);
    c.position.set(0, FRAME_CENTER_Y, CAM_DISTANCE);
    c.lookAt(0, FRAME_CENTER_Y, 0);
    return c;
  }, []);

  useFrame(({ gl: renderer, scene, camera }) => {
    renderer.setRenderTarget(fbo);
    renderer.clear();
    renderer.render(offScene, offCam);
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }, 1);

  return (
    <>
      {createPortal(<AvatarStage state={state} showHud={settings.hud} />, offScene)}
      {layout.panels.map((p) => (
        <Panel key={p.key} texture={fbo.texture} panel={p} settings={settings} />
      ))}
    </>
  );
}

export default function HologramPyramid({ state, settings, onLayout }) {
  return (
    <Canvas
      className="pyramid-canvas"
      orthographic
      camera={{ position: [0, 0, 10], zoom: 1, near: 0.1, far: 100 }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => gl.setClearColor('#000000', 1)}
    >
      <PyramidRig state={state} settings={settings} onLayout={onLayout} />
    </Canvas>
  );
}
