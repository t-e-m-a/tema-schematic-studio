import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { PreparedAssets } from 'block-model-renderer'

type EntityEntry = { id: string; position: [number, number, number]; yaw?: number; data?: Record<string, any> }
type ModelPart = { pose?: { offset?: number[]; rotation?: number[]; scale?: number[] }; cubes?: { origin: number[]; size: number[]; uv: number[]; mirror?: boolean; grow?: number[] }[]; children?: Record<string, ModelPart> }
type EntityModel = { id: string; layers?: Record<string, { texture?: number[]; textureLocation?: string; root: ModelPart }>; transform?: Record<string, number[]>[]; passes?: { layer: string; textureLocation?: string; when?: string; tint?: string }[] }
type ModelLibrary = { readTexture: (assets: PreparedAssets, path: string) => Promise<{ image: unknown } | null> }

const DATA_VERSION = '26.1.2'
const MODEL_BASE = `https://assets.mcasset.cloud/${DATA_VERSION}/entity-models/minecraft/`
const modelCache = new Map<string, Promise<EntityModel | null>>()
const textureCache = new WeakMap<object, Map<string, Promise<THREE.Texture | null>>>()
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

  const byTexture = new Map<string, { texture: THREE.Texture; geometries: THREE.BufferGeometry[] }>()
  const models = new Map<string, EntityModel | null>()
  let rendered = 0, missing = 0
  for (let i = 0; i < entities.length; i++) {
    if (shouldCancel()) break
    const entity = entities[i]
    const path = modelPath(entity.id)
    if (!models.has(path)) models.set(path, await getModel(entity.id))
    const model = models.get(path)
    if (!model) { missing++; onProgress(`엔티티 모델 ${i + 1}/${entities.length} · ${entity.id} 모델 데이터 없음`); continue }
    const worldRoot = new THREE.Group()
    worldRoot.position.set(entity.position[0] * 16, entity.position[1] * 16, entity.position[2] * 16)
    worldRoot.rotation.y = -nbtNumber(entity.yaw) * Math.PI / 180
    const preferredLayer = entity.data?.is_baby || entity.data?.Baby || nbtNumber(entity.data?.Age, 0) < 0 ? model.layers?.baby : undefined
    const main = preferredLayer ?? model.layers?.main ?? Object.values(model.layers ?? {})[0]
    if (!main?.root || !main.textureLocation || !main.texture?.[0] || !main.texture?.[1]) { missing++; continue }
    const drawPasses = [{ layer: main, textureLocation: variantTexture(entity.id, entity.data ?? {}, main.textureLocation), tint: 0xffffff }]
    for (const pass of model.passes ?? []) {
      if (!passEnabled(pass.when, entity.data ?? {})) continue
      const layer = model.layers?.[pass.layer]
      if (layer?.root && layer.texture?.[0] && layer.texture?.[1]) drawPasses.push({ layer, textureLocation: pass.textureLocation ?? layer.textureLocation ?? main.textureLocation, tint: layerTint(pass, entity.data ?? {}) })
    }
    let entityHasMesh = false
    for (const draw of drawPasses) {
      if (!draw.textureLocation) continue
      let texture = await getTexture(assets, library, draw.textureLocation)
      if (!texture && draw.textureLocation !== main.textureLocation) texture = await getTexture(assets, library, main.textureLocation)
      if (!texture) continue
      const textureGeometries = byTexture.get(`${draw.textureLocation}:${draw.tint}`) ?? { texture, geometries: [] }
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

  for (const [key, { texture, geometries }] of byTexture) {
    if (shouldCancel()) break
    if (!geometries.length) continue
    const merged = mergeGeometries(geometries, false)
    geometries.forEach(geometry => geometry.dispose())
    if (!merged) continue
    const tint = Number(key.slice(key.lastIndexOf(':') + 1))
    const material = new THREE.MeshLambertMaterial({ map: texture, color: tint, transparent: true, alphaTest: 0.1, side: THREE.DoubleSide })
    const mesh = new THREE.Mesh(merged, material)
    mesh.userData.temaEntityModel = true
    scene.add(mesh)
  }
  return { rendered, missing }
}

function createRenderablePart(part: ModelPart, textureSize: number[], geometries: THREE.BufferGeometry[]) {
  const group = new THREE.Group()
  applyPose(group, part)
  for (const cube of part.cubes ?? []) {
    const geometry = boxGeometry(cube, textureSize)
    geometries.push(geometry)
    group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()))
  }
  for (const child of Object.values(part.children ?? {})) group.add(createRenderablePart(child, textureSize, geometries))
  return group
}
