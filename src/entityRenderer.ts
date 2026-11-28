import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { PreparedAssets } from 'block-model-renderer'

export type SchematicEntity = { id: string; key: string; parentKey?: string; position: [number, number, number]; yaw?: number; pitch?: number; region?: string; data?: Record<string, any> }
type EntityEntry = SchematicEntity
type ModelPart = { texture?: number[]; pose?: { offset?: number[]; rotation?: number[]; scale?: number[] }; cubes?: { origin: number[]; size: number[]; uv: number[]; mirror?: boolean; grow?: number[] }[]; children?: Record<string, ModelPart> }
type EntityLayer = { texture?: number[]; textureLocation?: string; render?: string; root: ModelPart }
type EntityModel = { id: string; layers?: Record<string, EntityLayer>; transform?: Record<string, number[]>[]; passes?: { layer: string; textureLocation?: string; render?: string; when?: string; tint?: string }[] }
type ModelLibrary = { readTexture: (assets: PreparedAssets, path: string) => Promise<{ image: unknown } | null>; renderItem: (args: { id: string; assets: PreparedAssets; width: number; height: number }) => Promise<HTMLCanvasElement | OffscreenCanvas> }

/** Entity Pos is already a world-space point in block units after the format origin is applied. */
export function entityRenderOrigin(position: [number, number, number]): [number, number, number] {
  return position
}

const DATA_VERSION = '26.1.2'
const MODEL_BASE = `https://assets.mcasset.cloud/${DATA_VERSION}/entity-models/minecraft/`
const modelCache = new Map<string, Promise<EntityModel | null>>()
const textureCache = new WeakMap<object, Map<string, Promise<THREE.Texture | null>>>()
const itemCanvasCache = new WeakMap<object, Map<string, Promise<HTMLCanvasElement | OffscreenCanvas | null>>>()
const dyeColors = [0xf9fffe,0xf9801d,0xc74ebd,0x3ab3da,0xfed83d,0x80c71f,0xf38baa,0x474f52,0x9d9d97,0x169c9c,0x8932b8,0x3c44aa,0x835432,0x5e7c16,0xb02e26,0x1d1d21]

