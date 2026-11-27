# TEMA Schematic Studio

A browser-based Minecraft schematic viewer and editor. Schematic data is processed locally in the browser; it is not uploaded to a backend.

## Run locally

Requires Node.js 20 or newer.

```sh
npm install
npm run dev
```

Choose or drop `.litematic`, `.schem`, `.schematic`, or Java Structure `.nbt` files. After opening a schematic, use **26.3 바닐라 적용** and select the vanilla Minecraft **26.3 client JAR** (`.minecraft/versions/26.3/26.3.jar`) to load its block models and textures. A resource-pack ZIP is also accepted.

The vanilla game assets are not bundled in this repository. This keeps the GitHub Pages download small and lets you load the exact local game assets. In the default Windows Minecraft Launcher installation, the JAR is under `%AppData%\\.minecraft\\versions\\26.3\\26.3.jar`; if that folder is missing, start Minecraft 26.3 once in the Launcher first. For Prism Launcher, choose the JAR from its Minecraft version files or use a compatible vanilla resource-pack ZIP.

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
- Searchable block counts, per-block coordinate CSV, CSV/JSON lists, material estimates, inventory/shortage tracking, clipboard copy, Region/layer filtering, camera presets, perspective/orthographic projection, and block visibility controls.
- Multi-rule simultaneous replacement preview, state filters, Region/layer constraints, block-state preview, apply/cancel, Undo/Redo.
- Local resource pack ZIP parsing and supported variant model cuboids/face textures in a Three.js chunked instanced viewer.

## Current limits

This is a functional editor foundation, not every feature from the full specification. Resource pack multipart variants, element/UV rotations, all Minecraft models and a built-in texture library are incomplete. Legacy numeric ID mappings do not cover all old blocks. Sponge/Structure formats represent one region, so multi-Region export is rejected. Materials are estimates; crafting chains, uncommon multi-block rules and exact fluid source requirements are not fully modeled. Entity and block entity NBT are retained where possible but not transformed or validated against edited blocks. Rendering uses chunk instancing and limited opaque block culling, not greedy meshing; very large projects may use substantial memory. Area selection, region move/rotate, compare/merge,  and complete state validation remain unimplemented. Synthetic tests pass, but this project has not been validated against a real Litematica/Minecraft installation.
