<template>
  <div class="popup-container bg-steam-dark text-steam-green min-w-[200px] max-w-[400px] w-full">
    <div class="flex flex-col items-center justify-center p-4 space-y-3">
      <header class="scsv-header w-full animate-fade-in">
        <div class="scsv-header-brand">
          <img
            src="/icon.png"
            alt="Steam Collection Size Viewer"
            class="scsv-header-logo"
          >
          <h1 class="scsv-header-title">
            {{ getMessage('extensionName', undefined, 'Steam Collection Size Viewer') }}
          </h1>
        </div>
        <a
          href="https://steamcommunity.com/workshop/"
          target="_blank"
          rel="noopener noreferrer"
          class="scsv-workshop-pill"
          :title="getMessage('popup_workshop_link', undefined, 'Workshop')"
        >
          {{ getMessage('popup_workshop_link', undefined, 'Workshop') }}
        </a>
      </header>

      <SettingsPanel
        :hide-collected-in-search="hideCollectedInSearch"
        :auto-calculate="autoCalculate"
        :animation-delays="animationDelays"
        :use-g-b="useGB"
        :size-badge-position="sizeBadgePosition"
        @toggle="onHideCollectedToggle"
        @toggle-auto-calculate="onAutoCalculateToggle"
        @toggle-animation-delays="onAnimationDelaysToggle"
        @change-unit="onUnitChange"
        @change-size-position="onSizePositionChange"
      />

      <SyncPanel
        :is-syncing="isSyncing"
        :sync-phase="syncPhase"
        :sync-progress="syncProgress"
        :sync-current="syncCurrent"
        :sync-total="syncTotal"
        :cache-item-count="cacheItemCount"
        :cache-size-k-b="cacheSizeKB"
        :debug-cache-content="debugCacheContent"
        @sync="triggerSync"
      />

      <button
        type="button"
        @click="clearLikedAddons"
        :disabled="isClearing"
        class="steam-button px-4 py-2 bg-steam-light-green text-steam-dark rounded-lg font-semibold text-sm hover:bg-steam-green hover:text-white disabled:opacity-50 disabled:cursor-not-allowed min-w-[120px] w-full"
      >
        <span v-if="isClearing" class="flex items-center justify-center space-x-2">
          <div class="loading-spinner w-4 h-4"></div>
          <span>{{ getMessage('popup_clearing', undefined, 'Clearing...') }}</span>
        </span>
        <span v-else>{{ getMessage('popup_clear_btn', undefined, 'Clear Liked Addons') }}</span>
      </button>

      <CollectionOverview
        :collections="collections"
        :loaded="overviewLoaded"
      />

      <LargestItemsList
        :items="largestItems"
        :owned-items="ownedLargestItems"
        :collection-title="lastCollectionTitle"
      />

      <div v-if="statusMessage" class="animate-fade-in text-center">
        <p class="text-xs" :class="statusMessageClass">
          {{ statusMessage }}
        </p>
      </div>

      <div class="text-xs text-steam-light-blue text-center opacity-70">
        v{{ version }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import browser from 'webextension-polyfill'
import { version as pkgVersion } from '~/package.json'
import type { SizeBadgePosition } from '~/src/types'
import { FileFormatter } from '~/src/utils/formatter'
import { getMessage } from '~/src/utils/i18n'
import { SteamAPI } from '~/src/utils/steamAPI'
import { STORAGE_KEYS, StorageManager } from '~/src/utils/storage'
import CollectionOverview, { type CollectionSummary } from './components/CollectionOverview.vue'
import LargestItemsList, { type LargestItem } from './components/LargestItemsList.vue'
import SettingsPanel from './components/SettingsPanel.vue'
import SyncPanel from './components/SyncPanel.vue'

interface BackgroundSyncState {
  status: 'idle' | 'syncing' | 'completed' | 'done' | 'error'
  phase?: string
  progress?: number
  current?: number
  total?: number
  steamId?: string
  error?: string
  updatedAt?: number
}

interface SyncResponse {
  ok?: boolean
  steamId?: string
  totalCollections?: number
  error?: string
}

const version = browser.runtime?.getManifest?.()?.version || pkgVersion

const useGB = ref(false)
const hideCollectedInSearch = ref(false)
const autoCalculate = ref(true)
const animationDelays = ref(true)
const sizeBadgePosition = ref<SizeBadgePosition>('left')
const isClearing = ref(false)
const isSyncing = ref(false)
const syncPhase = ref('')
const syncProgress = ref(0)
const syncCurrent = ref(0)
const syncTotal = ref(0)
const cacheItemCount = ref(0)
const cacheSizeKB = ref(0)
const debugCacheContent = ref('')
const statusMessage = ref('')
const statusType = ref<'success' | 'error' | 'info'>('info')
const currentSteamId = ref<string | null>(null)

const collections = ref<CollectionSummary[]>([])
const largestItems = ref<LargestItem[]>([])
const ownedLargestItems = ref<LargestItem[]>([])
const lastCollectionTitle = ref('')
const overviewLoaded = ref(false)

let statusTimer: ReturnType<typeof setTimeout> | null = null

const statusMessageClass = computed(() => {
  switch (statusType.value) {
    case 'success':
      return 'text-steam-light-green'
    case 'error':
      return 'text-red-400'
    default:
      return 'text-steam-blue'
  }
})

const showMessage = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
  statusMessage.value = message
  statusType.value = type
  if (statusTimer) {
    clearTimeout(statusTimer)
  }
  statusTimer = setTimeout(() => {
    statusMessage.value = ''
    statusTimer = null
  }, 3000)
}

