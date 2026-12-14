/**
 * AvatarModel — THE avatar, used inside every <Canvas>:
 *   - dashboard viewer (Avatar3D.jsx)
 *   - hologram plate on the tablet (hologram/HologramPlate.jsx)
 * so the PC and the hologram always show the same character with the same behaviour.
 *
 * Picks the realistic GLB model when one is configured and loads correctly,
 * otherwise the built-in procedural avatar (kept as the permanent fallback).
 *
 * Props
 *   expression   'happy' | 'sad' | 'angry' | 'neutral' | 'fear'
 *   activity     'idle' | 'listening' | 'thinking' | 'speaking'  (drives eyes / head / blinks)
 *   accentColor  emotion colour (procedural avatar glow)
 *   hologram     true on the black hologram stage (stronger rim light, no floor)
 *   interactive  pointer-follow + orbit controls (dashboard only)
 *   speechRef    (Stage 5) ref with live viseme weights for lip-sync
 *   onCapabilities(report)  what the model really supports
 */
import { Component, Suspense, lazy, useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import ProceduralAvatar from './ProceduralAvatar.jsx';
import { reportModelFailure, useAvatarSource } from './avatarSource.js';

// Loaded only when a GLB model is actually used, so the procedural-only page stays light.
const GlbAvatar = lazy(() => import('./GlbAvatar.jsx'));

class ModelErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    reportModelFailure(this.props.url, error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Spinning ring shown while a GLB model downloads (pure 3D, no DOM overlay). */
function Loader({ color }) {
  const ref = useRef();
  useFrame((_, d) => {
    if (ref.current) ref.current.rotation.z -= d * 3;
  });
  return (
    <mesh ref={ref} position={[0, 0.6, 0]}>
      <torusGeometry args={[0.5, 0.05, 12, 48, Math.PI * 1.4]} />
      <meshBasicMaterial color={color} />
    </mesh>
  );
}

/**
 * Lighting for realistic skin / eyes / hair. Uses an environment built from
 * light panels (no HDR download → works offline). On the hologram, black is
 * invisible, so strong back/rim lights keep dark hair and clothes visible.
 */
function RealisticLighting({ hologram, accentColor }) {
  return (
    <>
      <Environment resolution={128} frames={1}>
        <Lightformer form="rect" intensity={2.2} position={[2.5, 2, 4]} scale={[4, 3, 1]} />
        <Lightformer form="rect" intensity={0.8} position={[-4, 1, 3]} scale={[3, 3, 1]} color="#dbeafe" />
        <Lightformer form="rect" intensity={hologram ? 3 : 1.5} position={[0, 3, -4]} scale={[6, 2, 1]} />
        <Lightformer form="ring" intensity={0.6} position={[0, -2, 2]} scale={2} color="#fde68a" />
      </Environment>
      <directionalLight position={[-2.5, 3, -3]} intensity={hologram ? 3.2 : 1.6} color="#e0f2fe" />
      <directionalLight position={[2.5, 2.5, -3]} intensity={hologram ? 2.4 : 1.1} color={accentColor} />
    </>
  );
}

export default function AvatarModel({
  expression = 'neutral',
  activity = 'idle',
  accentColor = '#22d3ee',
  hologram = false,
  interactive = true,
  speechRef,
  onCapabilities,
}) {
  const source = useAvatarSource();

  useEffect(() => {
    if (source?.kind === 'procedural') onCapabilities?.({ kind: 'procedural', facialSupport: 'full', reason: source.reason, url: source.url });
  }, [source, onCapabilities]);

  if (!source || source.kind === 'checking') return <Loader color={accentColor} />;

  if (source.kind === 'glb') {
    return (
      <ModelErrorBoundary url={source.url}>
        <Suspense fallback={<Loader color={accentColor} />}>
          <RealisticLighting hologram={hologram} accentColor={accentColor} />
          <GlbAvatar url={source.url} expression={expression} activity={activity} speechRef={speechRef} onCapabilities={onCapabilities} />
        </Suspense>
      </ModelErrorBoundary>
    );
  }

  return <ProceduralAvatar expression={expression} activity={activity} speechRef={speechRef} accentColor={accentColor} hologram={hologram} interactive={interactive} />;
}