function modelPath(id: string) {
  const bare = id.replace(/^minecraft:/, '')
  const raft = /^(bamboo)_(chest_)?raft$/.exec(bare)
  if (raft) return `${raft[2] ? 'chest_boat' : 'boat'}/${raft[1]}`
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

function finiteVector(values: unknown, limit = 4096): values is number[] {
  return Array.isArray(values) && values.length >= 3 && values.slice(0, 3).every(value => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit)
}

function validModelPart(part: ModelPart, depth = 0): boolean {
  if (depth > 64) return false
  if (part.pose && ((part.pose.offset && !finiteVector(part.pose.offset)) || (part.pose.rotation && !finiteVector(part.pose.rotation)) || (part.pose.scale && !finiteVector(part.pose.scale, 128)))) return false
  for (const cube of part.cubes ?? []) {
    if (!finiteVector(cube.origin) || !finiteVector(cube.size) || cube.size.slice(0, 3).some(value => value < 0 || value > 512) || !Array.isArray(cube.uv) || cube.uv.length < 2 || !cube.uv.slice(0, 2).every(value => Number.isFinite(value) && Math.abs(value) <= 4096) || (cube.grow && !finiteVector(cube.grow, 512))) return false
  }
  return Object.values(part.children ?? {}).every(child => validModelPart(child, depth + 1))
}

function validEntityModel(model: EntityModel) {
  if ((model.transform ?? []).some(operation => Object.values(operation).some(values => !finiteVector(values, 4096)))) return false
  return Object.values(model.layers ?? {}).every(layer => validModelPart(layer.root))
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
  const [u, v] = cube.uv
  const [tw, th] = textureSize
  const depth = sz + grow[2] * 2, width = sx + grow[0] * 2, height = sy + grow[1] * 2
  let minX = ox - grow[0], maxX = ox + sx + grow[0]
  const minY = oy - grow[1], maxY = oy + sy + grow[1]
  const minZ = oz - grow[2], maxZ = oz + sz + grow[2]
  if (cube.mirror) [minX, maxX] = [maxX, minX]

  const t0: [number, number, number] = [minX, minY, minZ]
  const t1: [number, number, number] = [maxX, minY, minZ]
  const t2: [number, number, number] = [maxX, maxY, minZ]
  const t3: [number, number, number] = [minX, maxY, minZ]
  const l0: [number, number, number] = [minX, minY, maxZ]
  const l1: [number, number, number] = [maxX, minY, maxZ]
  const l2: [number, number, number] = [maxX, maxY, maxZ]
  const l3: [number, number, number] = [minX, maxY, maxZ]
  const u0 = u, u1 = u + depth, u2 = u + depth + width, u22 = u + depth + width * 2
  const u3 = u + depth + width + depth, u4 = u3 + width
  const v0 = v, v1 = v + depth, v2 = v + depth + height
  // Match vanilla ModelPart.Cube polygon order and its per-face UV corners.
  const faces: { points: [number, number, number][]; uv: [number, number, number, number] }[] = [
    { points: [l1, l0, t0, t1], uv: [u1, v0, u2, v1] }, // down
    { points: [t2, t3, l3, l2], uv: [u2, v1, u22, v0] }, // up
    { points: [t0, l0, l3, t3], uv: [u0, v1, u1, v2] }, // west
    { points: [t1, t0, t3, t2], uv: [u1, v1, u2, v2] }, // north
    { points: [l1, t1, t2, l2], uv: [u2, v1, u3, v2] }, // east
    { points: [l0, l1, l2, l3], uv: [u3, v1, u4, v2] }, // south
  ]
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  for (const face of faces) {
    const points = cube.mirror ? [...face.points].reverse() : face.points
    const [uStart, vStart, uEnd, vEnd] = face.uv
    const faceUvs: [number, number][] = [[uEnd, vStart], [uStart, vStart], [uStart, vEnd], [uEnd, vEnd]]
    const base = positions.length / 3
    for (let corner = 0; corner < 4; corner++) {
      positions.push(...points[corner])
      const [tu, tv] = faceUvs[cube.mirror ? 3 - corner : corner]
      uvs.push(tu / tw, 1 - tv / th)
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function applyPose(group: THREE.Group, part: ModelPart) {
  const pose = part.pose
  if (!pose) return
  if (pose.offset) group.position.set(pose.offset[0], pose.offset[1], pose.offset[2])
  // Vanilla ModelPart applies rotations around Z, then Y, then X to the
  // current pose matrix. In Three.js Euler's XYZ order produces the same
  // matrix multiplication (Rz * Ry * Rx). ZYX bends compound parts such as
  // the Breeze rods and boat paddles into visibly incorrect positions.
  if (pose.rotation) { group.rotation.order = 'XYZ'; group.rotation.set(pose.rotation[0], pose.rotation[1], pose.rotation[2]) }
  if (pose.scale) group.scale.set(pose.scale[0], pose.scale[1], pose.scale[2])
}

function addEntityTransform(root: THREE.Group, model: EntityModel) {
  let cursor = root
  for (const op of model.transform ?? []) {
    const next = new THREE.Group()
    if (op.translate) next.position.set(op.translate[0], op.translate[1], op.translate[2])
    if (op.rotate) { next.rotation.order = 'XYZ'; next.rotation.set(op.rotate[0], op.rotate[1], op.rotate[2]) }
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

function modelHasPart(part: ModelPart, partName: string): boolean {
  return Object.entries(part.children ?? {}).some(([name, child]) => name === partName || modelHasPart(child, partName))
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

function vanillaEntityBounds(entity: EntityEntry) {
  const id = entity.id.replace(/^minecraft:/, '')
  const isBoat = /^(?:oak|spruce|birch|jungle|acacia|cherry|dark_oak|mangrove|bamboo|pale_oak)_(?:chest_)?(?:boat|raft)$/.test(id)
  const dimensions = id === 'breeze' ? [0.6, 1.77]
    : id === 'iron_golem' ? [1.4, 2.7]
    : isBoat ? [1.375, 0.5625]
    : undefined
  if (!dimensions) return undefined
  const [width, height] = dimensions
  const [x, y, z] = entityRenderOrigin(entity.position)
  const halfWidth = width * 8, heightUnits = height * 16
  return new THREE.Box3(
    new THREE.Vector3(x * 16 - halfWidth, y * 16, z * 16 - halfWidth),
    new THREE.Vector3(x * 16 + halfWidth, y * 16 + heightUnits, z * 16 + halfWidth),
  )
}

function addEntityPickProxy(scene: THREE.Scene, entity: EntityEntry, bounds?: THREE.Box3) {
  const [x, y, z] = entityRenderOrigin(entity.position)
  const box = vanillaEntityBounds(entity) ?? bounds?.clone() ?? new THREE.Box3(
    new THREE.Vector3(x * 16 - 5, y * 16 - 5, z * 16 - 5),
    new THREE.Vector3(x * 16 + 5, y * 16 + 5, z * 16 + 5),
  )
  if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(entity.position[0] * 16, entity.position[1] * 16, entity.position[2] * 16), new THREE.Vector3(10, 10, 10))
  const size = box.getSize(new THREE.Vector3())
  if (size.x < 5) { box.min.x -= (5 - size.x) / 2; box.max.x += (5 - size.x) / 2 }
  if (size.y < 5) { box.min.y -= (5 - size.y) / 2; box.max.y += (5 - size.y) / 2 }
  if (size.z < 5) { box.min.z -= (5 - size.z) / 2; box.max.z += (5 - size.z) / 2 }
  const mesh = new THREE.Mesh(
    (() => { const size = box.getSize(new THREE.Vector3()); return new THREE.BoxGeometry(size.x, size.y, size.z) })(),
    new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide, transparent: true, opacity: 0 }),
  )
  mesh.position.copy(box.getCenter(new THREE.Vector3()))
  mesh.userData.temaEntityPick = true
  mesh.userData.temaEntityModel = true
  mesh.userData.entity = entity
  mesh.userData.entityBounds = box.clone()
  scene.add(mesh)
  return mesh
}

function addExactEntityPicker(scene: THREE.Scene, entity: EntityEntry, geometries: THREE.BufferGeometry[], bounds: THREE.Box3) {
  const hitbox = vanillaEntityBounds(entity)
  if (hitbox) {
    geometries.forEach(item => item.dispose())
    addEntityPickProxy(scene, entity, hitbox)
    return
  }
  const geometry = mergeGeometries(geometries, false)
  geometries.forEach(item => item.dispose())
  if (!geometry) { addEntityPickProxy(scene, entity, bounds); return }
  geometry.computeBoundingBox()
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide, transparent: true, opacity: 0 }))
  mesh.userData.temaEntityPick = true
  mesh.userData.temaEntityModel = true
  mesh.userData.entity = entity
  mesh.userData.entityBounds = bounds.clone()
  scene.add(mesh)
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
    const display = addBillboard(scene, canvas, entity.position, entity.yaw, { width: Math.max(6, Math.min(40, text.length * 1.45)), height: 5, yOffset: 0, faceCamera: true })
    display.userData.entity = entity
    display.userData.temaEntityPick = true
    return true
  }
  const itemId = itemIdFrom(data)
  if ((id === 'item' || id === 'item_frame' || id === 'glow_item_frame') && itemId) {
    const canvas = await getItemCanvas(assets, library, itemId)
    if (!canvas) return false
    const mesh = addBillboard(scene, canvas, entity.position, entity.yaw, { width: id === 'item' ? 4.5 : 5, height: id === 'item' ? 4.5 : 5, yOffset: id === 'item' ? 3 : 8, faceCamera: id === 'item' })
    mesh.userData.entity = entity
    mesh.userData.temaEntityPick = true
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
    if (canvas) {
      const nameplate = addBillboard(scene, canvas, entity.position, entity.yaw, { width: Math.max(5, Math.min(18, customName.length * 0.55)), height: 2.5, yOffset: 24, faceCamera: true })
      nameplate.userData.entity = entity
      nameplate.userData.temaEntityPick = true
    }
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
  if (!assets || !library) { entities.forEach(entity => addEntityPickProxy(scene, entity)); return { rendered: 0, missing: entities.length } }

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
    if (!model) { addEntityPickProxy(scene, entity); missing++; onProgress(`엔티티 모델 ${i + 1}/${entities.length} · ${entity.id} 모델 데이터 없음`); continue }
    if (!validEntityModel(model)) { addEntityPickProxy(scene, entity); missing++; onProgress(`엔티티 모델 좌표가 잘못되어 안전한 선택 표시로 대체했어 · ${entity.id}`); continue }
    const worldRoot = new THREE.Group()
    const renderOrigin = entityRenderOrigin(entity.position)
    worldRoot.position.set(renderOrigin[0] * 16, renderOrigin[1] * 16, renderOrigin[2] * 16)
    worldRoot.rotation.order = 'YXZ'
    worldRoot.rotation.y = -nbtNumber(entity.yaw) * Math.PI / 180
    const entityPitch = nbtNumber(entity.pitch) * Math.PI / 180
    const hasHeadPart = Object.values(model.layers ?? {}).some(layer => modelHasPart(layer.root, 'head'))
    // Living models look up/down by rotating their head pivot; headless models
    // such as projectiles use the entity's pitch on the whole model root.
    if (!hasHeadPart) worldRoot.rotation.x = entityPitch
    const preferredLayer = entity.data?.is_baby || entity.data?.Baby || nbtNumber(entity.data?.Age, 0) < 0 ? model.layers?.baby : undefined
    const main = preferredLayer ?? model.layers?.main ?? Object.values(model.layers ?? {})[0]
    if (!main?.root || !main.textureLocation || !main.texture?.[0] || !main.texture?.[1]) { addEntityPickProxy(scene, entity); missing++; continue }
    const drawPasses: { layer: EntityLayer; textureLocation: string; tint: number; render?: string }[] = [{ layer: main, textureLocation: variantTexture(entity.id, entity.data ?? {}, main.textureLocation), tint: 0xffffff, render: main.render }]
    for (const pass of model.passes ?? []) {
      if (!passEnabled(pass.when, entity.data ?? {})) continue
      const layer = model.layers?.[pass.layer]
      if (layer?.root && layer.texture?.[0] && layer.texture?.[1]) drawPasses.push({ layer, textureLocation: pass.textureLocation ?? layer.textureLocation ?? main.textureLocation, tint: layerTint(pass, entity.data ?? {}), render: pass.render ?? layer.render })
    }
    let entityHasMesh = false
    const entityBounds = new THREE.Box3(), entityPickGeometries: THREE.BufferGeometry[] = []
    for (const draw of drawPasses) {
      if (!draw.textureLocation) continue
      let texture = await getTexture(assets, library, draw.textureLocation)
      if (!texture) continue
      const materialKey = `${draw.textureLocation}:${draw.tint}:${draw.render ?? 'cutout'}`
      const textureGeometries = byTexture.get(materialKey) ?? { texture, geometries: [], tint: draw.tint, render: draw.render }
      const transformedRoot = addEntityTransform(worldRoot, model)
      const localGeometries: THREE.BufferGeometry[] = []
      const hierarchy = createRenderablePart(draw.layer.root, draw.layer.texture!, localGeometries, hasHeadPart ? entityPitch : 0)
      transformedRoot.add(hierarchy)
      worldRoot.updateMatrixWorld(true)
      if (draw.layer === main) entityBounds.expandByObject(hierarchy)
      const collectRenderable = (part: THREE.Object3D, collectForPicking = false) => {
        for (const child of part.children) {
          if (child instanceof THREE.Mesh) {
            const geometry = child.geometry.clone()
            geometry.applyMatrix4(child.matrixWorld)
            textureGeometries.geometries.push(geometry)
            if (collectForPicking) entityPickGeometries.push(geometry.clone())
            ;(child.material as THREE.Material).dispose()
          } else collectRenderable(child, collectForPicking)
        }
      }
      collectRenderable(hierarchy, draw.layer === main)
      for (const geometry of localGeometries) geometry.dispose()
      worldRoot.remove(transformedRoot)
      byTexture.set(materialKey, textureGeometries)
      entityHasMesh = true
    }
    worldRoot.clear()
    if (!entityHasMesh) { addEntityPickProxy(scene, entity); missing++; onProgress(`엔티티 텍스처를 찾지 못했어 · ${entity.id}`); continue }
    addExactEntityPicker(scene, entity, entityPickGeometries, entityBounds)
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

function createRenderablePart(part: ModelPart, inheritedTextureSize: number[], geometries: THREE.BufferGeometry[], entityPitch = 0, partName = '') {
  const group = new THREE.Group()
  applyPose(group, part)
  // Vanilla living renderers keep the body upright and apply entity pitch to
  // the head model part. The saved NBT Rotation is in degrees; model poses use
  // radians. Applying it here avoids pitching the entire iron golem body.
  if (partName === 'head' && entityPitch) group.rotation.x += entityPitch
  const textureSize = part.texture ?? inheritedTextureSize
  for (const cube of part.cubes ?? []) {
    if (!cube.uv || textureSize[0] <= 0 || textureSize[1] <= 0) continue
    const geometry = boxGeometry(cube, textureSize)
    geometries.push(geometry)
    group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()))
  }
  for (const [name, child] of Object.entries(part.children ?? {})) group.add(createRenderablePart(child, textureSize, geometries, entityPitch, name))
  return group
}