const applySyncState = (state: BackgroundSyncState | undefined) => {
  if (!state) return

  if (state.steamId) {
    currentSteamId.value = state.steamId
  }

  const current = state.current ?? 0
  const total = state.total ?? 0
  const progress =
    typeof state.progress === 'number'
      ? state.progress
      : total > 0
        ? Math.round((current / total) * 100)
        : 0

  syncCurrent.value = current
  syncTotal.value = total
  syncProgress.value = progress
  syncPhase.value = state.phase ?? ''
  isSyncing.value = state.status === 'syncing'
}

const loadSettings = async () => {
  try {
    const [
      storedUseGB,
      storedHideCollected,
      storedAutoCalculate,
      storedAnimationDelays,
      storedSizePosition,
    ] = await Promise.all([
      StorageManager.get('useGB'),
      StorageManager.getHideCollectedInSearch(),
      StorageManager.getAutoCalculate(),
      StorageManager.getAnimationDelays(),
      StorageManager.getSizeBadgePosition(),
    ])
    useGB.value = typeof storedUseGB === 'boolean' ? storedUseGB : false
    hideCollectedInSearch.value = storedHideCollected
    autoCalculate.value = storedAutoCalculate
    animationDelays.value = storedAnimationDelays
    sizeBadgePosition.value = storedSizePosition
  } catch (error) {
    console.error('Error loading settings:', error)
    showMessage(getMessage('msg_error_saving', undefined, 'Error saving settings'), 'error')
  }
}

const resolveSteamId = async (): Promise<string | null> => {
  if (currentSteamId.value) return currentSteamId.value
  const user = await SteamAPI.getCurrentUser()
  if (user?.steamId) {
    currentSteamId.value = user.steamId
    return user.steamId
  }
  return null
}

const loadCacheStats = async (steamId: string | null) => {
  try {
    if (!steamId) {
      cacheItemCount.value = 0
      cacheSizeKB.value = 0
      debugCacheContent.value = getMessage('msg_not_logged_in', undefined, 'Not logged into Steam.')
      return
    }

    const cache = await StorageManager.collectionItems.load(steamId)
    cacheItemCount.value = Object.keys(cache).length

    const serialized = JSON.stringify(cache, null, 2)
    const sizeBytes = new Blob([JSON.stringify(cache)]).size
    cacheSizeKB.value = Math.round(sizeBytes / 1024)
    debugCacheContent.value = serialized
  } catch (error) {
    console.error('Failed to load cache stats:', error)
  }
}

