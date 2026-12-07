import browser from 'webextension-polyfill'
import type {
  CollectionCalcEntry,
  CollectionIndexEntry,
  CollectionItemEntry,
  ExtensionStorage,
  LastCollectionRecord,
  SizeBadgePosition,
  SizeCacheLookup,
  SizeCacheMap,
  SortDirection,
  SteamCollectionInfo,
  SyncProgressState,
} from '../types/index.ts'

const SIZE_CACHE_KEY = 'scsv_size_cache_v1'
const SIZE_CACHE_MAX_ENTRIES = 20000
const SIZE_CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 90 // 90 days
const COLLECTION_CALC_TTL_MS = 48 * 60 * 60 * 1000 // 48 hours

export const STORAGE_KEYS = {
  HIDE_COLLECTED_IN_SEARCH: 'scsv_hide_collected_in_search',
  AUTO_CALCULATE: 'scsv_auto_calculate',
  ANIMATION_DELAYS: 'scsv_animation_delays',
  SIZE_BADGE_POSITION: 'scsv_size_badge_position',
  COLLECTION_CALC: 'scsv_collection_calc_v1',
} as const

const LAST_COLLECTION_KEY = 'scsv_last_collection'
const SYNC_STATE_KEY = 'scsv_sync_state'

export class StorageManager {
  static readonly SIZE_CACHE_KEY = SIZE_CACHE_KEY
  static readonly SIZE_CACHE_MAX_ENTRIES = SIZE_CACHE_MAX_ENTRIES
  static readonly SIZE_CACHE_TTL_MS = SIZE_CACHE_TTL_MS
  static readonly COLLECTION_CALC_TTL_MS = COLLECTION_CALC_TTL_MS

  static collectionIndexKey(steamId: string): `scsv_collections_cache_${string}` {
    return `scsv_collections_cache_${steamId}`
  }

  static collectionCacheKey(steamId: string): `scsv_collection_cache_${string}` {
    return `scsv_collection_cache_${steamId}`
  }

  static likedItemsKey(steamId: string, collectionId: string): `likedItems_${string}` {
    return `likedItems_${steamId}_${collectionId}`
  }

  static collectionSortKey(collectionId?: string): `scsv_sort_${string}` {
    return `scsv_sort_${collectionId ?? 'unknown'}`
  }

  static myWorkshopSortKey(appId?: string): `scsv_sort_${string}` {
    return `scsv_sort_myworkshop_${appId ?? 'all'}`
  }

  static async get<K extends keyof ExtensionStorage>(
    key: K
  ): Promise<ExtensionStorage[K] | undefined> {
    try {
      const result = await browser.storage.local.get(key)
      return result[key] as ExtensionStorage[K] | undefined
    } catch (error) {
      console.error('Error getting storage:', error)
      return undefined
    }
  }

  static async set<K extends keyof ExtensionStorage>(
    key: K,
    value: ExtensionStorage[K]
  ): Promise<void> {
    try {
      await browser.storage.local.set({ [key]: value })
    } catch (error) {
      console.error('Error setting storage:', error)
      throw error
    }
  }

  static async remove(key: keyof ExtensionStorage): Promise<void> {
    try {
      await browser.storage.local.remove(key)
    } catch (error) {
      console.error('Error removing from storage:', error)
      throw error
    }
  }

  static async clear(): Promise<void> {
    try {
      await browser.storage.local.clear()
    } catch (error) {
      console.error('Error clearing storage:', error)
      throw error
    }
  }

  static async getAllLikedItems(): Promise<string[]> {
    try {
      const allStorage = await browser.storage.local.get(null)
      return Object.keys(allStorage).filter(key => key.startsWith('likedItems_'))
    } catch (error) {
      console.error('Error getting liked items:', error)
      return []
    }
  }

  static async clearAllLikedItems(): Promise<void> {
    try {
      const likedKeys = await this.getAllLikedItems()
      for (const key of likedKeys) {
        await this.remove(key as keyof ExtensionStorage)
      }
    } catch (error) {
      console.error('Error clearing liked items:', error)
      throw error
    }
  }

  static readonly sizeCache = {
    async getAll(): Promise<SizeCacheMap> {
      const raw = await StorageManager.get(SIZE_CACHE_KEY)
      if (!raw || typeof raw !== 'object') return {}
      return raw
    },

    async getMany(itemIds: string[], now = Date.now()): Promise<SizeCacheLookup> {
      const all = await this.getAll()
      const cutoff = now - SIZE_CACHE_TTL_MS
      const sizes: Record<string, number> = {}
      const titles: Record<string, string> = {}

      for (const id of itemIds) {
        const entry = all[id]
        if (!entry || typeof entry.b !== 'number' || entry.t < cutoff) continue
        sizes[id] = entry.b
        if (entry.n) titles[id] = entry.n
      }

      return { sizes, titles }
    },

    async setMany(
      entries: Record<string, { bytes: number; title?: string }>,
      now = Date.now()
    ): Promise<void> {
      const ids = Object.keys(entries)
      if (ids.length === 0) return

      try {
        const all = { ...(await this.getAll()) }
        for (const id of ids) {
          all[id] = { b: entries[id].bytes, n: entries[id].title, t: now }
        }

        const cutoff = now - SIZE_CACHE_TTL_MS
        let kept = Object.entries(all).filter(
          ([, entry]) => entry && typeof entry.b === 'number' && entry.t >= cutoff
        )

        if (kept.length > SIZE_CACHE_MAX_ENTRIES) {
          kept = kept.sort((a, b) => b[1].t - a[1].t).slice(0, SIZE_CACHE_MAX_ENTRIES)
        }

        const next: SizeCacheMap = {}
        for (const [id, entry] of kept) {
          next[id] = entry
        }

        await StorageManager.set(SIZE_CACHE_KEY, next)
      } catch (error) {
        console.warn('Could not write size cache:', error)
      }
    },

    async clear(): Promise<void> {
      await StorageManager.remove(SIZE_CACHE_KEY)
    },
  }

