import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { PreparedAssets } from 'block-model-renderer'

type EntityEntry = { id: string; position: [number, number, number]; yaw?: number; pitch?: number; data?: Record<string, any> }
type ModelPart = { texture?: number[]; pose?: { offset?: number[]; rotation?: number[]; scale?: number[] }; cubes?: { origin: number[]; size: number[]; uv: number[]; mirror?: boolean; grow?: number[] }[]; children?: Record<string, ModelPart> }
type EntityLayer = { texture?: number[]; textureLocation?: string; render?: string; root: ModelPart }
type EntityModel = { id: string; layers?: Record<string, EntityLayer>; transform?: Record<string, number[]>[]; passes?: { layer: string; textureLocation?: string; render?: string; when?: string; tint?: string }[] }
type ModelLibrary = { readTexture: (assets: PreparedAssets, path: string) => Promise<{ image: unknown } | null>; renderItem: (args: { id: string; assets: PreparedAssets; width: number; height: number }) => Promise<HTMLCanvasElement | OffscreenCanvas> }

const DATA_VERSION = '26.1.2'
const MODEL_BASE = `https://assets.mcasset.cloud/${DATA_VERSION}/entity-models/minecraft/`
const modelCache = new Map<string, Promise<EntityModel | null>>()
const textureCache = new WeakMap<object, Map<string, Promise<THREE.Texture | null>>>()
const itemCanvasCache = new WeakMap<object, Map<string, Promise<HTMLCanvasElement | OffscreenCanvas | null>>>()
const dyeColors = [0xf9fffe,0xf9801d,0xc74ebd,0x3ab3da,0xfed83d,0x80c71f,0xf38baa,0x474f52,0x9d9d97,0x169c9c,0x8932b8,0x3c44aa,0x835432,0x5e7c16,0xb02e26,0x1d1d21]

function modelPath(id: string) {
  const bare = id.replace(/^minecraft:/, '')
  const boat = /^(oak|spruce|birch|jungle|acacia|cherry|dark_oak|mangrove|bamboo|pale_oak)_(chest_)?boat$/.exec(bare)
  if (boat) return `${boat[2] ? 'chest_boat' : 'boat'}/${boat[1]}`
  return bare
}

function getModel(id: string) {
  const path = modelPath(id)
  let pending = modelCache.get(path)
  if (!pending) {
    pending = fetch(`${MODEL_BASE}${path}.json`).then(async response => {
      if (!response.ok) return null
      return await response.json() as EntityModel
    }).catch(() => null)
    modelCache.set(path, pending)
  }
  return pending
}

function texturePath(location: string) {
  const [namespace, path] = location.includes(':') ? location.split(':', 2) : ['minecraft', location]
  return `assets/${namespace}/textures/${path.replace(/^textures\//, '').replace(/\.png$/, '')}.png`
}

async function getTexture(assets: PreparedAssets, library: ModelLibrary, location: string) {
  let map = textureCache.get(assets)
  if (!map) { map = new Map(); textureCache.set(assets, map) }
  const path = texturePath(location)
  let pending = map.get(path)
  if (!pending) {
    pending = library.readTexture(assets, path).then(data => {
      if (!data) return null
      const texture = new THREE.Texture(data.image as THREE.Texture['image'])
      texture.colorSpace = THREE.SRGBColorSpace
      texture.magFilter = THREE.NearestFilter
      texture.minFilter = THREE.NearestMipmapNearestFilter
      texture.generateMipmaps = true
      texture.needsUpdate = true
      return texture
    }).catch(() => null)
    map.set(path, pending)
  }
  return pending
}

async function getItemCanvas(assets: PreparedAssets, library: ModelLibrary, id: string) {
  let map = itemCanvasCache.get(assets)
  if (!map) { map = new Map(); itemCanvasCache.set(assets, map) }
  let pending = map.get(id)
  if (!pending) {
    pending = library.renderItem({ id, assets, width: 32, height: 32 }).catch(() => null)
    map.set(id, pending)
  }
  return pending
}

