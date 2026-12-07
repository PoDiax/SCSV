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
const RECALC_MIN_ANIMATION_MS = 600

export class SteamCollectionAnalyzer {
  private readonly currentUrl = new URL(window.location.href)
  private readonly id = this.currentUrl.searchParams.get('id')
  private readonly sorter = new WorkshopSorter()

  private useGB = false
  private sizeBadgePosition: SizeBadgePosition = 'left'
  private autoCalculate = true
  private animationDelays = true
  private hasCalculated = false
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
    const [storedUseGB, sizeBadgePosition, autoCalculate, animationDelays] = await Promise.all([
      StorageManager.get('useGB'),
      StorageManager.getSizeBadgePosition(),
      StorageManager.getAutoCalculate(),
      StorageManager.getAnimationDelays(),
    ])
    this.useGB = typeof storedUseGB === 'boolean' ? storedUseGB : false
    this.sizeBadgePosition = sizeBadgePosition
    this.autoCalculate = autoCalculate
    this.animationDelays = animationDelays
  }

  private getCalculateButtonLabel(): string {
    return this.autoCalculate
      ? getMessage('content_calc_size', undefined, 'Calculate Size')
      : getMessage('btn_calculate_size', undefined, 'Calculate Size')
  }

  private setupStorageListener(): void {
    if (this.storageChangeListener) return

    this.storageChangeListener = (changes, areaName) => {
      if (areaName !== 'local') return

      if (STORAGE_KEYS.SIZE_BADGE_POSITION in changes) {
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

      if (STORAGE_KEYS.AUTO_CALCULATE in changes) {
        const nextValue = changes[STORAGE_KEYS.AUTO_CALCULATE].newValue
        const nextAutoCalculate = typeof nextValue === 'boolean' ? nextValue : true
        const wasAutoCalculate = this.autoCalculate
        this.autoCalculate = nextAutoCalculate

        if (!wasAutoCalculate && nextAutoCalculate && !this.hasCalculated) {
          void this.runAutoCalculation()
        } else if (
          !nextAutoCalculate &&
          !this.hasCalculated &&
          this.calcButton &&
          !this.isCalculating(this.calcButton)
        ) {
          this.calcButton.textContent = this.getCalculateButtonLabel()
        }
      }

      if (STORAGE_KEYS.ANIMATION_DELAYS in changes) {
        const nextValue = changes[STORAGE_KEYS.ANIMATION_DELAYS].newValue
        this.animationDelays = typeof nextValue === 'boolean' ? nextValue : true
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
      this.getCalculateButtonLabel(),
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
      void this.writeLastCollection()

      buttonLocation.append(calcButton, sortButton, likeAllButton, statusNote, liveRegion)

      if (this.autoCalculate) {
        await this.runAutoCalculation()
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
      if (this.isCalculating(button)) return
      if (this.uniqueItems.length === 0) {
        console.debug('No workshop items found')
        return
      }

      this.setButtonLoading(button, true)
      try {
        const result = await SteamAPI.calculateWorkshopItemsSize(this.uniqueItems)
        this.itemSizes = result.itemSizes
        this.itemTitles = { ...this.itemTitles, ...result.itemTitles }
        this.hasCalculated = true

        await StorageManager.sizeCache.setMany(this.buildCacheEntries(result))
        await this.saveCollectionCalc()

        this.renderKnownSizes(button, sortButton, false)
        await this.restoreSortDirection(sortButton)

        const totalSize = FileFormatter.formatSteamSizeWithUnit(
          result.totalSizeBytes,
          this.useGB
        )
        button.textContent = totalSize
        button.dataset.scsvHasValue = '1'
        this.setButtonLoading(button, false)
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
        this.setButtonLoading(button, false)
        button.classList.add('scsv-error')

        window.setTimeout(() => {
          button.classList.remove('scsv-error')
          if (Object.keys(this.itemSizes).length > 0) {
            this.renderKnownSizes(button, sortButton, false)
          } else {
            button.textContent = this.getCalculateButtonLabel()
            delete button.dataset.scsvHasValue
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

  private isCalculating(button: HTMLButtonElement): boolean {
    return (
      button.classList.contains('scsv-loading') ||
      button.classList.contains('scsv-btn-recalculating')
    )
  }

  private setButtonLoading(button: HTMLButtonElement, active: boolean): void {
    button.classList.toggle('scsv-loading', active)
  }

  private setCalculatingState(
    button: HTMLButtonElement,
    active: boolean,
    recalculating = false
  ): void {
    if (!active) {
      button.classList.remove('scsv-loading', 'scsv-btn-recalculating')
      return
    }

    if (recalculating) {
      button.classList.add('scsv-btn-recalculating')
    } else {
      this.setButtonLoading(button, true)
    }
  }

  private computeItemSignature(ids: string[]): string {
    return [...new Set(ids)].sort().join(',')
  }

  private async saveCollectionCalc(): Promise<void> {
    if (!this.id || this.uniqueItems.length === 0) return

    await StorageManager.collectionCalc.set(this.id, {
      totalSize: this.computeTotalBytes(this.uniqueItems),
      missingCount: this.countFailedItems(this.uniqueItems),
      itemCount: this.uniqueItems.length,
      itemSignature: this.computeItemSignature(this.uniqueItems),
      updatedAt: Date.now(),
    })
  }

  private renderKnownSizes(
    calcButton: HTMLButtonElement,
    sortButton: HTMLButtonElement,
    fromCacheOnly: boolean,
    overrideTotalBytes?: number,
    overrideMissingCount?: number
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
    this.updateStatus(overrideMissingCount ?? this.countFailedItems(this.uniqueItems))

    const totalBytes = overrideTotalBytes ?? this.computeTotalBytes(this.uniqueItems)
    calcButton.textContent = FileFormatter.formatSteamSizeWithUnit(totalBytes, this.useGB)
    calcButton.dataset.scsvHasValue = '1'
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

  private async runAutoCalculation(): Promise<void> {
    if (!this.calcButton || !this.sortButton) return
    if (this.isCalculating(this.calcButton)) return
    if (this.uniqueItems.length === 0) return

    const itemSignature = this.computeItemSignature(this.uniqueItems)
    const [cached, collectionCalc] = await Promise.all([
      StorageManager.sizeCache.getMany(this.uniqueItems),
      this.id ? StorageManager.collectionCalc.get(this.id) : Promise.resolve(null),
    ])

    if (Object.keys(cached.sizes).length > 0) {
      this.itemSizes = { ...this.itemSizes, ...cached.sizes }
      this.itemTitles = { ...this.itemTitles, ...cached.titles }
    }

    if (collectionCalc && collectionCalc.itemSignature === itemSignature) {
      this.hasCalculated = true
      this.renderKnownSizes(
        this.calcButton,
        this.sortButton,
        true,
        collectionCalc.totalSize,
        collectionCalc.missingCount
      )
      await this.restoreSortDirection(this.sortButton)
      if (this.sortDirection !== 'none') {
        this.applySort()
      }
      return
    }

    if (Object.keys(cached.sizes).length > 0) {
      this.hasCalculated = true
      this.renderKnownSizes(this.calcButton, this.sortButton, true)
      await this.restoreSortDirection(this.sortButton)
    }

    const missingIds = this.uniqueItems.filter(id => typeof cached.sizes[id] !== 'number')
    if (missingIds.length > 0) {
      await this.fetchMissingSizes(missingIds, this.calcButton, this.sortButton)
    } else {
      this.hasCalculated = true
      await this.saveCollectionCalc()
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
      this.hasCalculated = true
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

    const hasExistingValue = this.hasCalculated || calcButton.dataset.scsvHasValue === '1'
    const recalculationStartedAt =
      hasExistingValue && this.animationDelays ? Date.now() : null

    this.setCalculatingState(calcButton, true, hasExistingValue)
    try {
      const result = await SteamAPI.calculateWorkshopItemsSize(missingIds)
      this.itemSizes = { ...this.itemSizes, ...result.itemSizes }
      this.itemTitles = { ...this.itemTitles, ...result.itemTitles }
      this.hasCalculated = true

      await StorageManager.sizeCache.setMany(this.buildCacheEntries(result))
      await this.saveCollectionCalc()

      if (recalculationStartedAt !== null && this.animationDelays) {
        const remaining = RECALC_MIN_ANIMATION_MS - (Date.now() - recalculationStartedAt)
        if (remaining > 0) {
          await new Promise<void>(resolve => window.setTimeout(resolve, remaining))
        }
      }

      this.renderKnownSizes(calcButton, sortButton, false)
      await this.restoreSortDirection(sortButton)

      if (this.sortDirection !== 'none') {
        this.applySort()
      }
    } catch (error) {
      console.error('Error calculating missing sizes:', error)
    } finally {
      this.setCalculatingState(calcButton, false)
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
      if (this.autoCalculate || this.hasCalculated) {
        const missingIds = await this.applyCachedSizes(
          this.sortButton,
          this.calcButton,
          newIds
        )
        if (missingIds.length > 0) {
          await this.fetchMissingSizes(missingIds, this.calcButton, this.sortButton)
        } else {
          await this.saveCollectionCalc()
        }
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
