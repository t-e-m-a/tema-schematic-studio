# TEMA Schematic Studio — Progress

Updated: 2026-11-27

Follow-up update: 2026-11-28

Follow-up update: 2026-11-28 (controls and selection)

Follow-up update: 2026-11-28 (viewer interaction and information panels)

Follow-up update: 2026-11-28 (vanilla entity model rendering)

Follow-up update: 2026-11-28 (entity rendering accuracy)

Follow-up update: 2026-11-28 (vanilla entity UV mapping)

Follow-up update: 2026-11-28 (entity browser, relationships, and bundled packs)

Follow-up update: 2026-11-28 (entity picking and information UI)

Follow-up update: 2026-11-28 (entity coordinate and selection crash fixes)

Follow-up update: 2026-11-28 (Litematic coordinate origins and entity pose)

Follow-up update: 2026-11-28 (entity and sign alignment root-cause fix)

Follow-up update: 2026-11-28 (model transforms and outlier positions)

Follow-up update: 2026-11-28 (real schematic passenger coordinates, pose order, and hitboxes)

## Implemented

- Clicking a rendered entity selects it independently of blocks and opens a dedicated details panel with exact decimal coordinates, floored block coordinates, yaw/pitch, UUID, Region, and expandable raw entity NBT. The schematic bounds define the camera orbit/reset target. Litematic entity `Pos` is relative to each Region's `Position` origin; negative `Size` changes the packed-block minimum, not the entity origin. Entity model parts use Minecraft-compatible pose-matrix Euler order `XYZ` in Three.js. There are no generic half-block offsets. For the supplied schematic, the bamboo raft and iron golem have schematic-space positions, while the nested Breeze passenger retained original world coordinates. When a nested passenger is outside all Regions and its vehicle is inside, passenger position is normalized using the vehicle origin and expected boat seat height; raw source NBT is not changed. Breeze, iron golem, and boat/raft selection bounds use their Java hitbox dimensions; other modeled entities use their transformed model geometry. Sign text overlays and detail-panel text are disabled. Bamboo raft and chest raft IDs map to vanilla boat model assets. Saved yaw is applied to the model root; pitch rotates a named head pivot for living models or the root for headless models. Selecting an entity displays a small axis gizmo at the exact NBT Pos, distinct from its containing block.
- Entity detail JSON formatting safely handles NBT long integers and typed arrays, avoiding a React render exception when selecting entities with 64-bit tags. Invalid or extreme entity model geometry falls back to an invisible safe picking proxy instead of entering scene geometry.
- Added a searchable entity browser, category visibility toggles, passenger/leash relationship lines, coordinate/UUID clipboard actions, Region-bound warnings, and save-time entity NBT round-trip comparison.
- Bundled the supplied Prime HD, Vanilla Tweaks, Redstone Tweaks and TEMA packs as numbered `.part-NNN` files under `public/resourcepacks/`; the browser reassembles each ZIP in memory. The browser applies them over Minecraft 26.3 vanilla assets in this low-to-high order: Prime HD, RT, VT, TEMA. RT `.rpo` conditions and configured fallbacks are resolved before rendering; TEMA font assets are removed. No resource-pack selection control was added. The left project sidebar collapses horizontally. Sign text is no longer drawn in the 3D view; its NBT remains preserved.

