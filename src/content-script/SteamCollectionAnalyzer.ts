import browser from 'webextension-polyfill'
import type { SizeBadgePosition, SortDirection } from '../types/index'
import { copyText } from '../utils/clipboard'
import { FileFormatter } from '../utils/formatter'
import { getMessage } from '../utils/i18n'
import { nextSortDirection } from '../utils/sorting'
import { LikeBurstTracker, SteamAPI } from '../utils/steamAPI'
import { STORAGE_KEYS, StorageManager } from '../utils/storage'
import {
  announceLive,
  createLiveRegion,
  getSortDirectionLabel,
  getWorkshopItemId,
  renderItemSizeBadges,
  showToast,
  WorkshopSorter,
} from './workshopSort'

const COLLECTION_ITEM_SELECTOR = '.collectionItem'

export class SteamCollectionAnalyzer {
  private readonly currentUrl = new URL(window.location.href)
  private readonly id = this.currentUrl.searchParams.get('id')
  private readonly sorter = new WorkshopSorter()

  private useGB = false
  private sizeBadgePosition: SizeBadgePosition = 'left'
  private itemSizes: Record<string, number | string> = {}
  private itemTitles: Record<string, string> = {}
  private uniqueItems: string[] = []
  private duplicateCount = 0
  private sortDirection: SortDirection = 'none'
  private statusNote: HTMLSpanElement | null = null
  private liveRegion: HTMLSpanElement | null = null
  private calcButton: HTMLButtonElement | null = null
  private sortButton: HTMLButtonElement | null = null
  private sortDirectionLoaded = false
  private storageChangeListener:
    | ((changes: Record<string, browser.Storage.StorageChange>, areaName: string) => void)
    | null = null

  async init(): Promise<void> {
    if (!this.id) {
      console.info('ID parameter not found in URL')
      return
    }

    await this.loadSettings()

    const isCollectionPage = await this.checkIfPageIsCollection()
    if (!isCollectionPage) {
      console.debug('Not a collection page')
      return
    }

    this.setupStorageListener()
    await this.createUI()
  }

  private async loadSettings(): Promise<void> {
    const [storedUseGB, sizeBadgePosition] = await Promise.all([
      StorageManager.get('useGB'),
      StorageManager.getSizeBadgePosition(),
    ])
    this.useGB = typeof storedUseGB === 'boolean' ? storedUseGB : false
    this.sizeBadgePosition = sizeBadgePosition
  }

  private setupStorageListener(): void {
    if (this.storageChangeListener) return

    this.storageChangeListener = (changes, areaName) => {
      if (areaName !== 'local') return
      if (!(STORAGE_KEYS.SIZE_BADGE_POSITION in changes)) return

      const nextValue = changes[STORAGE_KEYS.SIZE_BADGE_POSITION].newValue
      this.sizeBadgePosition = nextValue === 'inside' ? 'inside' : 'left'

      if (Object.keys(this.itemSizes).length > 0) {
        renderItemSizeBadges(
          COLLECTION_ITEM_SELECTOR,
          this.itemSizes,
          getWorkshopItemId,
          this.sizeBadgePosition
        )
      }
    }

    browser.storage.onChanged.addListener(this.storageChangeListener)
  }

  private async checkIfPageIsCollection(): Promise<boolean> {
    if (!this.id) return false

    if (document.querySelector('.collectionChildren')) {
      return true
    }

    try {
      const data = await SteamAPI.getCollectionDetails(this.id)
      return Boolean(data.response?.collectiondetails?.[0]?.children)
    } catch (error) {
      console.error('Error checking collection:', error)
      return false
    }
  }