function boxGeometry(cube: NonNullable<ModelPart['cubes']>[number], textureSize: number[]) {
  const [ox, oy, oz] = cube.origin
  const [sx, sy, sz] = cube.size
  const grow = cube.grow ?? [0, 0, 0]
  const geometry = new THREE.BoxGeometry(sx + grow[0] * 2, sy + grow[1] * 2, sz + grow[2] * 2)
  geometry.translate(ox + sx / 2, oy + sy / 2, oz + sz / 2)

  // Minecraft's ModelPart cube layout: west, north, east, south, top, bottom.
  // BoxGeometry groups are +X, -X, +Y, -Y, +Z, -Z.
  const [u, v] = cube.uv
  const [tw, th] = textureSize
  const d = sz, w = sx, h = sy
  const rects: [number, number, number, number][] = [
    [u + d + w, v + d, u + 2 * d + w, v + d + h],
    [u, v + d, u + d, v + d + h],
    [u + d, v, u + d + w, v + d],
    [u + d + w, v, u + 2 * d + w, v + d],
    [u + 2 * d + w, v + d, u + 2 * d + 2 * w, v + d + h],
    [u + d, v + d, u + d + w, v + d + h],
  ]
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute
  for (let face = 0; face < 6; face++) {
    const rect = rects[face]
    const minU = rect[0] / tw, maxU = rect[2] / tw
    const minV = 1 - rect[3] / th, maxV = 1 - rect[1] / th
    const start = face * 4
    const values = [minU, maxV, maxU, maxV, minU, minV, maxU, minV]
    for (let corner = 0; corner < 4; corner++) {
      const target = start + corner
      const flip = cube.mirror && (face === 0 || face === 1 || face === 4 || face === 5)
      uv.setXY(target, flip ? values[(corner ^ 1) * 2] : values[corner * 2], values[(corner ^ (flip ? 1 : 0)) * 2 + 1])
    }
  }
  uv.needsUpdate = true
  geometry.computeVertexNormals()
  return geometry
}

function applyPose(group: THREE.Group, part: ModelPart) {
  const pose = part.pose
  if (!pose) return
  if (pose.offset) group.position.set(pose.offset[0], pose.offset[1], pose.offset[2])
  if (pose.rotation) group.rotation.set(pose.rotation[0], pose.rotation[1], pose.rotation[2])
  if (pose.scale) group.scale.set(pose.scale[0], pose.scale[1], pose.scale[2])
}

function addEntityTransform(root: THREE.Group, model: EntityModel) {
  let cursor = root
  for (const op of model.transform ?? []) {
    const next = new THREE.Group()
    if (op.translate) next.position.set(op.translate[0], op.translate[1], op.translate[2])
    if (op.rotate) next.rotation.set(op.rotate[0], op.rotate[1], op.rotate[2])
    if (op.scale) next.scale.set(op.scale[0], op.scale[1], op.scale[2])
    cursor.add(next)
    cursor = next
  }
  return cursor
}

