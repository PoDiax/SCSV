// Fix for Vite HMR in MV3 service workers
if (typeof window === 'undefined') {
  ;(self as unknown as { window: unknown }).window = self
}

import browser from 'webextension-polyfill'
import { SteamAPI } from '@/utils/steamAPI'
import { StorageManager } from '@/utils/storage'
import type {
  CollectionItemEntry,
  SteamCollectionInfo,
  SyncProgressState,
} from '@/types'

export const SYNC_ALARM_NAME = 'scsv-auto-sync'
export const SYNC_INTERVAL_MINUTES = 30
const AUTO_SYNC_THROTTLE_MS = 24 * 60 * 60 * 1000
const SIZE_SYNC_BATCH_SIZE = 100
const SIZE_SYNC_DELAY_MS = 500

export type SyncSource = 'alarm' | 'install' | 'startup' | 'manual'

export interface SyncResult {
  ok: boolean
  steamId?: string
  totalCollections?: number
  error?: string
}

let inFlightSync: Promise<SyncResult> | null = null

async function writeSyncState(state: SyncProgressState): Promise<void> {
  try {
    if (state.completedAt === undefined) {
      const prev = await StorageManager.getSyncState()
      if (typeof prev?.completedAt === 'number') {
        state = { ...state, completedAt: prev.completedAt }
      }
    }
    await StorageManager.setSyncState(state)
  } catch (error) {
    console.warn('Failed to persist sync state:', error)
  }
}

async function readSyncState(): Promise<SyncProgressState> {
  const stored = await StorageManager.getSyncState()
  if (stored && typeof stored === 'object') {
    return stored
  }

  return {
    status: 'idle',
    current: 0,
    total: 0,
    updatedAt: Date.now(),
  }
}

async function ensureSyncAlarm(): Promise<void> {
  const existing = await browser.alarms.get(SYNC_ALARM_NAME)
  if (!existing) {
    browser.alarms.create(SYNC_ALARM_NAME, {
      periodInMinutes: SYNC_INTERVAL_MINUTES,
    })
  }
}

function mergeCollectionIntoCache(
  cache: Record<string, Array<CollectionItemEntry | string>>,
  collection: SteamCollectionInfo
): void {
  if (!Array.isArray(collection.children)) return

  for (const child of collection.children) {
    const itemId = child.publishedfileid
    if (!itemId) continue

    if (!cache[itemId]) {
      cache[itemId] = []
    }

    const legacyIndex = cache[itemId].findIndex(
      (entry) => typeof entry === 'string' && entry === collection.title
    )
    if (legacyIndex !== -1) {
      cache[itemId].splice(legacyIndex, 1)
    }

    const alreadyPresent = cache[itemId].some(
      (entry) => typeof entry !== 'string' && entry.id === collection.publishedfileid
    )
    if (!alreadyPresent) {
      cache[itemId].push({
        id: collection.publishedfileid,
        title: collection.title,
      })
    }
  }
}