  private async createUI(): Promise<void> {
    const buttonLocation = this.findButtonContainer()
    if (!buttonLocation) {
      console.debug('Button container not found')
      return
    }

    const calcButton = this.createButton(
      getMessage('content_calc_size', undefined, 'Calculate Size'),
      '_calc _calcSpan'
    )
    const likeAllButton = this.createButton(
      getMessage('content_like_all', undefined, 'Like All'),
      '_likeAll'
    )
    const sortButton = this.createButton(getSortDirectionLabel('none'), '_sort')
    sortButton.disabled = true
    sortButton.setAttribute('aria-pressed', 'false')
    sortButton.title = getMessage(
      'content_sort_hint',
      undefined,
      'Calculate the size first, then sort by file size'
    )

    const statusNote = document.createElement('span')
    statusNote.className = 'scsv-note'
    statusNote.hidden = true
    this.statusNote = statusNote

    const liveRegion = createLiveRegion()
    this.liveRegion = liveRegion

    try {
      const allItems = await this.getAllItems()
      this.uniqueItems = Array.from(new Set(allItems))
      this.duplicateCount = Math.max(0, allItems.length - this.uniqueItems.length)

      this.sorter.recordElements(
        document.querySelectorAll<HTMLElement>(COLLECTION_ITEM_SELECTOR)
      )

      this.calcButton = calcButton
      this.sortButton = sortButton

      this.setupCalculateButton(calcButton, sortButton)
      this.setupSortButton(sortButton)
      await this.setupLikeAllButton(likeAllButton, this.uniqueItems)
      this.updateStatus(0)
      const missingIds = await this.applyCachedSizes(sortButton, calcButton)
      void this.writeLastCollection()

      buttonLocation.append(calcButton, sortButton, likeAllButton, statusNote, liveRegion)

      if (missingIds.length > 0) {
        await this.fetchMissingSizes(missingIds, calcButton, sortButton)
      }

      this.sorter.observeMutations(
        () => this.sortDirection !== 'none' || this.getUnseenDomItemIds().length > 0,
        () => {
          void this.handleDomMutations()
        }
      )
    } catch (error) {
      console.error('Error creating UI:', error)
    }
  }

  private findButtonContainer(): Element | null {
    const buttonLocations = Array.from(
      document.querySelectorAll('.workshopItemDescriptionTitle')
    )
    return (
      buttonLocations.find(div => div.textContent?.includes('Items')) ??
      buttonLocations[1] ??
      buttonLocations[0] ??
      null
    )
  }

  private createButton(text: string, className: string): HTMLButtonElement {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = `general_btn scsv-design ${className}`
    button.textContent = text
    return button
  }

  private setupCalculateButton(
    button: HTMLButtonElement,
    sortButton: HTMLButtonElement
  ): void {
    button.onclick = async () => {
      if (button.classList.contains('scsv-loading')) return
      if (this.uniqueItems.length === 0) {
        console.debug('No workshop items found')
        return
      }

      button.classList.add('scsv-loading')
      try {
        const result = await SteamAPI.calculateWorkshopItemsSize(this.uniqueItems)
        this.itemSizes = result.itemSizes
        this.itemTitles = { ...this.itemTitles, ...result.itemTitles }

        await StorageManager.sizeCache.setMany(this.buildCacheEntries(result))
        this.renderKnownSizes(button, sortButton, false)
        await this.restoreSortDirection(sortButton)

        const totalSize = FileFormatter.formatSteamSizeWithUnit(
          result.totalSizeBytes,
          this.useGB
        )
        button.textContent = totalSize
        button.classList.remove('scsv-loading')
        button.classList.add('scsv-success')
        announceLive(this.liveRegion, totalSize)

        if (await copyText(totalSize)) {
          showToast(getMessage('content_copied', undefined, 'Copied'))
        }

        window.setTimeout(() => button.classList.remove('scsv-success'), 2000)

        if (this.sortDirection !== 'none') {
          this.applySort()
        }
      } catch (error) {
        console.error('Error calculating size:', error)
        button.textContent = getMessage('content_error', undefined, 'Error')
        button.classList.remove('scsv-loading')
        button.classList.add('scsv-error')

        window.setTimeout(() => {
          button.classList.remove('scsv-error')
          if (Object.keys(this.itemSizes).length > 0) {
            this.renderKnownSizes(button, sortButton, false)
          } else {
            button.textContent = getMessage('content_calc_size', undefined, 'Calculate Size')
          }
        }, 3000)
      }
    }
  }

