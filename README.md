# TEMA Schematic Studio

A browser-based Minecraft schematic viewer and editor. Schematic data is processed locally in the browser; it is not uploaded to a backend.

## Run locally

Requires Node.js 20 or newer.

```sh
npm install
npm run dev
```

Choose or drop `.litematic`, `.schem`, `.schematic`, or Java Structure `.nbt` files. After opening a schematic, click **26.3 기본 텍스처** to download the official Minecraft 26.3 client JAR directly from Mojang and extract the block models and textures locally in your browser (about 40 MB on first use). No Prism or Minecraft folder browsing is needed. Use **팩 파일** only for a custom resource pack ZIP or a different client JAR.

The vanilla game files are not bundled or rehosted by this repository. They are fetched from Mojang's official distribution host only after the user clicks the button, then processed in the browser. This requires an internet connection. A custom resource-pack ZIP can still be selected through **팩 파일**.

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

TEMA Schematic Studio is an unofficial project and is not approved by, associated with, or connected to Mojang or Microsoft. Minecraft assets remain Mojang/Microsoft property.