function collectUniqueItemIds(collections: SteamCollectionInfo[]): string[] {
  const ids = new Set<string>()
  for (const collection of collections) {
    if (!Array.isArray(collection.children)) continue
    for (const child of collection.children) {
      if (child.publishedfileid) {
        ids.add(child.publishedfileid)
      }
    }
  }
  return Array.from(ids)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function syncMissingItemSizes(
  collections: SteamCollectionInfo[],
  steamId: string,
  collectionCount: number
): Promise<void> {
  const uniqueItemIds = collectUniqueItemIds(collections)
  if (uniqueItemIds.length === 0) return

  const { sizes: cachedSizes } = await StorageManager.sizeCache.getMany(uniqueItemIds)
  const missingIds = uniqueItemIds.filter((id) => typeof cachedSizes[id] !== 'number')
  if (missingIds.length === 0) return

  const totalMissing = missingIds.length
  await writeSyncState({
    status: 'syncing',
    phase: 'sizes',
    current: 0,
    total: totalMissing,
    steamId,
    collectionCount,
    updatedAt: Date.now(),
  })

  for (let i = 0; i < totalMissing; i += SIZE_SYNC_BATCH_SIZE) {
    const chunk = missingIds.slice(i, i + SIZE_SYNC_BATCH_SIZE)

    try {
      const result = await SteamAPI.calculateWorkshopItemsSize(chunk)
      const entries: Record<string, { bytes: number; title?: string }> = {}

      for (const [id, size] of Object.entries(result.itemSizes)) {
        if (typeof size === 'number' && Number.isFinite(size) && size >= 0) {
          entries[id] = {
            bytes: size,
            title: result.itemTitles[id],
          }
        }
      }

      if (Object.keys(entries).length > 0) {
        await StorageManager.sizeCache.setMany(entries)
      }
    } catch (error) {
      console.warn('Background size sync batch failed:', error)
    }

    const current = Math.min(i + chunk.length, totalMissing)
    await writeSyncState({
      status: 'syncing',
      phase: 'sizes',
      current,
      total: totalMissing,
      steamId,
      collectionCount,
      updatedAt: Date.now(),
    })

    if (i + SIZE_SYNC_BATCH_SIZE < totalMissing) {
      await sleep(SIZE_SYNC_DELAY_MS)
    }
  }
}

async function runSync(source: SyncSource): Promise<SyncResult> {
  if (source === 'alarm' || source === 'startup') {
    const prevState = await StorageManager.getSyncState()
    if (
      typeof prevState?.completedAt === 'number' &&
      Date.now() - prevState.completedAt < AUTO_SYNC_THROTTLE_MS
    ) {
      return {
        ok: true,
        steamId: prevState.steamId,
        totalCollections: prevState.collectionCount,
      }
    }
  }

  await writeSyncState({
    status: 'syncing',
    phase: 'auth',
    current: 0,
    total: 0,
    updatedAt: Date.now(),
  })

  try {
    const user = await SteamAPI.getCurrentUser(source === 'manual')
    if (!user) {
      await writeSyncState({
        status: 'error',
        phase: 'auth',
        current: 0,
        total: 0,
        error: 'NOT_LOGGED_IN',
        updatedAt: Date.now(),
      })
      return { ok: false, error: 'NOT_LOGGED_IN' }
    }

    await writeSyncState({
      status: 'syncing',
      phase: 'fetching',
      current: 0,
      total: 0,
      steamId: user.steamId,
      updatedAt: Date.now(),
    })

    const collections = await SteamAPI.getMyCollections()
    const total = collections.length

    if (total === 0) {
      await StorageManager.collectionIndex.save(user.steamId, [])
      const completedAt = Date.now()
      await writeSyncState({
        status: 'done',
        phase: 'done',
        current: 0,
        total: 0,
        steamId: user.steamId,
        collectionCount: 0,
        updatedAt: completedAt,
        completedAt,
      })
      return { ok: true, steamId: user.steamId, totalCollections: 0 }
    }

    const itemCache = await StorageManager.collectionItems.load(user.steamId)
    const progressStep = Math.max(1, Math.floor(total / 20))

    for (let i = 0; i < total; i++) {
      mergeCollectionIntoCache(itemCache, collections[i])

      const current = i + 1
      if (current % progressStep === 0 || current === total) {
        await writeSyncState({
          status: 'syncing',
          phase: 'indexing',
          current,
          total,
          steamId: user.steamId,
          collectionCount: total,
          updatedAt: Date.now(),
        })
      }
    }

    await Promise.all([
      StorageManager.collectionItems.save(user.steamId, itemCache),
      StorageManager.collectionIndex.save(user.steamId, collections),
    ])

    await syncMissingItemSizes(collections, user.steamId, total)

    const completedAt = Date.now()
    await writeSyncState({
      status: 'done',
      phase: 'done',
      current: total,
      total,
      steamId: user.steamId,
      collectionCount: total,
      updatedAt: completedAt,
      completedAt,
    })

    return { ok: true, steamId: user.steamId, totalCollections: total }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error('Background collection sync failed:', error)
    await writeSyncState({
      status: 'error',
      current: 0,
      total: 0,
      error: message,
      updatedAt: Date.now(),
    })
    return { ok: false, error: message }
  }
}

export function performSync(source: SyncSource): Promise<SyncResult> {
  if (inFlightSync) {
    return inFlightSync
  }

  inFlightSync = runSync(source).finally(() => {
    inFlightSync = null
  })
  return inFlightSync
}

browser.runtime.onInstalled.addListener((details) => {
  console.log('Steam Collection Size Viewer installed/updated:', details.reason)

  if (details.reason === 'install') {
    void StorageManager.set('useGB', false)
  }

  void ensureSyncAlarm()
  void performSync('install')
})

browser.runtime.onStartup.addListener(() => {
  console.log('Steam Collection Size Viewer started')
  void ensureSyncAlarm()
  void performSync('startup')
})

browser.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === SYNC_ALARM_NAME) {
    void performSync('alarm')
  }
})

// @ts-ignore webextension-polyfill message listener return types allow Promise
browser.runtime.onMessage.addListener((message: unknown) => {
  if (!message || typeof message !== 'object') {
    return false
  }

  const msg = message as { type?: string; action?: string }
  const kind = msg.type ?? msg.action

  if (kind === 'SYNC_COLLECTIONS') {
    return performSync('manual')
  }

  if (kind === 'GET_SYNC_STATE') {
    return readSyncState()
  }

  return false
})

self.onerror = function (message, source, lineno, colno, error) {
  console.error('Background script error:', { message, source, lineno, colno, error })
}

console.log('Steam Collection Size Viewer background script loaded')