const loadOverview = async (steamId: string | null) => {
  try {
    if (!steamId) {
      collections.value = []
      largestItems.value = []
      ownedLargestItems.value = []
      lastCollectionTitle.value = ''
      return
    }

    const [index, sizes, last] = await Promise.all([
      StorageManager.collectionIndex.load(steamId),
      StorageManager.sizeCache.getAll(),
      StorageManager.getLastCollection(),
    ])

    collections.value = index
      .map((collection) => {
        let totalBytes = 0
        let knownCount = 0

        for (const itemId of collection.itemIds) {
          const entry = sizes[itemId]
          if (entry && typeof entry.b === 'number') {
            totalBytes += entry.b
            knownCount++
          }
        }

        return {
          id: collection.id,
          title: collection.title,
          count: collection.count,
          totalBytes,
          knownCount,
        }
      })
      .sort((a, b) => b.totalBytes - a.totalBytes)

    if (last?.itemIds?.length) {
      lastCollectionTitle.value = last.title || ''
      largestItems.value = last.itemIds
        .map((itemId) => ({
          id: itemId,
          title: sizes[itemId]?.n || itemId,
          bytes: sizes[itemId]?.b ?? 0,
        }))
        .filter((item) => item.bytes > 0)
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, 5)
        .map((item) => ({
          id: item.id,
          title: item.title,
          size: FileFormatter.formatSteamSize(item.bytes),
        }))
    } else {
      largestItems.value = []
      lastCollectionTitle.value = ''
    }

    const ownedItemCollections = new Map<string, string>()
    for (const collection of index) {
      for (const itemId of collection.itemIds) {
        if (!ownedItemCollections.has(itemId)) {
          ownedItemCollections.set(itemId, collection.title)
        }
      }
    }

    ownedLargestItems.value = Array.from(ownedItemCollections.entries())
      .map(([itemId, collectionTitle]) => ({
        id: itemId,
        title: sizes[itemId]?.n || itemId,
        bytes: sizes[itemId]?.b ?? 0,
        collectionTitle,
      }))
      .filter((item) => item.bytes > 0)
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 5)
      .map((item) => ({
        id: item.id,
        title: item.title,
        size: FileFormatter.formatSteamSize(item.bytes),
        collectionTitle: item.collectionTitle,
      }))
  } catch (error) {
    console.error('Failed to load overview:', error)
  } finally {
    overviewLoaded.value = true
  }
}

const refreshUserData = async () => {
  const steamId = await resolveSteamId()
  await Promise.all([loadCacheStats(steamId), loadOverview(steamId)])
}

const loadInitialSyncState = async () => {
  try {
    const state = (await browser.runtime.sendMessage({
      type: 'GET_SYNC_STATE',
    })) as BackgroundSyncState | undefined
    if (state) {
      applySyncState(state)
      return
    }
  } catch {
    // Fallback to direct storage read if background worker is waking up
  }

  const storedState = await StorageManager.getSyncState()
  applySyncState(storedState as BackgroundSyncState | undefined)
}

const onUnitChange = async (nextUseGB: boolean) => {
  if (nextUseGB === useGB.value) return
  const previous = useGB.value
  useGB.value = nextUseGB
  try {
    await StorageManager.set('useGB', nextUseGB)
    const unitLabel = nextUseGB ? 'GB' : 'MB'
    showMessage(
      `${getMessage('msg_unit_changed', undefined, 'Unit changed to')} ${unitLabel}`,
      'success'
    )
  } catch (error) {
    useGB.value = previous
    console.error('Error saving unit setting:', error)
    showMessage(getMessage('msg_error_saving', undefined, 'Error saving settings'), 'error')
  }
}

