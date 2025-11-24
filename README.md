# 251123_MeshSculpter

MeshSculpter is a prototype toolkit for interactive mesh sculpting experiments, centered on brush-based vertex displacement, simple subdivision controls, and a drag-to-orbit camera for quick iteration.

## Features
- Three.js scene wired for sculpting a low-poly sphere with a raycast-driven brush
- Resolution dropdown with three subdivision levels to add surface detail
- Default brush displaces vertices along normals with strength, size, and falloff controls
- Add/Sub toggle for positive or negative displacement and orbit-only dragging off-mesh
- Floating, draggable dark neumorphic control panel with orange highlights

## Getting Started
1. Clone the repo: `git clone https://github.com/ekimroyrp/251123_MeshSculpter.git`
2. Install dependencies: `npm install`
3. Start the dev server: `npm run dev` (open the shown localhost URL)
4. Build for production: `npm run build`

## Controls
- Click-drag on empty canvas: orbit camera
- Right-click drag on empty canvas: pan camera
- Click-drag on mesh: sculpt using current brush settings
- Resolution: Level 1 (base), Level 2, Level 3 subdivision
- Brush: Default (normal displacement)
- Displacement toggle: Add (positive) / Sub (negative)
- Strength: displacement magnitude
- Size: brush radius on the mesh surface
- Falloff: softens displacement toward the brush edge
- Wireframe toggle: show/hide overlaid wireframe
