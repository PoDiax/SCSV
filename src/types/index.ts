export interface SteamPublishedFileDetail {
  result: number
  publishedfileid: string
  file_size?: number | string
  title?: string
}

export interface SteamCollectionChild {
  publishedfileid: string
  sortorder?: number
  file_type?: number
}

export interface SteamCollectionDetail {
  publishedfileid?: string
  result?: number
  children?: SteamCollectionChild[]
}

export interface SteamAPIResponse {
  response: {
    result?: number
    resultcount?: number
    collectiondetails?: SteamCollectionDetail[]
    publishedfiledetails?: SteamPublishedFileDetail[]
  }
}

export interface WorkshopSizeResult {
  totalSizeBytes: number
  itemSizes: Record<string, number | string>
  itemTitles: Record<string, string>
  failedIds: string[]
}

export interface SteamUser {
  sessionId: string
  steamId: string
}

export interface SteamCollectionInfo {
  publishedfileid: string
  title: string
  app_name: string
  num_children: number
  children: Array<{ publishedfileid: string; file_type: number }>
}

export interface CollectionItemEntry {
  id: string
  title: string
}

export interface CachedSizeEntry {
  b: number
  n?: string
  t: number
}

export type SizeCacheMap = Record<string, CachedSizeEntry>

export interface SizeCacheLookup {
  sizes: Record<string, number>
  titles: Record<string, string>
}

export interface CollectionIndexEntry {
  id: string
  title: string
  count: number
  itemIds: string[]
}

export interface LastCollectionRecord {
  id: string
  title: string
  itemIds: string[]
  ts: number
}

export type SortDirection = 'none' | 'desc' | 'asc'

export type SizeBadgePosition = 'left' | 'inside'

export type SyncStatus = 'idle' | 'syncing' | 'done' | 'error'

export interface CollectionCalcEntry {
  totalSize: number
  missingCount: number
  itemCount: number
  itemSignature: string
  updatedAt: number
}

export interface SyncProgressState {
  status: SyncStatus
  phase?: string
  current?: number
  total?: number
  steamId?: string
  collectionCount?: number
  updatedAt: number
  completedAt?: number
  error?: string
}

export interface ItemSize {
  [key: string]: number | string
}

export interface ExtensionStorage {
  useGB?: boolean
  scsv_hide_collected_in_search?: boolean
  scsv_auto_calculate?: boolean
  scsv_animation_delays?: boolean
  scsv_size_badge_position?: SizeBadgePosition
  scsv_size_cache_v1?: SizeCacheMap
  scsv_collection_calc_v1?: Record<string, CollectionCalcEntry>
  scsv_last_collection?: LastCollectionRecord
  scsv_sync_state?: SyncProgressState
  [key: `scsv_collections_cache_${string}`]: CollectionIndexEntry[]
  [key: `scsv_collection_cache_${string}`]: Record<string, Array<CollectionItemEntry | string>>
  [key: `scsv_sort_${string}`]: SortDirection
  [key: `likedItems_${string}`]: string[]
}

export interface LikeResponse {
  success: number
  results?: { [key: string]: number }
}

export interface VoteUpBurstResult {
  status: 'liked' | 'rate_limited' | 'failed'
  burstExceeded?: boolean
  raw?: LikeResponse
}

export type StatusType = 'success' | 'error' | 'info' | 'warning'

export interface StatusMessage {
  message: string
  type: StatusType
  timestamp: number
}