  static readonly collectionCalc = {
    async get(collectionId: string, now = Date.now()): Promise<CollectionCalcEntry | null> {
      const raw = await StorageManager.get(STORAGE_KEYS.COLLECTION_CALC)
      if (!raw || typeof raw !== 'object') return null

      const entry = raw[collectionId]
      if (!entry || typeof entry !== 'object' || typeof entry.updatedAt !== 'number') {
        return null
      }

      if (now - entry.updatedAt > COLLECTION_CALC_TTL_MS) {
        return null
      }

      return entry
    },

    async set(collectionId: string, entry: CollectionCalcEntry): Promise<void> {
      const raw = await StorageManager.get(STORAGE_KEYS.COLLECTION_CALC)
      const all: Record<string, CollectionCalcEntry> =
        raw && typeof raw === 'object' ? { ...raw } : {}
      all[collectionId] = entry
      await StorageManager.set(STORAGE_KEYS.COLLECTION_CALC, all)
    },

    async clear(): Promise<void> {
      await StorageManager.remove(STORAGE_KEYS.COLLECTION_CALC)
    },
  }

  static readonly collectionIndex = {
    async save(steamId: string, collections: SteamCollectionInfo[]): Promise<void> {
      const index: CollectionIndexEntry[] = collections.map(collection => ({
        id: collection.publishedfileid,
        title: collection.title,
        count: collection.num_children,
        itemIds: Array.isArray(collection.children)
          ? collection.children.map(child => child.publishedfileid)
          : [],
      }))

      try {
        await StorageManager.set(StorageManager.collectionIndexKey(steamId), index)
      } catch (error) {
        console.warn('Could not store collection index:', error)
      }
    },

    async load(steamId: string): Promise<CollectionIndexEntry[]> {
      const stored = await StorageManager.get(StorageManager.collectionIndexKey(steamId))
      return Array.isArray(stored) ? stored : []
    },
  }

  static readonly collectionItems = {
    async load(
      steamId: string
    ): Promise<Record<string, Array<CollectionItemEntry | string>>> {
      const stored = await StorageManager.get(StorageManager.collectionCacheKey(steamId))
      return stored && typeof stored === 'object' ? stored : {}
    },

    async save(
      steamId: string,
      cache: Record<string, Array<CollectionItemEntry | string>>
    ): Promise<void> {
      await StorageManager.set(StorageManager.collectionCacheKey(steamId), cache)
    },
  }

  static async getLastCollection(): Promise<LastCollectionRecord | undefined> {
    return this.get(LAST_COLLECTION_KEY)
  }

  static async setLastCollection(record: LastCollectionRecord): Promise<void> {
    await this.set(LAST_COLLECTION_KEY, record)
  }

  static async getSortDirection(key: `scsv_sort_${string}`): Promise<SortDirection> {
    const val = await this.get(key)
    return val === 'asc' || val === 'desc' || val === 'none' ? val : 'none'
  }

  static async setSortDirection(
    key: `scsv_sort_${string}`,
    direction: SortDirection
  ): Promise<void> {
    await this.set(key, direction)
  }

  static async getLikedItems(steamId: string, collectionId: string): Promise<string[]> {
    const stored = await this.get(this.likedItemsKey(steamId, collectionId))
    return Array.isArray(stored) ? stored : []
  }

  static async addLikedItem(
    steamId: string,
    collectionId: string,
    itemId: string
  ): Promise<string[]> {
    const key = this.likedItemsKey(steamId, collectionId)
    const current = await this.getLikedItems(steamId, collectionId)
    if (!current.includes(itemId)) {
      const updated = [...current, itemId]
      await this.set(key, updated)
      return updated
    }
    return current
  }

  static async getSyncState(): Promise<SyncProgressState | undefined> {
    return this.get(SYNC_STATE_KEY)
  }

  static async setSyncState(state: SyncProgressState): Promise<void> {
    await this.set(SYNC_STATE_KEY, state)
  }

  static async clearSyncState(): Promise<void> {
    await this.remove(SYNC_STATE_KEY)
  }

  static async getHideCollectedInSearch(): Promise<boolean> {
    const val = await this.get(STORAGE_KEYS.HIDE_COLLECTED_IN_SEARCH)
    return val === true
  }

  static async setHideCollectedInSearch(enabled: boolean): Promise<void> {
    await this.set(STORAGE_KEYS.HIDE_COLLECTED_IN_SEARCH, enabled)
  }

  static async getAutoCalculate(): Promise<boolean> {
    const val = await this.get(STORAGE_KEYS.AUTO_CALCULATE)
    return val !== false
  }

  static async setAutoCalculate(enabled: boolean): Promise<void> {
    await this.set(STORAGE_KEYS.AUTO_CALCULATE, enabled)
  }

  static async getAnimationDelays(): Promise<boolean> {
    const val = await this.get(STORAGE_KEYS.ANIMATION_DELAYS)
    return val !== false
  }

  static async setAnimationDelays(enabled: boolean): Promise<void> {
    await this.set(STORAGE_KEYS.ANIMATION_DELAYS, enabled)
  }

  static async getSizeBadgePosition(): Promise<SizeBadgePosition> {
    const val = await this.get(STORAGE_KEYS.SIZE_BADGE_POSITION)
    return val === 'inside' ? 'inside' : 'left'
  }

  static async setSizeBadgePosition(position: SizeBadgePosition): Promise<void> {
    await this.set(STORAGE_KEYS.SIZE_BADGE_POSITION, position)
  }
}