- React + TypeScript + Vite static application, dark responsive editor layout, custom favicon, README, GitHub Pages workflow and deployment guide.
- Browser-side NBT parser/writer for primitive, list, compound and array tags; compressed and uncompressed inputs; modified UTF-8 and dynamic output buffer.
- `.litematic` read/write, multi-Region data, tight LSB-first BlockStates packing across long boundaries, negative signed dimensions, metadata, unknown NBT preservation and original download.
- Sponge `.schem` v1/v2 direct schema and v3 nested schema import; edits export as valid v2 or v3 based on input structure. Palette state strings and VarInt data are supported.
- Java Structure `.nbt` import/export, including size, palettes, sparse block records, block-entity NBT retention and unknown root tags.
- Best-effort legacy `.schematic` import/export. Unchanged blocks retain exact original numeric ID and metadata, including 12-bit AddBlocks values. Changed blocks use a limited conversion table; unknown edited states stop export with a clear error.
- File parsing in a cancellable Web Worker; project/Region dimensions and block counts; DataVersion, editable author/description and warnings.
- Block search/list, counts, ratio, CSV/JSON, coordinate CSV, visibility/isolation, double-click details and X/Y/Z layer filtering.
- Materials estimates for common door/bed halves, double slabs, wall variants, crops and selected technical/fluid states; stack sizes, owned counts, shortage, gathering checks, CSV/TXT and clipboard copy.
- Simultaneous multi-rule replacement planning against the original palette, source property filters, Region/layer constraints, target state modes, preview by Region and block ID, apply/cancel and sparse Undo/Redo.
- Replaced the partial hand-written block renderer with `block-model-renderer` 3.3. Its scene pipeline resolves blockstates and multipart models, culls faces against neighbors, shapes fluids and waterlogged blocks, handles transparency and lighting, optimizes geometry and sorts translucent surfaces as the camera moves. Kept a separate invisible instanced picking layer so block inspection still works.
- Included the renderer library's MPL-2.0 license under `public/licenses/`.
- Added **26.3 기본 텍스처** automatic loading: resolves the release through Mojang official version metadata, fetches the client JAR directly in the browser, verifies its SHA-1, and passes assets to the model renderer. No game JAR is bundled or rehosted. Four supplied resource-pack ZIPs are loaded as overlays.
- Added coordinate de-duplication across overlapping Regions before rendering to avoid identical meshes fighting for depth. Disabled renderer random model offsets and applied a small polygon offset to translucent surfaces as a Z-fighting mitigation.
- Added held WASD camera movement and Page Up/Page Down layer stepping. Editing the layer number no longer switches the visibility mode to “current only”.
- Generated block and item list icons from the selected Minecraft pack through the model renderer, using lazy visibility loading.
- Added IndexedDB session recovery for the edited schematic and loaded resource pack. The original file bytes are stored separately to preserve the original-download action after reload.
- Passed Litematic/Structure/Sponge/Legacy block entity NBT into the model renderer when it can draw that block entity. General entity NBT stays in the source export path and is rendered through the entity-model pipeline described below.
- Added block ID autocomplete from the loaded pack ZIP central directory and schematic palette. Selecting one block now opens a single-cell replacement control in its info panel, and the change is included in Undo/Redo.
- Replaced generic proxy entities with vanilla entity-model geometry from the versioned `minecraft-entity-models` dataset. The renderer applies bone hierarchy poses, cube UVs/mirroring/growth, entity yaw and the active resource-pack textures, then batches geometry by texture. It supports baby model layers, boat/chest-boat variants, cat/wolf/frog/axolotl texture variants, and common conditional/tinted passes.
- Entity model handling now honors inherited/overridden per-bone texture sizes and each layer/pass render type (cutout, solid, translucent, emissive/eyes, additive energy, and depth-offset). It reads entity yaw and pitch (pitch goes to a head pivot when present, otherwise to the model root), applies Minecraft-compatible pose-matrix rotations (`XYZ` Euler order in Three.js), adds custom-name billboards, renders item and text display entities with pack-rendered item icons/text, and reports unsupported/missing vanilla model assets through the existing render status. Item-frame facing and item rotation are applied to the displayed icon.
- Replaced generic Three.js box UV assumptions with vanilla `ModelPart.Cube` face vertex/UV mapping, including each face's orientation and mirrored-cube vertex order. The prior mapping assigned incorrect rectangles to top/bottom and oriented faces, which distorted the minecart body/floor texture and other entity cubes.
- Virtualized fixed-height block and material lists and changed picker cell bookkeeping from nested coordinate arrays to shared `raw` positions plus compact typed source indices. This reduces per-block JavaScript object overhead while keeping the same full-cell hit selection.
- The first visit now loads saved resources if available, otherwise it automatically fetches Minecraft 26.3 textures and shows a centered loading overlay in the schematic viewport. Resource-pack selection buttons were removed.
- Layer stepping retains the current camera position/target. Removed the extra view presets and model/help overlays; the remaining camera button is **시점 초기화**. WASD movement is faster; Space and Shift move vertically. OrbitControls maps left-drag to rotate and right-drag to screen-space pan; camera position and target are preserved when the scene refreshes.
- Selected-block details now show a larger resource-pack-rendered block icon. Chest/hopper-like block entity `Items` lists display item icons, IDs/names and counts in the info panel.
- Sign text rendering and sign text details are disabled by request; original sign NBT is retained.
- Synthetic fixtures cover NBT roundtrip and unknown tags, multiword Litematic palette packing, negative dimensions, simultaneous replacement filters, Sponge v2/v3, Structure NBT, legacy AddBlocks preservation and resource pack variant lookup.

## Verification

