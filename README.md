# 251123_MeshSculpter

MeshSculpter is a prototype toolkit for interactive mesh sculpting experiments, centered on brush-based vertex displacement, subdivision, undo/redo, and a drag-to-orbit camera for quick iteration.

## Features
- Three.js scene wired for sculpting a low-poly sphere with a raycast-driven brush.
- Brushes: Sculpt (normal displacement), Inflate/Deflate (ballooning), Blend (smooth/sharpen), Twist/Warp (1–45°), Smoothen/Sharpen actions, with size, strength, and falloff controls plus Out/In direction.
- Subdivide/Undivide (logic retained) with face-count guardrails, and an Erase button that resets to the default sphere while staying in undo/redo history.
- Undo/Redo stack, mesh stats (faces/vertices) in-panel, zoom-to-fit, center view, and wireframe overlay toggle.
- Materials: Clay (custom #ff8282), Light, and Dark presets with quick switching.
- Export OBJ and Screenshot buttons with relative-path builds for GitHub Pages.
- Floating, draggable dark neumorphic control panel with grouped action rows.

## Getting Started
1. Clone the repo: `git clone https://github.com/ekimroyrp/251123_MeshSculpter.git`
2. Install dependencies: `npm install`
3. Start the dev server: `npm run dev` (open the shown localhost URL)
4. Build for production: `npm run build`

## Controls
- Click-drag on empty canvas: orbit camera
- Right-click drag on empty canvas: pan camera
- Click-drag on mesh: sculpt using current brush settings
- Resolution: locked default sphere (subdivide to add detail; guarded at high face counts)
- Brushes: Sculpt, Inflate, Blend, Warp, with Out/In direction
- Displacement toggle: Out (positive) / In (negative)
- Strength: displacement amount (brush-strength slider)
- Size: brush radius on the mesh surface
- Falloff: softens displacement toward the brush edge
- Actions: Smoothen, Sharpen, Subdivide, Erase (reset), Undo, Redo, Zoom, Center, Screenshot, Export OBJ
- Wireframe toggle: show/hide overlaid wireframe
- Materials: Clay / Light / Dark

## Deployment
- **Local production preview:** `npm install`, then `npm run build -- --base=./` followed by `npm run preview` to inspect the compiled bundle.
- **Publish to GitHub Pages:** From a clean `main`, run `npm run build -- --base=./`. Checkout/create the `gh-pages` branch, copy the contents of `dist/` (and optionally add a `.nojekyll` marker) to the branch root, commit with a descriptive message, and `git push origin gh-pages`.
- **Live demo:** https://ekimroyrp.github.io/251123_MeshSculpter/
