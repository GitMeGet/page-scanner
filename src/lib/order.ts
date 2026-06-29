import type { PageRecord } from '../types'

export function orderedPages(pages: PageRecord[]): PageRecord[] {
  return [...pages].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
}

export function movePageOrder(pages: PageRecord[], fromIndex: number, toIndex: number): PageRecord[] {
  const ordered = orderedPages(pages)
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return ordered
  if (fromIndex >= ordered.length || toIndex >= ordered.length) return ordered

  const [page] = ordered.splice(fromIndex, 1)
  ordered.splice(toIndex, 0, page)
  return ordered.map((item, order) => ({ ...item, order }))
}