  private buildCacheEntries(result: {
    itemSizes: Record<string, number | string>
    itemTitles: Record<string, string>
  }): Record<string, { bytes: number; title?: string }> {
    const entries: Record<string, { bytes: number; title?: string }> = {}
    for (const [id, size] of Object.entries(result.itemSizes)) {
      if (typeof size === 'number' && Number.isFinite(size)) {
        entries[id] = { bytes: size, title: result.itemTitles[id] }
      }
    }
    return entries
  }

  private computeTotalBytes(ids: string[]): number {
    return ids.reduce((sum, id) => {
      const size = this.itemSizes[id]
      return sum + (typeof size === 'number' && Number.isFinite(size) ? size : 0)
    }, 0)
  }

  private countFailedItems(ids: string[]): number {
    return ids.filter(id => this.itemSizes[id] === 'N/A').length
  }

  private renderKnownSizes(
    calcButton: HTMLButtonElement,
    sortButton: HTMLButtonElement,
    fromCacheOnly: boolean
  ): void {
    renderItemSizeBadges(
      COLLECTION_ITEM_SELECTOR,
      this.itemSizes,
      getWorkshopItemId,
      this.sizeBadgePosition
    )

    sortButton.disabled = false
    sortButton.title = getMessage(
      'content_sort_click',
      undefined,
      'Click to change the sorting order'
    )
    this.updateStatus(this.countFailedItems(this.uniqueItems))

    const totalBytes = this.computeTotalBytes(this.uniqueItems)
    calcButton.textContent = FileFormatter.formatSteamSizeWithUnit(totalBytes, this.useGB)
    calcButton.title = fromCacheOnly
      ? getMessage('content_cached_hint', undefined, 'From cache – click to refresh')
      : getMessage('content_refresh_hint', undefined, 'Click to refresh')
  }

  private async restoreSortDirection(sortButton: HTMLButtonElement): Promise<void> {
    if (this.sortDirectionLoaded) return
    this.sortDirectionLoaded = true

    const direction = await StorageManager.getSortDirection(this.sortStorageKey)
    if (direction !== 'none') {
      this.setSortDirection(direction, sortButton)
    }
  }

  private async applyCachedSizes(
    sortButton: HTMLButtonElement,
    calcButton: HTMLButtonElement,
    targetIds: string[] = this.uniqueItems
  ): Promise<string[]> {
    if (targetIds.length === 0) return []

    const cached = await StorageManager.sizeCache.getMany(targetIds)
    if (Object.keys(cached.sizes).length > 0) {
      this.itemSizes = { ...this.itemSizes, ...cached.sizes }
      this.itemTitles = { ...this.itemTitles, ...cached.titles }
      this.renderKnownSizes(calcButton, sortButton, true)
      await this.restoreSortDirection(sortButton)
    }

    return targetIds.filter(id => typeof cached.sizes[id] !== 'number')
  }

  private async fetchMissingSizes(
    missingIds: string[],
    calcButton: HTMLButtonElement,
    sortButton: HTMLButtonElement
  ): Promise<void> {
    if (missingIds.length === 0) return

    calcButton.classList.add('scsv-loading')
    try {
      const result = await SteamAPI.calculateWorkshopItemsSize(missingIds)
      this.itemSizes = { ...this.itemSizes, ...result.itemSizes }
      this.itemTitles = { ...this.itemTitles, ...result.itemTitles }

      await StorageManager.sizeCache.setMany(this.buildCacheEntries(result))
      this.renderKnownSizes(calcButton, sortButton, false)
      await this.restoreSortDirection(sortButton)

      if (this.sortDirection !== 'none') {
        this.applySort()
      }
    } catch (error) {
      console.error('Error calculating missing sizes:', error)
    } finally {
      calcButton.classList.remove('scsv-loading')
    }
  }

