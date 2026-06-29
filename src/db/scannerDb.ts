import Dexie, { type Table } from 'dexie'
import type { PageRecord, SessionRecord } from '../types'
import { createId } from '../lib/image'
import { orderedPages } from '../lib/order'

const ACTIVE_SESSION_KEY = 'page-scanner-active-session'

class ScannerDatabase extends Dexie {
  sessions!: Table<SessionRecord, string>
  pages!: Table<PageRecord, string>

  constructor() {
    super('page-scanner-web')
    this.version(1).stores({
      sessions: 'id, updatedAt',
      pages: 'id, sessionId, order, createdAt',
    })
  }
}

export const db = new ScannerDatabase()

export async function getOrCreateActiveSession(): Promise<SessionRecord> {
  const activeId = localStorage.getItem(ACTIVE_SESSION_KEY)
  if (activeId) {
    const active = await db.sessions.get(activeId)
    if (active) return active
  }

  const now = Date.now()
  const session: SessionRecord = {
    id: createId('session'),
    name: 'Notebook scan',
    createdAt: now,
    updatedAt: now,
    pageCount: 0,
  }
  await db.sessions.add(session)
  localStorage.setItem(ACTIVE_SESSION_KEY, session.id)
  return session
}

export async function listPages(sessionId: string): Promise<PageRecord[]> {
  const pages = await db.pages.where('sessionId').equals(sessionId).toArray()
  return orderedPages(pages)
}

export async function addPage(page: PageRecord): Promise<void> {
  await db.transaction('rw', db.pages, db.sessions, async () => {
    await db.pages.add(page)
    await db.sessions.update(page.sessionId, {
      updatedAt: Date.now(),
      pageCount: await db.pages.where('sessionId').equals(page.sessionId).count(),
    })
  })
}

export async function deletePage(page: PageRecord): Promise<void> {
  await db.transaction('rw', db.pages, db.sessions, async () => {
    await db.pages.delete(page.id)
    const pages = orderedPages(await db.pages.where('sessionId').equals(page.sessionId).toArray())
    await Promise.all(pages.map((item, order) => db.pages.update(item.id, { order })))
    await db.sessions.update(page.sessionId, {
      updatedAt: Date.now(),
      pageCount: pages.length,
    })
  })
}

export async function replacePageOrder(pages: PageRecord[]): Promise<void> {
  if (pages.length === 0) return
  const sessionId = pages[0].sessionId
  await db.transaction('rw', db.pages, db.sessions, async () => {
    await Promise.all(pages.map((page, order) => db.pages.update(page.id, { order })))
    await db.sessions.update(sessionId, { updatedAt: Date.now(), pageCount: pages.length })
  })
}

export async function clearSession(sessionId: string): Promise<void> {
  await db.transaction('rw', db.pages, db.sessions, async () => {
    await db.pages.where('sessionId').equals(sessionId).delete()
    await db.sessions.update(sessionId, { updatedAt: Date.now(), pageCount: 0 })
  })
}

export async function clearAllData(): Promise<void> {
  await db.transaction('rw', db.pages, db.sessions, async () => {
    await db.pages.clear()
    await db.sessions.clear()
  })
  localStorage.removeItem(ACTIVE_SESSION_KEY)
}
