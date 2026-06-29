import { describe, expect, it } from 'vitest'
import type { PageRecord } from '../types'
import { movePageOrder, orderedPages } from './order'

function page(id: string, order: number): PageRecord {
  return {
    id,
    order,
    sessionId: 'session',
    createdAt: order,
    width: 100,
    height: 100,
    mimeType: 'image/jpeg',
    blob: new Blob(['x']),
    cropCorners: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
    processingMode: 'color',
  }
}

describe('page ordering', () => {
  it('sorts by stored order', () => {
    expect(orderedPages([page('b', 1), page('a', 0)]).map((item) => item.id)).toEqual(['a', 'b'])
  })

  it('moves pages and rewrites contiguous order values', () => {
    const result = movePageOrder([page('a', 0), page('b', 1), page('c', 2)], 0, 2)
    expect(result.map((item) => `${item.id}:${item.order}`)).toEqual(['b:0', 'c:1', 'a:2'])
  })
})