function nbtNumber(value: unknown, fallback = 0) {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

function layerTint(pass: { tint?: string }, data: Record<string, any>) {
  if (pass.tint === 'wool_color') return dyeColors[nbtNumber(data.Color ?? data.color, 0) & 15]
  if (pass.tint === 'collar_color') return dyeColors[nbtNumber(data.CollarColor ?? data.WolfCollarColor ?? data.collar_color, 14) & 15]
  const custom = data.CustomColor ?? data.custom_color
  return typeof custom === 'number' ? custom & 0xffffff : 0xffffff
}

function passEnabled(when: string | undefined, data: Record<string, any>) {
  if (!when) return true
  if (when === 'powered') return !!(data.powered ?? data.Powered)
  if (when === 'tamed') return !!(data.tamed ?? data.Tame)
  if (when === 'not_sheared') return !(data.sheared ?? data.Sheared)
  if (when === 'dyed') return data.Color !== undefined || data.color !== undefined || data.CustomColor !== undefined
  if (when === 'eyes_glowing') return !!(data.EyesGlowing ?? data.eyes_glowing)
  if (when === 'tendrils_active') return !!(data.TendrilsActive ?? data.tendrils_active)
  if (when === 'not_underwater') return !(data.in_water ?? data.InWater)
  return false
}

function variantTexture(id: string, data: Record<string, any>, fallback: string) {
  const bareId = id.replace(/^minecraft:/, '')
  const variant = String(data.variant ?? data.VariantName ?? '').replace(/^minecraft:/, '')
  if (!variant) return fallback
  const match = /^minecraft:textures\/(.*)\.png$/.exec(fallback)
  if (!match) return fallback
  if (bareId === 'cat') return `minecraft:textures/entity/cat/${variant}.png`
  if (bareId === 'wolf') return `minecraft:textures/entity/wolf/wolf_${variant}.png`
  if (bareId === 'frog') return `minecraft:textures/entity/frog/${variant}_frog.png`
  if (bareId === 'axolotl') return `minecraft:textures/entity/axolotl/axolotl_${variant}.png`
  return fallback
}

function textValue(value: unknown): string {
  if (typeof value === 'string') {
    try { return textValue(JSON.parse(value)) } catch { return value }
  }
  if (Array.isArray(value)) return value.map(textValue).join('')
  if (value && typeof value === 'object') {
    const node = value as Record<string, any>
    return String(node.text ?? '') + (node.extra ? textValue(node.extra) : '')
  }
  return ''
}

function addBillboard(scene: THREE.Scene, canvas: HTMLCanvasElement | OffscreenCanvas, position: [number, number, number], yaw = 0, options: { width?: number; height?: number; yOffset?: number; pitch?: number; faceCamera?: boolean } = {}) {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.NearestFilter
  texture.minFilter = THREE.NearestFilter
  const materialOptions = { map: texture, transparent: true, alphaTest: 0.025, depthWrite: false }
  const mesh: THREE.Object3D = options.faceCamera
    ? new THREE.Sprite(new THREE.SpriteMaterial(materialOptions))
    : new THREE.Mesh(new THREE.PlaneGeometry(options.width ?? 6, options.height ?? 6), new THREE.MeshBasicMaterial({ ...materialOptions, side: THREE.DoubleSide }))
  mesh.position.set(position[0] * 16, position[1] * 16 + (options.yOffset ?? 4), position[2] * 16)
  if (mesh instanceof THREE.Sprite) mesh.scale.set(options.width ?? 6, options.height ?? 6, 1)
  else {
    mesh.rotation.order = 'YXZ'
    mesh.rotation.y = -yaw * Math.PI / 180
    mesh.rotation.x = options.pitch ?? 0
  }
  mesh.userData.temaEntityMarker = true
  scene.add(mesh)
  return mesh
}

function itemIdFrom(data: Record<string, any>) {
  const item = data.item ?? data.Item ?? data.ItemStack
  const id = typeof item === 'string' ? item : item?.id ?? item?.Id
  return typeof id === 'string' && id.length ? id : null
}

function createTextCanvas(text: string, color = '#ffffff') {
  if (!text.trim()) return null
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 96
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.font = 'bold 42px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 8
  ctx.strokeStyle = 'rgba(0,0,0,.85)'
  ctx.strokeText(text, 256, 48, 500)
  ctx.fillStyle = color
  ctx.fillText(text, 256, 48, 500)
  return canvas
}

async function addSpecialEntity(scene: THREE.Scene, entity: EntityEntry, assets: PreparedAssets, library: ModelLibrary) {
  const id = entity.id.replace(/^minecraft:/, '')
  const data = entity.data ?? {}
  if (id === 'text_display' || id === 'minecraft:text_display') {
    const text = textValue(data.text)
    const canvas = createTextCanvas(text, data.text_color ?? '#ffffff')
    if (!canvas) return false
    addBillboard(scene, canvas, entity.position, entity.yaw, { width: Math.max(6, Math.min(40, text.length * 1.45)), height: 5, yOffset: 0, faceCamera: true })
    return true
  }
  const itemId = itemIdFrom(data)
  if ((id === 'item' || id === 'item_frame' || id === 'glow_item_frame') && itemId) {
    const canvas = await getItemCanvas(assets, library, itemId)
    if (!canvas) return false
    const mesh = addBillboard(scene, canvas, entity.position, entity.yaw, { width: id === 'item' ? 4.5 : 5, height: id === 'item' ? 4.5 : 5, yOffset: id === 'item' ? 3 : 8, faceCamera: id === 'item' })
    if (id !== 'item') {
      const facing = Number(data.Facing ?? data.facing)
      const facingYaw: Record<number, number> = { 2: 180, 3: 0, 4: 90, 5: -90 }
      mesh.rotation.y = (facingYaw[facing] ?? -nbtNumber(entity.yaw)) * Math.PI / 180
      const spin = nbtNumber(data.ItemRotation ?? data.item_rotation)
      mesh.rotateZ(-spin * Math.PI / 4)
    }
    return true
  }
  const customName = textValue(data.CustomName ?? data.custom_name)
  if (customName) {
    const canvas = createTextCanvas(customName)
    if (canvas) addBillboard(scene, canvas, entity.position, entity.yaw, { width: Math.max(5, Math.min(18, customName.length * 0.55)), height: 2.5, yOffset: 24, faceCamera: true })
  }
  return false
}

function materialForRender(render: string | undefined, texture: THREE.Texture, tint: number) {
  if (render === 'water_mask') return null
  const fullBright = render === 'eyes' || render === 'translucent_emissive' || render === 'energy_swirl'
  const blended = render === 'translucent' || render === 'translucent_emissive' || render === 'eyes' || render === 'energy_swirl' || render === 'breeze_wind'
  const Material = fullBright ? THREE.MeshBasicMaterial : THREE.MeshLambertMaterial
  const material = new Material({
    map: texture,
    color: tint,
    transparent: blended,
    alphaTest: render === 'solid' ? 0 : 0.1,
    depthWrite: !blended,
    side: render === 'cutout_cull' || render === 'solid' ? THREE.FrontSide : THREE.DoubleSide,
    blending: render === 'energy_swirl' ? THREE.AdditiveBlending : THREE.NormalBlending,
  })
  if (render === 'cutout_z_offset') {
    material.polygonOffset = true
    material.polygonOffsetFactor = -1
    material.polygonOffsetUnits = -1
  }
  return material
}

/** Adds vanilla-geometry, resource-pack-textured, static-pose entity models to a schematic scene. */
export async function addEntityModels(
  scene: THREE.Scene,
  entities: EntityEntry[],
  assets: PreparedAssets | null,
  library: ModelLibrary | null,
  shouldCancel: () => boolean,
  onProgress: (message: string) => void,
) {
  if (!entities.length) return { rendered: 0, missing: 0 }
  if (!assets || !library) return { rendered: 0, missing: entities.length }

  const byTexture = new Map<string, { texture: THREE.Texture; geometries: THREE.BufferGeometry[]; tint: number; render?: string }>()
  const models = new Map<string, EntityModel | null>()
  let rendered = 0, missing = 0
  for (let i = 0; i < entities.length; i++) {
    if (shouldCancel()) break
    const entity = entities[i]
    if (await addSpecialEntity(scene, entity, assets, library)) {
      rendered++
      continue
    }
    const path = modelPath(entity.id)
    if (!models.has(path)) models.set(path, await getModel(entity.id))
    const model = models.get(path)
    if (!model) { missing++; onProgress(`엔티티 모델 ${i + 1}/${entities.length} · ${entity.id} 모델 데이터 없음`); continue }
    const worldRoot = new THREE.Group()
    worldRoot.position.set(entity.position[0] * 16, entity.position[1] * 16, entity.position[2] * 16)
    worldRoot.rotation.order = 'YXZ'
    worldRoot.rotation.y = -nbtNumber(entity.yaw) * Math.PI / 180
    worldRoot.rotation.x = nbtNumber(entity.pitch) * Math.PI / 180
    const preferredLayer = entity.data?.is_baby || entity.data?.Baby || nbtNumber(entity.data?.Age, 0) < 0 ? model.layers?.baby : undefined
    const main = preferredLayer ?? model.layers?.main ?? Object.values(model.layers ?? {})[0]
    if (!main?.root || !main.textureLocation || !main.texture?.[0] || !main.texture?.[1]) { missing++; continue }
    const drawPasses: { layer: EntityLayer; textureLocation: string; tint: number; render?: string }[] = [{ layer: main, textureLocation: variantTexture(entity.id, entity.data ?? {}, main.textureLocation), tint: 0xffffff, render: main.render }]
    for (const pass of model.passes ?? []) {
      if (!passEnabled(pass.when, entity.data ?? {})) continue
      const layer = model.layers?.[pass.layer]
      if (layer?.root && layer.texture?.[0] && layer.texture?.[1]) drawPasses.push({ layer, textureLocation: pass.textureLocation ?? layer.textureLocation ?? main.textureLocation, tint: layerTint(pass, entity.data ?? {}), render: pass.render ?? layer.render })
    }
    let entityHasMesh = false
    for (const draw of drawPasses) {
      if (!draw.textureLocation) continue
      let texture = await getTexture(assets, library, draw.textureLocation)
      if (!texture) continue
      const materialKey = `${draw.textureLocation}:${draw.tint}:${draw.render ?? 'cutout'}`
      const textureGeometries = byTexture.get(materialKey) ?? { texture, geometries: [], tint: draw.tint, render: draw.render }
      const transformedRoot = addEntityTransform(worldRoot, model)
      const localGeometries: THREE.BufferGeometry[] = []
      const hierarchy = createRenderablePart(draw.layer.root, draw.layer.texture!, localGeometries)
      transformedRoot.add(hierarchy)
      worldRoot.updateMatrixWorld(true)
      const collectRenderable = (part: THREE.Object3D) => {
        for (const child of part.children) {
          if (child instanceof THREE.Mesh) {
            const geometry = child.geometry.clone()
            geometry.applyMatrix4(child.matrixWorld)
            textureGeometries.geometries.push(geometry)
            ;(child.material as THREE.Material).dispose()
          } else collectRenderable(child)
        }
      }
      collectRenderable(hierarchy)
      for (const geometry of localGeometries) geometry.dispose()
      worldRoot.remove(transformedRoot)
      byTexture.set(`${draw.textureLocation}:${draw.tint}`, textureGeometries)
      entityHasMesh = true
    }
    worldRoot.clear()
    if (!entityHasMesh) { missing++; onProgress(`엔티티 텍스처를 찾지 못했어 · ${entity.id}`); continue }
    rendered++
    if (i % 5 === 0 || i === entities.length - 1) onProgress(`바닐라 엔티티 모델 ${i + 1}/${entities.length} 불러오는 중`)
  }

  if (shouldCancel()) {
    for (const { geometries } of byTexture.values()) geometries.forEach(geometry => geometry.dispose())
    return { rendered, missing }
  }

  for (const [, { texture, geometries, tint, render }] of byTexture) {
    if (shouldCancel()) break
    if (!geometries.length) continue
    const merged = mergeGeometries(geometries, false)
    geometries.forEach(geometry => geometry.dispose())
    if (!merged) continue
    const material = materialForRender(render, texture, tint)
    if (!material) { merged.dispose(); continue }
    const mesh = new THREE.Mesh(merged, material)
    mesh.userData.temaEntityModel = true
    scene.add(mesh)
  }
  return { rendered, missing }
}

function createRenderablePart(part: ModelPart, inheritedTextureSize: number[], geometries: THREE.BufferGeometry[]) {
  const group = new THREE.Group()
  applyPose(group, part)
  const textureSize = part.texture ?? inheritedTextureSize
  for (const cube of part.cubes ?? []) {
    if (!cube.uv || textureSize[0] <= 0 || textureSize[1] <= 0) continue
    const geometry = boxGeometry(cube, textureSize)
    geometries.push(geometry)
    group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()))
  }
  for (const child of Object.values(part.children ?? {})) group.add(createRenderablePart(child, textureSize, geometries))
  return group
}
