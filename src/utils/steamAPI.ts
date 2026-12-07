import type {
  LikeResponse,
  SteamAPIResponse,
  SteamCollectionInfo,
  SteamUser,
  VoteUpBurstResult,
  WorkshopSizeResult,
} from '../types/index.ts'

export interface BatchSizeOptions {
  timeoutMs?: number
  retryDelayMs?: number
}

/**
 * Tracks Steam status-15 (rate-limit / private-item) responses over a sliding
 * time window to detect burst limits during "Like All" operations.
 */
export class LikeBurstTracker {
  private timestamps: number[] = []
  private readonly windowMs: number
  private readonly threshold: number

  constructor(windowMs = 5000, threshold = 5) {
    this.windowMs = windowMs
    this.threshold = threshold
  }

  record(now = Date.now()): boolean {
    this.timestamps.push(now)
    this.timestamps = this.timestamps.filter(ts => now - ts <= this.windowMs)
    return this.timestamps.length >= this.threshold
  }

  reset(): void {
    this.timestamps = []
  }
}

export class SteamAPI {
  private static readonly BASE_URL = 'https://api.steampowered.com'
  private static readonly COMMUNITY_URL = 'https://steamcommunity.com'
  private static readonly COLLECTION_ENDPOINT = '/ISteamRemoteStorage/GetCollectionDetails/v1/'
  private static readonly FILE_DETAILS_ENDPOINT = '/ISteamRemoteStorage/GetPublishedFileDetails/v1/'

  private static readonly CHUNK_SIZE = 100
  private static readonly REQUEST_TIMEOUT_MS = 15000
  private static readonly RETRY_DELAY_MS = 600
  private static readonly USER_CACHE_TTL_MS = 60_000

  private static cachedUser: { user: SteamUser | null; expiresAt: number } | null = null
  private static pendingUserFetch: Promise<SteamUser | null> | null = null

  static clearCurrentUserCache(): void {
    this.cachedUser = null
    this.pendingUserFetch = null
  }

