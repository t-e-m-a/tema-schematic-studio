# TEMA Schematic Studio — Progress

Updated: 2026-11-27

## Implemented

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
- Three.js chunked InstancedMesh batches with shared state geometry across chunks, limited enclosed opaque cube culling, filters, orbit controls, camera presets, perspective/orthographic projection, and grid/axes positioned on the loaded schematic.
- Local resource-pack ZIP or Minecraft client JAR parsing in a Worker, blockstate variant and matching multipart selection, parent model/texture references, cuboid and element rotations, face UV regions/rotations, and per-face textures.
- Added **26.3 기본 텍스처** automatic loading: resolves the 26.3 release through Mojang's official version manifest, fetches the client JAR directly in the browser, verifies its SHA-1 from Mojang metadata, then parses assets in a Web Worker. Custom ZIP/JAR selection remains available. Nothing from the game is bundled or rehosted.
- Synthetic fixtures cover NBT roundtrip and unknown tags, multiword Litematic palette packing, negative dimensions, simultaneous replacement filters, Sponge v2/v3, Structure NBT, legacy AddBlocks preservation and resource pack variant lookup.

## Verification

- `npm test`: 10 tests passed.
- `npm run build`: passed; production output is in `dist/`.
- `npm run dev -- --host 127.0.0.1`: Vite starts successfully.
- Automatic Mojang manifest and client-JAR endpoints were checked for browser CORS access. The downloaded 26.3 client JAR SHA-1 matched Mojang metadata; a local parser smoke check resolved textures/models for common stone, wood, door, repeater, piston, hopper, and water states. Two test states did not resolve and the full block catalogue has not been verified.
- No real user schematic was loaded, and output has not been validated inside Minecraft/Litematica.

## Known limitations

- Legacy `.schematic` block ID and metadata-to-modern-state mappings are partial. Unchanged cells preserve original IDs/data; edited cells without a mapping cannot be exported.
- Multipart variants with random weighted alternatives, cullface/face occlusion, animated textures, biome tint, AO parity, the full Minecraft 26.3 model set and exact game lighting remain incomplete. Automatic 26.3 asset loading needs an internet connection to Mojang; browser/hosting policies that block direct Mojang fetches can use the custom pack file picker.
- Only single-region Sponge/Structure exports are supported. Multi-region input must be kept as Litematic for export.
- Materials are estimates. Rare multi-block behavior, waterlogged/source fluid rules and crafting/smelting recipe chains are not fully implemented.
- Entity/block entity/scheduled tick tags are retained in source NBT where possible, but coordinates and compatibility are not transformed or validated after edits.
- History covers replacement edits. Area selection, fill/copy/move/rotate, compare/merge, palette optimization and reset-to-original are not implemented.
- Viewer parsing/geometry construction still iterates on the main thread. Chunked instancing and limited cube culling are used, not greedy meshing or a render-distance budget. Very large projects can use substantial memory.
- Tests use generated synthetic files, not real Litematica/Minecraft fixtures.

## Next

1. Validate each writer against actual WorldEdit/Litematica/Minecraft files.
2. Add block entity coordinate transforms, richer legacy registry mapping and more model-state handling.
3. Add area/region tools and transform-aware history.
4. Move more viewer preparation off the main thread and profile large schematics.
5. Add comparison, merging and recipe-driven material calculation.
