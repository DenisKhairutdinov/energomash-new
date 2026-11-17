// One-time tools: npm install --prefix .tmp-assistant-tools --no-save --package-lock=false
// @gltf-transform/core @gltf-transform/functions meshoptimizer sharp
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { readFileSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { Matrix4, Vector3 } from 'three'

const require = createRequire(new URL('../.tmp-assistant-tools/package.json', import.meta.url))
const { NodeIO } = require('@gltf-transform/core')
const { EXTTextureWebP } = require('@gltf-transform/extensions')
const { weld, compactPrimitive, prune } = require('@gltf-transform/functions')
const { MeshoptSimplifier } = await import(pathToFileURL(require.resolve('meshoptimizer')).href)
const sharp = require('sharp')
await MeshoptSimplifier.ready
const source = 'src/assets/assistant-model.glb'
const target = 'src/assets/assistant-model-lite.glb'
const hash = () => createHash('sha256').update(readFileSync(source)).digest('hex')
const originalHash = hash()
const io = new NodeIO().registerExtensions([EXTTextureWebP])
const document = await io.read(source)
const root = document.getRoot()

// Bake the existing rest pose before removing the skeleton. Keep local coordinates
// and Float32 positions/normals: the cursor-follow deformation uses them directly.
for (const node of root.listNodes()) {
  const skin = node.getSkin()
  const mesh = node.getMesh()
  if (!skin || !mesh) continue
  const inverseMesh = new Matrix4().fromArray(node.getWorldMatrix()).invert()
  const inverseBinds = skin.getInverseBindMatrices()
  const matrices = skin.listJoints().map((joint, index) => {
    const inverseBind = new Matrix4()
    if (inverseBinds) inverseBind.fromArray(inverseBinds.getElement(index, []))
    return inverseMesh
      .clone()
      .multiply(new Matrix4().fromArray(joint.getWorldMatrix()))
      .multiply(inverseBind)
  })
  for (const primitive of mesh.listPrimitives()) {
    const positions = primitive.getAttribute('POSITION')
    const normals = primitive.getAttribute('NORMAL')
    const joints = primitive.getAttribute('JOINTS_0')
    const weights = primitive.getAttribute('WEIGHTS_0')
    if (!positions || !joints || !weights) throw new Error('Unexpected skinned geometry')
    const position = new Vector3()
    const normal = new Vector3()
    for (let i = 0; i < positions.getCount(); i++) {
      const jointIndices = joints.getElement(i, [])
      const jointWeights = weights.getElement(i, [])
      const blend = new Matrix4()
      blend.elements.fill(0)
      for (let k = 0; k < 4; k++) {
        const matrix = matrices[jointIndices[k]]
        if (!matrix) continue
        for (let e = 0; e < 16; e++) blend.elements[e] += matrix.elements[e] * jointWeights[k]
      }
      position.fromArray(positions.getElement(i, [])).applyMatrix4(blend)
      position.set(...position.toArray().map((value) => Math.round(value * 1e6) / 1e6))
      positions.setElement(i, position.toArray())
      if (normals) {
        normal.fromArray(normals.getElement(i, [])).transformDirection(blend)
        normals.setElement(i, normal.toArray())
      }
    }
    primitive.setAttribute('JOINTS_0', null).setAttribute('WEIGHTS_0', null)
  }
  node.setSkin(null)
}
for (const skin of root.listSkins()) skin.dispose()
await document.transform(weld())
for (const mesh of root.listMeshes()) {
  for (const primitive of mesh.listPrimitives()) {
    const positions = primitive.getAttribute('POSITION')
    const normals = primitive.getAttribute('NORMAL')
    const uv = primitive.getAttribute('TEXCOORD_0')
    const indices = primitive.getIndices()
    const attributes = new Float32Array(positions.getCount() * 5)
    for (let i = 0; i < positions.getCount(); i++) {
      attributes.set(normals.getElement(i, []), i * 5)
      attributes.set(uv.getElement(i, []), i * 5 + 3)
    }
    // The source has split normals on almost every triangle. Permissive mode
    // allows simplification across those splits while including UV/shading error.
    const [simplified] = MeshoptSimplifier.simplifyWithAttributes(
      new Uint32Array(indices.getArray()),
      positions.getArray(),
      3,
      attributes,
      5,
      [0.1, 0.1, 0.1, 0.5, 0.5],
      null,
      Math.floor((indices.getCount() * 0.3) / 3) * 3,
      0.003,
      ['Permissive'],
    )
    indices.setArray(simplified)
    compactPrimitive(primitive)
    if (positions.getCount() < 65535) indices.setArray(new Uint16Array(indices.getArray()))
  }
}
await document.transform(prune())
for (const texture of root.listTextures()) {
  const image = await sharp(texture.getImage())
    .resize({ width: 768, withoutEnlargement: true })
    .webp({ quality: 86 })
    .toBuffer()
  texture.setImage(image).setMimeType('image/webp')
}
document.createExtension(EXTTextureWebP).setRequired(true)
await io.write(target, document)
await sharp('src/assets/assistant-engineer.png')
  .resize({ width: 440, withoutEnlargement: true })
  .webp({ quality: 84 })
  .toFile('src/assets/assistant-engineer-lite.webp')
if (hash() !== originalHash) throw new Error('Original model changed')
const stats = {
  originalBytes: statSync(source).size,
  liteBytes: statSync(target).size,
  portraitOriginalBytes: statSync('src/assets/assistant-engineer.png').size,
  portraitLiteBytes: statSync('src/assets/assistant-engineer-lite.webp').size,
  vertices: root
    .listMeshes()
    .reduce(
      (sum, mesh) =>
        sum + mesh.listPrimitives().reduce((n, p) => n + p.getAttribute('POSITION').getCount(), 0),
      0,
    ),
  triangles: root
    .listMeshes()
    .reduce(
      (sum, mesh) =>
        sum + mesh.listPrimitives().reduce((n, p) => n + p.getIndices().getCount() / 3, 0),
      0,
    ),
  originalSha256: originalHash,
}
console.log(stats)
if (stats.liteBytes > 1_000_000) throw new Error('Lite model exceeds 1 MB target')
