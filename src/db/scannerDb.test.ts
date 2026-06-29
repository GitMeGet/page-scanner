import { beforeEach, describe, expect, it } from 'vitest'
import type { PageRecord } from '../types'
import { addPage, clearAllData, deletePage, getOrCreateActiveSession, listPages } from './scannerDb'

function makePage(sessionId: string, id: string, order: number): PageRecord {
  return {
    id,
    sessionId,
    order,
    createdAt: Date.now() + order,
    width: 100,
    height: 140,
    mimeType: 'image/jpeg',
    blob: new Blob(['page']),
    cropCorners: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
    processingMode: 'color',
  }
}

describe('scanner database', () => {
  beforeEach(async () => {
    await clearAllData()
  })

  it('creates and reuses the active session', async () => {
    const first = await getOrCreateActiveSession()
    const second = await getOrCreateActiveSession()

    expect(second.id).toBe(first.id)
  })

  it('stores, orders, and deletes pages', async () => {
    const session = await getOrCreateActiveSession()
    await addPage(makePage(session.id, 'b', 1))
    await addPage(makePage(session.id, 'a', 0))

    expect((await listPages(session.id)).map((page) => page.id)).toEqual(['a', 'b'])

    await deletePage(makePage(session.id, 'a', 0))

    expect((await listPages(session.id)).map((page) => `${page.id}:${page.order}`)).toEqual(['b:0'])
  })
})