  static async getCollectionDetails(collectionId: string): Promise<SteamAPIResponse> {
    const response = await fetch(`${this.BASE_URL}${this.COLLECTION_ENDPOINT}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        collectioncount: '1',
        'publishedfileids[0]': collectionId,
      }),
    })

    if (!response.ok) {
      throw new Error(`Failed to fetch collection details: ${response.status}`)
    }

    return response.json()
  }

  static async getFileDetails(fileId: string): Promise<SteamAPIResponse> {
    const response = await fetch(`${this.BASE_URL}${this.FILE_DETAILS_ENDPOINT}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        itemcount: '1',
        'publishedfileids[0]': fileId,
      }),
    })

    if (!response.ok) {
      throw new Error(`Failed to fetch file details: ${response.status}`)
    }

    return response.json()
  }

  static async calculateWorkshopItemsSize(
    items: string[],
    options: BatchSizeOptions = {}
  ): Promise<WorkshopSizeResult> {
    const timeoutMs = options.timeoutMs ?? this.REQUEST_TIMEOUT_MS
    const retryDelayMs = options.retryDelayMs ?? this.RETRY_DELAY_MS

    let totalSizeBytes = 0
    const itemSizes: Record<string, number | string> = {}
    const itemTitles: Record<string, string> = {}
    const failedIds: string[] = []

    for (let i = 0; i < items.length; i += this.CHUNK_SIZE) {
      const chunk = items.slice(i, i + this.CHUNK_SIZE)
      let data: SteamAPIResponse | null = null

      for (let attempt = 0; attempt < 2 && !data; attempt++) {
        try {
          data = await this.fetchFileDetailsChunk(chunk, timeoutMs)
        } catch (error) {
          if (attempt === 0) {
            if (retryDelayMs > 0) {
              await new Promise(resolve => setTimeout(resolve, retryDelayMs))
            }
          } else {
            console.error('Failed to fetch size for chunk:', error)
          }
        }
      }

      if (!data) {
        for (const id of chunk) {
          itemSizes[id] = 'N/A'
          failedIds.push(id)
        }
        continue
      }

      const details = data.response?.publishedfiledetails ?? []
      for (const item of details) {
        const parsedSize =
          item.file_size !== undefined && item.file_size !== null
            ? Number(item.file_size)
            : NaN

        if (item.result === 1 && Number.isFinite(parsedSize) && parsedSize >= 0) {
          totalSizeBytes += parsedSize
          itemSizes[item.publishedfileid] = parsedSize
          if (item.title) {
            itemTitles[item.publishedfileid] = item.title
          }
        } else {
          itemSizes[item.publishedfileid] = 'N/A'
          failedIds.push(item.publishedfileid)
        }
      }

      for (const id of chunk) {
        if (!(id in itemSizes)) {
          itemSizes[id] = 'N/A'
          failedIds.push(id)
        }
      }
    }

    return { totalSizeBytes, itemSizes, itemTitles, failedIds }
  }

  private static async fetchFileDetailsChunk(
    chunk: string[],
    timeoutMs: number
  ): Promise<SteamAPIResponse> {
    const body = new URLSearchParams({
      itemcount: chunk.length.toString(),
    })

    chunk.forEach((id, index) => {
      body.append(`publishedfileids[${index}]`, id)
    })

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), timeoutMs)

    try {
      const response = await fetch(`${this.BASE_URL}${this.FILE_DETAILS_ENDPOINT}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
        signal: controller.signal,
      })

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`)
      }

      return await response.json()
    } finally {
      clearTimeout(timeout)
    }
  }

  static async getCurrentUser(forceRefresh = false): Promise<SteamUser | null> {
    const now = Date.now()
    if (!forceRefresh && this.cachedUser && now < this.cachedUser.expiresAt) {
      return this.cachedUser.user
    }

    if (!forceRefresh && this.pendingUserFetch) {
      return this.pendingUserFetch
    }

    this.pendingUserFetch = this.fetchCurrentUser()
      .then(user => {
        this.cachedUser = {
          user,
          expiresAt: Date.now() + this.USER_CACHE_TTL_MS,
        }
        return user
      })
      .finally(() => {
        this.pendingUserFetch = null
      })

    return this.pendingUserFetch
  }

  private static async fetchCurrentUser(): Promise<SteamUser | null> {
    try {
      const response = await fetch(`${this.COMMUNITY_URL}/`, {
        credentials: 'include',
      })
      if (!response.ok) return null

      const text = await response.text()
      const sessionMatch = text.match(/g_sessionID\s*=\s*["']([^"']+)["']/)
      const steamIdMatch = text.match(/g_steamID\s*=\s*["']([^"']+)["']/)

      if (sessionMatch && steamIdMatch) {
        return {
          sessionId: sessionMatch[1],
          steamId: steamIdMatch[1],
        }
      }
      return null
    } catch (error) {
      console.error('Failed to get Steam current user:', error)
      return null
    }
  }

  static async getMyCollections(appId?: string): Promise<SteamCollectionInfo[]> {
    const user = await this.getCurrentUser()
    if (!user) {
      throw new Error('Not logged into Steam')
    }

    const body = new URLSearchParams()
    if (appId) {
      body.append('appid', appId)
    }
    body.append('sessionid', user.sessionId)

    const response = await fetch(`${this.COMMUNITY_URL}/sharedfiles/ajaxgetmycollections`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      },
      body: body.toString(),
    })

    if (!response.ok) {
      throw new Error(`API Error: ${response.status}`)
    }

    const data = await response.json()
    return data?.all_collections?.publishedfiledetails ?? []
  }

  static async toggleItemInCollection(
    collectionId: string,
    collectionTitle: string,
    itemId: string,
    action: 'add' | 'remove'
  ): Promise<boolean> {
    const user = await this.getCurrentUser()
    if (!user) {
      throw new Error('Not logged into Steam')
    }

    const body = new URLSearchParams()
    body.append('sessionID', user.sessionId)
    body.append('publishedfileid', itemId)
    body.append(`collections[${collectionId}][${action}]`, 'true')
    body.append(`collections[${collectionId}][title]`, collectionTitle)

    const response = await fetch(`${this.COMMUNITY_URL}/sharedfiles/ajaxaddtocollections`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      },
      body: body.toString(),
    })

    if (!response.ok) {
      throw new Error(`API Error: ${response.status}`)
    }

    const data = await response.json()
    return data?.success === 1
  }

  static async likeItem(sessionId: string, itemId: string): Promise<LikeResponse> {
    const response = await fetch(`${this.COMMUNITY_URL}/sharedfiles/voteup`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ sessionid: sessionId, id: itemId }),
    })

    if (!response.ok) {
      throw new Error(`Failed to like item: ${response.status}`)
    }

    return response.json()
  }

  static isRateLimitedResponse(data: LikeResponse | null | undefined): boolean {
    if (!data) return false
    return data.success === 15 || Object.values(data.results ?? {}).includes(15)
  }

  static async likeItemWithBurstCheck(
    sessionId: string,
    itemId: string,
    tracker: LikeBurstTracker
  ): Promise<VoteUpBurstResult> {
    try {
      const data = await this.likeItem(sessionId, itemId)
      if (this.isRateLimitedResponse(data)) {
        return {
          status: 'rate_limited',
          burstExceeded: tracker.record(),
          raw: data,
        }
      }
      if (data.success === 1) {
        return { status: 'liked', raw: data }
      }
      return { status: 'failed', raw: data }
    } catch {
      return { status: 'failed' }
    }
  }
}