  private getUnseenDomItemIds(): string[] {
    const known = new Set(this.uniqueItems)
    const unseen: string[] = []
    for (const item of document.querySelectorAll<HTMLElement>(COLLECTION_ITEM_SELECTOR)) {
      const id = getWorkshopItemId(item)
      if (id && !known.has(id)) {
        known.add(id)
        unseen.push(id)
      }
    }
    return unseen
  }

  private async handleDomMutations(): Promise<void> {
    const newIds = this.getUnseenDomItemIds()
    if (newIds.length > 0 && this.calcButton && this.sortButton) {
      this.uniqueItems = [...this.uniqueItems, ...newIds]
      this.sorter.recordElements(
        document.querySelectorAll<HTMLElement>(COLLECTION_ITEM_SELECTOR)
      )
      const missingIds = await this.applyCachedSizes(
        this.sortButton,
        this.calcButton,
        newIds
      )
      if (missingIds.length > 0) {
        await this.fetchMissingSizes(missingIds, this.calcButton, this.sortButton)
      }
    }

    if (this.sortDirection !== 'none') {
      this.applySort()
    }
  }

  private setupSortButton(button: HTMLButtonElement): void {
    button.onclick = () => {
      if (button.disabled) return
      const next = nextSortDirection(this.sortDirection)
      this.setSortDirection(next, button)
      void StorageManager.setSortDirection(this.sortStorageKey, next)
      announceLive(this.liveRegion, getSortDirectionLabel(next))
    }
  }

  private setSortDirection(direction: SortDirection, button: HTMLButtonElement): void {
    this.sortDirection = direction
    button.textContent = getSortDirectionLabel(direction)
    button.setAttribute('aria-pressed', String(direction !== 'none'))
    button.title = getMessage(
      'content_sort_click',
      undefined,
      'Click to change the sorting order'
    )
    this.applySort()
  }

  private get sortStorageKey(): `scsv_sort_${string}` {
    return StorageManager.collectionSortKey(this.id ?? undefined)
  }

  private applySort(): void {
    this.sorter.applySort(
      COLLECTION_ITEM_SELECTOR,
      this.itemSizes,
      this.sortDirection,
      getWorkshopItemId
    )
  }

  private updateStatus(failedCount: number): void {
    if (!this.statusNote) return

    const parts: string[] = []
    if (this.duplicateCount > 0) {
      parts.push(
        `${this.duplicateCount} ${getMessage('content_duplicates', undefined, 'duplicates')}`
      )
    }
    if (failedCount > 0) {
      parts.push(
        `${failedCount} ${getMessage('content_missing_sizes', undefined, 'without size')}`
      )
    }

    this.statusNote.textContent = parts.join(' · ')
    this.statusNote.title =
      failedCount > 0
        ? getMessage(
            'content_missing_sizes_hint',
            undefined,
            'Private, deleted or API errors – the total only includes available items.'
          )
        : ''
    this.statusNote.hidden = parts.length === 0
  }

  private getCollectionTitle(): string {
    const titleElement = Array.from(
      document.querySelectorAll<HTMLElement>('.workshopItemTitle')
    ).find(element => !element.closest(COLLECTION_ITEM_SELECTOR))

    const clone = titleElement?.cloneNode(true) as HTMLElement | undefined
    clone?.querySelector('.item-size')?.remove()

    const title = clone?.textContent?.trim()
    if (title) return title

    return document.title.replace(/^Steam Workshop\s*::\s*/, '').trim() || this.id || ''
  }

  private async writeLastCollection(): Promise<void> {
    if (!this.id || this.uniqueItems.length === 0) return

    try {
      await StorageManager.setLastCollection({
        id: this.id,
        title: this.getCollectionTitle(),
        itemIds: this.uniqueItems,
        ts: Date.now(),
      })
    } catch (error) {
      console.warn('Could not store last collection:', error)
    }
  }