- `npm test`: 10 tests passed.
- `npm run build`: passed; production output is in `dist/`.
- New renderer compiles into a separate production chunk. The 26.3 JAR download and SHA-1 were verified earlier; the new scene pipeline has not yet been exercised against a real user schematic in a browser.
- `npm run build` passed after the 2026-11-28 renderer, control, icon, entity-NBT and IndexedDB changes. Z-fighting mitigations are code-level and have not been visually checked with the user's waterlogged stair/glass/water/slime schematic.
- `npm run build` passed after the subsequent 2026-11-28 autocomplete, single-block replacement, auto-texture loading, entity proxy rendering, sign text, container contents and camera-control changes.
- `npm run build` passed after adding the entity browser, connection lines, refined model click targets, selection highlight, save-time entity NBT comparison, and the five-layer default resource stack. Entity click selection has not yet been manually checked against a real schematic in the browser.
- `npm run build` passed after replacing entity proxy shapes with textured vanilla model geometry and state-aware passes. The real upstream JSON/texture fetch and rendered output still need a browser check with a schematic containing entities.
- `npm run build` passed after entity pass/render-type, bone texture inheritance, pitch, item/text display and name-tag changes. A real schematic containing these cases still needs visual inspection.
- `npm run dev -- --host 127.0.0.1`: Vite starts successfully.
- Automatic Mojang manifest and client-JAR endpoints were checked for browser CORS access. The downloaded 26.3 client JAR SHA-1 matched Mojang metadata; a local parser smoke check resolved textures/models for common stone, wood, door, repeater, piston, hopper, and water states. Two test states did not resolve and the full block catalogue has not been verified.
- No real user schematic was loaded, and output has not been validated inside Minecraft/Litematica.

## Known limitations

- Legacy `.schematic` block ID and metadata-to-modern-state mappings are partial. Unchanged cells preserve original IDs/data; edited cells without a mapping cannot be exported.
- The renderer handles many more vanilla model features, but exact game equivalence is not promised; resource-pack extensions, modded blocks and some in-game rendering behaviors can differ. Automatic 26.3 loading needs an internet connection to Mojang; if direct access is blocked, the built-in pack stack cannot be loaded until the client JAR fetch succeeds.
- Some coincident translucent/waterlogged faces may still flicker. Transparent polygon offset and Region overlap removal reduce common cases, but visual validation on the reported schematic is still needed.
- Entity geometry and textures use the extracted vanilla model dataset, with NBT-based static yaw, baby selection, common variants and render passes. Passenger/leash links are drawn as simple lines when their NBT contains usable coordinates, but riding transforms are not simulated. This is not a live Minecraft entity renderer: AI, tick-based animation, interpolation, armor/held equipment attachment, player skin layers, many display transformations, and exact in-game render ordering are not simulated. The available extracted geometry dataset is 26.1.2, so exact 26.3 parity is unverified. Model JSON and textures need internet access. Dropped items, item frames and text displays get lightweight 3D billboard previews; item-frame backing, block displays and interaction with other entities are not fully modeled. Container contents remain in the selected block info panel rather than floating in 3D containers.
- Only single-region Sponge/Structure exports are supported. Multi-region input must be kept as Litematic for export.
- Materials are estimates. Rare multi-block behavior, waterlogged/source fluid rules and crafting/smelting recipe chains are not fully implemented.
- Entity/block entity/scheduled tick tags are retained in source NBT where possible. Entity model previews use stored decimal positions and yaw; pitch is applied to the head pivot or root according to the model, without pitching a living entity body that has a head part. Entity coordinates, AI state and compatibility are not transformed or simulated after edits.
- IndexedDB browser persistence can be removed by the browser/user or fail under storage quota restrictions; downloads remain necessary for backups.
- History covers replacement edits. Area selection, fill/copy/move/rotate, compare/merge, palette optimization and reset-to-original are not implemented.
- Viewer input preparation and scene construction run in the main browser thread, with the renderer yielding between work slices. Picking uses an extra instanced cell-box layer. Very large projects can use substantial memory.
- Tests use generated synthetic files, not real Litematica/Minecraft fixtures.

## Next

1. Validate each writer against actual WorldEdit/Litematica/Minecraft files.
2. Add block entity coordinate transforms, richer legacy registry mapping and more model-state handling.
3. Add area/region tools and transform-aware history.
4. Move more viewer preparation off the main thread and profile large schematics.
5. Add comparison, merging and recipe-driven material calculation.

- `npm run build` passed after analyzing the supplied `Wireless Pearl Chamber.litematic`: the raft's own position is `[2.947499990463257, 1.25, 2.5]`, while its nested Breeze passenger NBT retains `[152.94749999046326, -35.25, 172.5]`; the Region origin is `[0,0,0]` and no `EnclosingOrigin` is present. Updated passenger localization to derive the integer translation from the in-schematic vehicle and seat position. Corrected Euler order to `XYZ` (Three.js) to match Minecraft's Z→Y→X matrix application and added exact vanilla-size picking AABBs for the Breeze (0.6 × 1.77), iron golem (1.4 × 2.7), and boats/rafts (1.375 × 0.5625). Build passed. No manual browser or in-game Litematica playback was run.

- `npm run build` passed after showing four decimal places in the entity list, retaining the full NBT double in the model and detail panel, marking the selected entity's exact NBT origin, and applying saved pitch to the correct model pivot. The supplied golem position remains `[1.012499988079071, 3.0625, 2.112500011920929]`; its containing block is still `[1, 3, 2]`.