const onHideCollectedToggle = async (enabled: boolean) => {
  const previous = hideCollectedInSearch.value
  hideCollectedInSearch.value = enabled
  try {
    await StorageManager.setHideCollectedInSearch(enabled)
  } catch (error) {
    hideCollectedInSearch.value = previous
    console.error('Error saving hide-collected setting:', error)
    showMessage(getMessage('msg_error_saving', undefined, 'Error saving settings'), 'error')
  }
}

const onAutoCalculateToggle = async (enabled: boolean) => {
  const previous = autoCalculate.value
  autoCalculate.value = enabled
  try {
    await StorageManager.setAutoCalculate(enabled)
  } catch (error) {
    autoCalculate.value = previous
    console.error('Error saving auto-calculate setting:', error)
    showMessage(getMessage('msg_error_saving', undefined, 'Error saving settings'), 'error')
  }
}

const onAnimationDelaysToggle = async (enabled: boolean) => {
  const previous = animationDelays.value
  animationDelays.value = enabled
  try {
    await StorageManager.setAnimationDelays(enabled)
  } catch (error) {
    animationDelays.value = previous
    console.error('Error saving animation delays setting:', error)
    showMessage(getMessage('msg_error_saving', undefined, 'Error saving settings'), 'error')
  }
}

const onSizePositionChange = async (position: SizeBadgePosition) => {
  const previous = sizeBadgePosition.value
  sizeBadgePosition.value = position
  try {
    await StorageManager.setSizeBadgePosition(position)
  } catch (error) {
    sizeBadgePosition.value = previous
    console.error('Error saving size badge position setting:', error)
    showMessage(getMessage('msg_error_saving', undefined, 'Error saving settings'), 'error')
  }
}

const clearLikedAddons = async () => {
  isClearing.value = true
  try {
    const steamId = await resolveSteamId()
    if (!steamId) {
      showMessage(getMessage('msg_not_logged_in', undefined, 'Not logged into Steam.'), 'error')
      return
    }

    const prefix = `likedItems_${steamId}_`
    const likedKeys = await StorageManager.getAllLikedItems()
    const userLikedKeys = likedKeys.filter((key) => key.startsWith(prefix))

    for (const key of userLikedKeys) {
      await StorageManager.remove(key as `likedItems_${string}`)
    }

    showMessage(
      getMessage('msg_liked_cleared', undefined, 'Liked addons cleared for current user!'),
      'success'
    )
  } catch (error) {
    console.error('Error clearing liked addons:', error)
    showMessage(getMessage('msg_error_clearing', undefined, 'Error clearing addons'), 'error')
  } finally {
    isClearing.value = false
  }
}

const STEAM_ORIGIN_PERMISSIONS = {
  origins: ['https://steamcommunity.com/*', 'https://api.steampowered.com/*'],
}

const formatSyncError = (error?: string): string => {
  if (error === 'NOT_LOGGED_IN') {
    return getMessage('msg_not_logged_in', undefined, 'Not logged into Steam.')
  }
  return error || getMessage('msg_sync_failed', undefined, 'Failed to fetch collections')
}

const triggerSync = async () => {
  try {
    if (browser.permissions?.request) {
      // Call permissions.request() before any await so Firefox preserves the user-input handler gesture.
      const granted = await browser.permissions.request(STEAM_ORIGIN_PERMISSIONS)
      if (!granted) {
        showMessage(
          getMessage(
            'msg_permissions_denied',
            undefined,
            'Steam site permissions are required to sync collections.'
          ),
          'error'
        )
        return
      }
    }
  } catch (error) {
    console.error('Error requesting Steam permissions:', error)
    const errorMessage = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
    showMessage(
      errorMessage ||
        getMessage(
          'msg_permissions_denied',
          undefined,
          'Steam site permissions are required to sync collections.'
        ),
      'error'
    )
    return
  }

  isSyncing.value = true
  syncPhase.value = ''
  syncProgress.value = 0
  syncCurrent.value = 0
  syncTotal.value = 0
  showMessage(getMessage('msg_fetching_list', undefined, 'Fetching collections list...'), 'info')

  try {
    const response = (await browser.runtime.sendMessage({
      type: 'SYNC_COLLECTIONS',
    })) as SyncResponse | undefined

    if (response?.steamId) {
      currentSteamId.value = response.steamId
    }

    if (response && response.ok === false) {
      isSyncing.value = false
      showMessage(formatSyncError(response.error), 'error')
      return
    }

    if (response?.ok && response.totalCollections === 0) {
      isSyncing.value = false
      showMessage(
        getMessage('msg_no_collections', undefined, 'No collections found to sync.'),
        'info'
      )
      return
    }

    await refreshUserData()
    isSyncing.value = false
    showMessage(getMessage('msg_sync_complete', undefined, 'Sync complete!'), 'success')
  } catch (error) {
    console.error('Error delegating collection sync:', error)
    isSyncing.value = false
    showMessage(getMessage('msg_sync_failed', undefined, 'Failed to fetch collections'), 'error')
  }
}

