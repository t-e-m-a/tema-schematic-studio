# TEMA Schematic Studio

A browser-based Minecraft schematic viewer and editor. Schematic data is processed locally in the browser; it is not uploaded to a backend.

## Run locally

Requires Node.js 20 or newer.

```sh
npm install
npm run dev
```

On first visit, the app downloads the official Minecraft 26.3 client JAR and loads the bundled resource packs in this order: Prime’s HD → Redstone Tweaks → Vanilla Tweaks → TEMA. Later packs override matching files from earlier packs; the vanilla client assets remain the base layer. The supplied pack ZIPs are stored as sequential `.part-000`, `.part-001` files under `public/resourcepacks/` to keep each GitHub file within upload limits; the app fetches and reassembles each pack in memory before rendering. Keep every part name and number intact. No pack-selection button is shown. The loading state appears in the center of the schematic view. The saved vanilla JAR is reused after reload. The project sidebar collapses horizontally to a narrow control strip. The first visit downloads roughly 40 MB of vanilla assets plus the four bundled compressed packs (about 27 MB). Choose or drop `.litematic`, `.schem`, `.schematic`, or Java Structure `.nbt` files.

The vanilla game JAR is fetched from Mojang’s official distribution host and processed in the browser; it is not bundled in the repository. This requires an internet connection. The user-provided resource packs are bundled as numbered `.part-NNN` files under `public/resourcepacks/`, fetched and reassembled automatically in the browser; keep all parts together and do not rename them. The app does not show resource-pack controls. RT is resolved using the supplied `RT 2.5.5.zip.rpo` option settings, including conditional files and fallbacks. TEMA font assets are excluded so they do not replace Minecraft's UI fonts. The supplied RT and TEMA `pack.mcmeta` files each declare `max_format: 88`; the web renderer reads available assets, but their in-game compatibility metadata is not rewritten.

## Build and checks

```sh
npm test
npm run build
npm run preview
```

`dist/` is a static site. For the step-by-step GitHub Pages setup, see [GITHUB_PAGES.md](./GITHUB_PAGES.md). The repository includes a GitHub Actions workflow that builds and deploys when `main` is updated. Set the repository Pages source to **GitHub Actions**.

## Implemented

- Litematic NBT read/write, multi-Region viewing, tightly packed block-state palettes, metadata editing, unknown NBT preservation, counts and warnings.
- Sponge `.schem` v1/v2 direct schema and v3 nested schema reading; writes native Sponge v2 or v3 based on the input root form.
- Java Structure `.nbt` reading and writing, retaining root tags and block entity data where possible.
- Best-effort legacy `.schematic` numeric ID import/export. Unchanged block IDs and metadata bytes are preserved exactly. A limited block mapping is used for edited blocks; a block with no mapping stops export with a visible error instead of silently becoming another block.
- Searchable block counts, per-block coordinate CSV, CSV/JSON lists, material estimates, inventory/shortage tracking, clipboard copy, Region/layer filtering, perspective/orthographic projection, and block visibility controls.
- Native Minecraft-rendered block and item icons generated from the active resource pack. WASD moves the camera; Page Up/Page Down step through layers. Editing the numeric layer value keeps the selected layer visibility mode.
- Block and material lists use fixed-row virtualization, so only visible rows and their icons are mounted. The picking layer references compact per-block indices instead of retaining a JavaScript coordinate tuple for every block.
- Block ID autocomplete uses block states discovered in the loaded pack and schematic. Selecting a block in the 3D viewer opens a one-block replacement control in its information panel; it shares Undo/Redo history.
- The left entity browser lists and searches entities, toggles their visibility by category, and shows passenger/leash links in 3D. Litematic entity `Pos` values are translated from each Region's `Position` origin (the packed-block minimum can differ for negative Region sizes); entity models, nameplates, and display text use entity coordinates without an arbitrary half-block offset. Nested passengers left at original world coordinates are localized relative to their vehicle when the result falls inside the schematic; the source NBT itself is not rewritten. Sign text is not drawn in the 3D view. Saved yaw is applied to the entity model; pitch rotates the head pivot on models with a head, and the full root on headless models. Selecting an entity shows a small axis marker at the exact NBT position, separate from its containing block coordinate. Click a rendered entity to open a dedicated information panel with its exact decimal position, containing block coordinates, yaw/pitch, UUID, Region, and expandable raw entity NBT; 64-bit NBT values are formatted safely. Breeze, iron golem, and boat/raft click boxes use their Java hitbox dimensions; other rendered entities use their model geometry for picking. Invalid entity model geometry falls back to a safe invisible picking proxy. The initial orbit target and Home/시점 초기화 target use the schematic-wide bounds. Entity selection is raycast separately from block selection.
- Saving reparses the produced file and compares entity-list NBT trees before downloading; the status bar reports preservation or a mismatch. Entity positions outside all Region bounds are flagged.
- NBT entities use vanilla model-part geometry and UVs with textures from the active Minecraft resource pack. Model-backed entities use their rendered cuboids as the click target, while unsupported entities fall back to a box proxy. The models are merged by texture before drawing. Exact entity position, yaw and pitch (head pivot for living models, root for headless models), baby models where present, common texture variants, and several NBT-driven render passes are used. Selected chest/hopper-like block entities show their stored item names, icons and counts in the information panel. Sign text is not rendered or shown in block details; its NBT remains preserved.
- The current edited schematic and vanilla base JAR are saved in browser IndexedDB and restored after a page reload; the app-bundled resource-pack overlays are fetched again from the static site. The original schematic bytes are kept separately for the original-download action.
- Region overlaps are de-duplicated by world coordinate before rendering. Waterlogged/transparent materials receive a small polygon offset to reduce coincident surface flicker. Block entity NBT is passed into block models where the renderer supports it.
- Multi-rule simultaneous replacement preview, state filters, Region/layer constraints, block-state preview, apply/cancel, Undo/Redo.
- Minecraft block rendering through `block-model-renderer`: blockstate and multipart resolution, neighbor-aware face culling, piston variants, fluids/waterlogging, cutout/translucent handling, scene lighting, geometry optimization and camera-aware transparent sorting. Block selection uses a separate invisible picking layer.
- Automatic Minecraft 26.3 client asset loading from Mojang official endpoints; the vanilla client JAR is not included in this repository. The center of the schematic view shows loading progress.

