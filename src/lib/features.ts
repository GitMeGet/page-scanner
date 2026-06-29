export type FeatureStatus = {
  camera: boolean
  indexedDb: boolean
  wasm: boolean
  worker: boolean
  missing: string[]
}

export function detectFeatures(win: Window = window): FeatureStatus {
  const nav = win.navigator
  const missing: string[] = []
  const camera = Boolean(nav.mediaDevices?.getUserMedia)
  const indexedDb = Boolean(win.indexedDB)
  const wasm = typeof WebAssembly !== 'undefined'
  const worker = typeof Worker !== 'undefined'

  if (!camera) missing.push('camera access')
  if (!indexedDb) missing.push('local storage')
  if (!wasm) missing.push('WebAssembly')
  if (!worker) missing.push('background workers')

  return { camera, indexedDb, wasm, worker, missing }
}
