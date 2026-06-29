import { describe, expect, it } from 'vitest'
import { detectFeatures } from './features'

describe('detectFeatures', () => {
  it('reports missing browser capabilities', () => {
    const win = {
      navigator: {},
      indexedDB: undefined,
    } as unknown as Window

    const status = detectFeatures(win)

    expect(status.camera).toBe(false)
    expect(status.indexedDb).toBe(false)
    expect(status.missing).toContain('camera access')
    expect(status.missing).toContain('local storage')
  })
})
