/**
 * Avatar3D — interactive 3D viewer on the dashboard.
 *
 * The character itself comes from avatar/AvatarModel.jsx, the SAME component the
 * hologram uses: a realistic GLB model when VITE_AVATAR_MODEL_URL is set and the
 * file loads, otherwise the built-in procedural avatar.
 * The expression prop comes from the centralized emotion mapping; `activity`
 * ('idle' | 'listening' | 'thinking' | 'speaking') drives eyes, head and blinks.
 */
import { useEffect } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import AvatarModel from './avatar/AvatarModel.jsx';

/** Aim the camera at the avatar when OrbitControls is disabled (hologram view). */
function StaticCamera() {
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    camera.position.set(0, 0.7, 9.2);
  }, [camera]);
  useFrame(() => camera.lookAt(0, 0.55, 0));
  return null;
}

function Lights({ accentColor, hologram }) {
  return (
    <>
      <hemisphereLight args={['#cfe8ff', '#0b1430', hologram ? 0.9 : 0.75]} />
      <directionalLight
        position={[3, 6, 5]}
        intensity={2.1}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-3}
        shadow-camera-right={3}
        shadow-camera-top={4}
        shadow-camera-bottom={-3}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-4, 2, 3]} intensity={0.55} color="#a5f3fc" />
      <pointLight position={[0, 2.4, -2.5]} intensity={hologram ? 10 : 7} distance={8} color={accentColor} />
    </>
  );
}

export default function Avatar3D({
  expression = 'neutral',
  activity = 'idle',
  accentColor = '#22d3ee',
  hologram = false,
  interactive = true,
  speechRef,
  onCapabilities,
  className = '',
  ariaLabel,
}) {
  return (
    <div className={`avatar-canvas ${className}`} role="img" aria-label={ariaLabel || `3D avatar showing a ${expression} expression`}>
      <Canvas
        shadows="percentage"
        dpr={[1, 1.75]}
        camera={{ position: [0, 0.95, 7.9], fov: 34 }}
        gl={{ antialias: true, alpha: !hologram }}
        onCreated={({ gl, scene }) => {
          if (hologram) scene.background = null;
          gl.setClearColor('#000000', hologram ? 1 : 0);
        }}
      >
        <Lights accentColor={accentColor} hologram={hologram} />
        <AvatarModel
          expression={expression}
          activity={activity}
          accentColor={accentColor}
          hologram={hologram}
          interactive={interactive}
          speechRef={speechRef}
          onCapabilities={onCapabilities}
        />
        {!interactive && <StaticCamera />}
        {interactive && (
          <OrbitControls
            target={[0, 0.5, 0]}
            enablePan={false}
            enableZoom
            minDistance={4.5}
            maxDistance={10}
            minAzimuthAngle={-0.75}
            maxAzimuthAngle={0.75}
            minPolarAngle={1.05}
            maxPolarAngle={1.75}
            enableDamping
            dampingFactor={0.08}
            rotateSpeed={0.6}
          />
        )}
      </Canvas>
    </div>
  );
}