  private async setupLikeAllButton(
    button: HTMLButtonElement,
    allItems: string[]
  ): Promise<void> {
    button.onclick = async () => {
      if (button.classList.contains('scsv-loading')) return
      if (allItems.length === 0) {
        console.debug('No workshop items found')
        return
      }

      button.classList.add('scsv-loading')
      try {
        const liked = await this.likeAllItems(allItems, (current, total) => {
          button.setAttribute('data-progress', `${current}/${total}`)
        })

        button.classList.remove('scsv-loading')
        button.removeAttribute('data-progress')

        if (liked > 0) {
          button.textContent = `${getMessage('content_liked', undefined, 'Liked')} ${liked}`
          button.classList.add('scsv-success')
        } else {
          button.textContent = getMessage('content_like_all', undefined, 'Like All')
        }

        window.setTimeout(() => button.classList.remove('scsv-success'), 3000)
      } catch (error) {
        console.error('Error liking items:', error)
        button.textContent = getMessage('content_error', undefined, 'Error')
        button.classList.remove('scsv-loading')
        button.removeAttribute('data-progress')
        button.classList.add('scsv-error')

        window.setTimeout(() => {
          button.classList.remove('scsv-error')
          button.textContent = getMessage('content_like_all', undefined, 'Like All')
        }, 3000)
      }
    }

    try {
      const user = await SteamAPI.getCurrentUser()
      if (!user || !this.id) return

      const likedItems = await StorageManager.getLikedItems(user.steamId, this.id)
      const allLiked = allItems.length > 0 && allItems.every(item => likedItems.includes(item))

      if (allLiked) {
        button.textContent = getMessage('content_all_liked', undefined, 'All Liked')
        button.style.opacity = '0.7'
      }
    } catch (error) {
      console.warn('Error checking liked status:', error)
    }
  }

  private async getAllItems(): Promise<string[]> {
    if (!this.id) return []

    try {
      const data = await SteamAPI.getCollectionDetails(this.id)
      const children = data.response?.collectiondetails?.[0]?.children
      if (!children || children.length === 0) {
        throw new Error('Collection appears empty via API (might be private)')
      }
      return children.map(item => item.publishedfileid)
    } catch (error) {
      console.warn('Error fetching collection via API, falling back to DOM:', error)
      return this.fallbackGetAllItems()
    }
  }

  private fallbackGetAllItems(): string[] {
    const itemsContainer = document.querySelector('.collectionChildren')
    if (!itemsContainer) return []

    const items: string[] = []
    for (const item of itemsContainer.querySelectorAll<HTMLElement>(
      `div${COLLECTION_ITEM_SELECTOR}`
    )) {
      const fileId = getWorkshopItemId(item)
      if (fileId) items.push(fileId)
    }
    return items
  }

  private async likeAllItems(
    workshopItemIds: string[],
    onProgress?: (current: number, total: number) => void
  ): Promise<number> {
    const user = await SteamAPI.getCurrentUser()
    if (!user) {
      alert(
        getMessage(
          'content_login_required_like',
          undefined,
          'You need to be logged in to like items.'
        )
      )
      return 0
    }

    if (!this.id) return 0

    const likedItems = new Set(await StorageManager.getLikedItems(user.steamId, this.id))
    const burstTracker = new LikeBurstTracker()

    let successCount = 0
    let failureCount = 0
    let processedCount = 0

    for (const itemId of workshopItemIds) {
      onProgress?.(processedCount, workshopItemIds.length)

      if (likedItems.has(itemId)) {
        processedCount++
        continue
      }

      const result = await SteamAPI.likeItemWithBurstCheck(
        user.sessionId,
        itemId,
        burstTracker
      )

      if (result.status === 'liked') {
        successCount++
        likedItems.add(itemId)
        await StorageManager.addLikedItem(user.steamId, this.id, itemId)
      } else {
        failureCount++
        if (result.status === 'rate_limited' && result.burstExceeded) {
          alert(
            getMessage(
              'content_many_private',
              undefined,
              'Many items are private/hidden or you do not own the game!'
            )
          )
          break
        }
      }

      processedCount++
    }

    console.info(`Liked ${successCount} items, failed ${failureCount} times`)
    return successCount
  }
}
