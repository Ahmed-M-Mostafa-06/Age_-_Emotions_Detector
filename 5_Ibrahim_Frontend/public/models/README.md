# 3D models

Optional. Put a realistic GLB avatar here (e.g. `avatar.glb`) and set
`VITE_AVATAR_MODEL_URL=/models/avatar.glb` in `.env`, then restart START.bat.
Leave this folder empty to use the built-in procedural avatar.

## Export checklist (MetaPerson Creator, preset avatar)

1. Choose a realistic preset (not a selfie), adjust hair / outfit.
2. Export as **GLB**, with **blendshapes** enabled:
   - the facial set (MetaPerson calls it `mobile_51`) → expressions and blinks
   - **visemes** (`visemes_15`) → lip-sync in a later stage
3. Prefer a light export for the Samsung Tab A7: LOD with ≈50k triangles or fewer,
   textures 1024–2048 px, file ≤ ~15 MB.
4. Copy it here as `avatar.glb`, open the dashboard and read the line under the
   viewer, e.g. `51/52 ARKit blendshapes · 15/15 visemes · eye bones`.
   The browser console (`[avatar] Model capabilities`) lists any blendshape names
   that were not recognised, so they can be mapped in `src/components/avatar/faceRig.js`.

T-pose / A-pose exports are fine: the app relaxes the arms with bone rotations
(`src/components/avatar/poseRig.js`). A natural-pose export also works (detected, left as is).

Do not commit models whose licence does not allow redistribution.