## Current limits

The viewer uses a dedicated Minecraft model renderer. It substantially improves blockstates, pistons, partial shapes, face culling, fluids, transparency and lighting. Coincident faces can still appear for some combinations of translucent or waterlogged models; browser rendering cannot guarantee exact game output. Entity geometry comes from the extracted vanilla model dataset (26.1.2) and uses textures from the active pack; 26.3 model-data parity is not verified. Bone texture overrides, common render passes and variants, yaw, pitch, and baby models, item/text display previews, item-frame contents, and custom name labels are interpreted. Entity cuboids use vanilla `ModelPart.Cube` face vertices and per-face UV orientation, including the cart texture atlas and mirrored geometry; compound model-part Euler rotations follow Minecraft's pose-matrix order. This remains a static schematic preview, not Minecraft's live entity simulation: AI, tick-based animation, interpolation and animated rider transforms are not simulated; passenger positions left at world coordinates are normalized relative to the vehicle when they can be placed inside the schematic, and leash/passenger relationships are shown as simple lines when their NBT provides coordinates. Armor/held equipment attachment, custom player skins, and many display transforms are not reproduced exactly. Some uncommon entities may have no model. Entity model definitions are fetched from `assets.mcasset.cloud` at runtime, so an internet connection is required. Selected container contents are shown in the information panel; contents are not drawn as floating 3D items. Sign text overlays are disabled; sign block/entity NBT remains preserved in the source file. Entity and block entity NBT remain in the source-format export path, while supported block entity models receive their NBT for rendering; edits do not transform or validate entity coordinates or block compatibility. Browser storage can be cleared by the user or browser, so download important work as well. Legacy numeric ID mappings do not cover all old blocks. Sponge/Structure formats represent one region, so multi-Region export is rejected. Materials are estimates; crafting chains, uncommon multi-block rules and exact fluid source requirements are not fully modeled. Very large files may use substantial browser memory. Area selection, region move/rotate, compare/merge, and complete state validation remain unimplemented. Synthetic tests use generated fixtures; real in-game validation is pending.

Entity geometry source: [InventivetalentDev/minecraft-entity-models](https://github.com/InventivetalentDev/minecraft-entity-models). The app fetches model JSON at runtime and does not bundle model or texture assets.

TEMA Schematic Studio is an unofficial project and is not approved by, associated with, or connected to Mojang or Microsoft. Minecraft assets remain Mojang/Microsoft property.

The 3D model pipeline uses [`block-model-renderer`](https://github.com/ewanhowell5195/block-model-renderer) under MPL-2.0; its license text is included at [`public/licenses/block-model-renderer-MPL-2.0.txt`](./public/licenses/block-model-renderer-MPL-2.0.txt).
