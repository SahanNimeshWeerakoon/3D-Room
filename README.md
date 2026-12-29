# Roomform Salon

A React and Three.js planner with local Blender assets. The starting room has interior dimensions of 17 ft × 10 ft 6 in × 10 ft (5.1816 m × 3.2004 m × 3.048 m).

## Start the site

With Node.js 24 installed, run `npm ci` on a fresh checkout, then `npm run dev`. Open [the planner](http://127.0.0.1:5183/). Use a WebGL 2 browser. All fonts, geometry, previews and lighting assets are served locally.

## Walk through the salon

First person starts just inside the door, facing the dressing tables. The standing eye level is twice the height of the first visible treatment bed, about 1.80 m in the original layout. The camera uses the model's original height as a fallback and stays below the ceiling.

- Hold **W / S** or **↑ / ↓** to walk forward or backward. Use **A / D** or **← / →** to step sideways. The direction follows your view.
- Click **Mouse look** or click with the center dot on empty space, then move the mouse to look around. Press **Esc** to release it. Two-finger trackpad scrolling and dragging empty space also turn the view.
- Center the dot on furniture. Hold the primary mouse button and move sideways to reposition it. Drag up to push it away or down to pull it closer. Release to place it. A move counts as one undo step.
- On a touchscreen, use the arrows to walk and swipe to look around. Aim, hold briefly and drag to move a piece.
- Press **F** or **Back to door** to return to the entrance.

## Design a layout

- Drag furniture from the Library or click a card to add it in an open area. On a phone, tap Library to open it and Edit to change a selected item.
- In Top view, drag a piece or nudge it with arrow keys. Use its round handle to turn it, or edit dimensions, position, elevation, angle, finish and orientation in the side panel.
- In Top view, drag empty space to pan. Scroll or pinch to zoom and press F to fit the room.
- The floor grid marks one foot. Magnetic snapping uses three-inch and 15-degree steps. Objects can overlap, so check clearances in Top view. Items that exceed the limits of the room are scaled to fit.
- In room lists all pieces, including hidden or locked items. Hidden items stay in the JSON file and are omitted from exported scenes.
- Room settings uses decimal feet. Window locations are measured from the left wall to each center in Top view. The doorway on the right is measured from the back wall.
- Changes save in this browser under the current site address. Export a JSON layout before switching browsers or ports. Open a saved JSON layout from the menu beside the project name. Use the same menu to rename, reset or empty the salon.
- Export also saves a PNG of the current view or a furnished GLB with all four walls. Screenspace effects, window lighting and edit guides are specific to the app.

## Files

- `public/*.glb` contains 13 individual models, a four-wall shell in `salon-room.glb` and a furnished cutaway in `salon-layout.glb`. The 15 movable pieces in the starting layout include two copies each of the chair and vanity. Furniture origins are at the center of the footprint on the floor, in meters.
- `blender/Salon.blend` contains the native source geometry as collection instances. Move an instance to move an entire piece. Use Object → Apply → Make Instances Real to edit an individual copy. The near walls and entry collection is hidden for the cutaway.
- `blender/Salon.png` is a Cycles render. `blender/placement.json` is the common starting arrangement used by Blender and the website.
- `blender/salon.py` builds the models and previews in Blender 5.3. On macOS with Blender in Applications, run `npm run models` to regenerate the native file, GLBs, thumbnail renders and `src/dimensions.json`. Save manual changes separately before regenerating. Use `npm run models -- --quick` to skip thumbnail renders.
- `src/room.ts` creates the editable shell. `src/viewport.ts` handles rendering and interaction, `src/walk.ts` manages first-person motion and `src/mirrors.ts` handles live reflections. `src/layout.ts` contains placement and layout data handling.

Dimensions of furniture, openings, and the arrangement are estimates from the photos. Check measurements before ordering or installing equipment. The vanity includes a built-in potted plant, and a larger copy of the standalone plant is included as an accent. People, packing materials and incidental supplies are omitted.

## Verification

Run `npm run build` for a static build in `dist/`. Then run `npm test` with Playwright Chromium or Google Chrome installed. The test serves the production build locally, exercises the editing and download flows, and closes that test server. Set `CHROMIUM` to a browser executable or `PLANNER_URL` to test a running instance.

The studio lighting map is the CC0 studio environment distributed with Blender, by Greg Zaal / Poly Haven. Inter is bundled through Fontsource under the SIL Open Font License.