const handleStorageChange = (
  changes: Record<string, browser.Storage.StorageChange>,
  areaName: string
) => {
  if (areaName !== 'local') return

  if (changes.useGB) {
    const nextValue = changes.useGB.newValue
    useGB.value = typeof nextValue === 'boolean' ? nextValue : false
  }

  if (changes[STORAGE_KEYS.HIDE_COLLECTED_IN_SEARCH]) {
    const nextValue = changes[STORAGE_KEYS.HIDE_COLLECTED_IN_SEARCH].newValue
    hideCollectedInSearch.value = typeof nextValue === 'boolean' ? nextValue : false
  }

  if (changes[STORAGE_KEYS.AUTO_CALCULATE]) {
    const nextValue = changes[STORAGE_KEYS.AUTO_CALCULATE].newValue
    autoCalculate.value = typeof nextValue === 'boolean' ? nextValue : true
  }

  if (changes[STORAGE_KEYS.ANIMATION_DELAYS]) {
    const nextValue = changes[STORAGE_KEYS.ANIMATION_DELAYS].newValue
    animationDelays.value = typeof nextValue === 'boolean' ? nextValue : true
  }

  if (changes[STORAGE_KEYS.SIZE_BADGE_POSITION]) {
    const nextValue = changes[STORAGE_KEYS.SIZE_BADGE_POSITION].newValue
    sizeBadgePosition.value =
      nextValue === 'left' || nextValue === 'inside' ? nextValue : 'left'
  }

  if (changes.scsv_sync_state) {
    const prevState = changes.scsv_sync_state.oldValue as BackgroundSyncState | undefined
    const nextState = changes.scsv_sync_state.newValue as BackgroundSyncState | undefined
    applySyncState(nextState)

    if (prevState?.status === 'syncing' && nextState) {
      if (nextState.status === 'completed' || nextState.status === 'done') {
        void refreshUserData()
        showMessage(getMessage('msg_sync_complete', undefined, 'Sync complete!'), 'success')
      } else if (nextState.status === 'error') {
        showMessage(formatSyncError(nextState.error), 'error')
      }
    }
  }

  const hasDataChange = Object.keys(changes).some(
    (key) =>
      key === StorageManager.SIZE_CACHE_KEY ||
      key === 'scsv_last_collection' ||
      key.startsWith('scsv_collections_cache_') ||
      key.startsWith('scsv_collection_cache_')
  )
  if (hasDataChange) {
    void refreshUserData()
  }
}

onMounted(() => {
  browser.storage.onChanged.addListener(handleStorageChange)
  void loadSettings()
  void loadInitialSyncState()
  void refreshUserData()
})

onUnmounted(() => {
  browser.storage.onChanged.removeListener(handleStorageChange)
  if (statusTimer) {
    clearTimeout(statusTimer)
    statusTimer = null
  }
})
</script>

<style scoped>
.popup-container {
  min-height: 240px;
  max-height: 600px;
  overflow-y: auto;
}

@media (max-width: 320px) {
  .popup-container {
    min-width: 280px;
  }
}
</style>
