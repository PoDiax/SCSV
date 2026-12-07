import browser from 'webextension-polyfill'
import type { SizeBadgePosition, SortDirection } from '../types/index'
import { copyText } from '../utils/clipboard'
import { FileFormatter } from '../utils/formatter'
import { getMessage } from '../utils/i18n'
import { nextSortDirection } from '../utils/sorting'
import { SteamAPI } from '../utils/steamAPI'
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

const WORKSHOP_ITEM_SELECTOR = '.workshopItem'

export class MyWorkshopAnalyzer {
  private readonly sorter = new WorkshopSorter()

  private useGB = false
  private sizeBadgePosition: SizeBadgePosition = 'left'
  private autoCalculate = true
  private hasCalculated = false
  private itemSizes: Record<string, number | string> = {}
  private itemIds: string[] = []
  private sortDirection: SortDirection = 'none'
  private sortDirectionLoaded = false
  private calcButton: HTMLButtonElement | null = null
  private sortButton: HTMLButtonElement | null = null
  private countElement: HTMLSpanElement | null = null
  private statusElement: HTMLSpanElement | null = null
  private liveElement: HTMLSpanElement | null = null
  private storageChangeListener:
    | ((changes: Record<string, browser.Storage.StorageChange>, areaName: string) => void)
    | null = null

  async init(): Promise<void> {
    if (!window.location.pathname.includes('/myworkshopfiles')) return

    await this.loadSettings()
    await this.waitForItems()
    this.refreshItems()
    if (this.itemIds.length === 0) return

    this.setupStorageListener()
    this.createPanel()
    if (this.autoCalculate) {
      await this.runAutoCalculation()
    }
    this.sorter.observeMutations(
      () => this.sortDirection !== 'none' || this.getUnseenDomItemIds().length > 0,
      () => {
        void this.handleDomMutations()
      }
    )
  }

  private async loadSettings(): Promise<void> {
    const [storedUseGB, sizeBadgePosition, autoCalculate] = await Promise.all([
      StorageManager.get('useGB'),
      StorageManager.getSizeBadgePosition(),
      StorageManager.getAutoCalculate(),
    ])
    this.useGB = typeof storedUseGB === 'boolean' ? storedUseGB : false
    this.sizeBadgePosition = sizeBadgePosition
    this.autoCalculate = autoCalculate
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
            WORKSHOP_ITEM_SELECTOR,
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
          !this.calcButton.classList.contains('scsv-loading')
        ) {
          this.calcButton.textContent = this.getCalculateButtonLabel()
        }
      }
    }

    browser.storage.onChanged.addListener(this.storageChangeListener)
  }

  private async waitForItems(timeoutMs = 10000): Promise<void> {
    if (document.querySelector(WORKSHOP_ITEM_SELECTOR)) return

    await new Promise<void>(resolve => {
      const observer = new MutationObserver(() => {
        if (document.querySelector(WORKSHOP_ITEM_SELECTOR)) {
          observer.disconnect()
          window.clearTimeout(timer)
          resolve()
        }
      })

      if (document.body) {
        observer.observe(document.body, { childList: true, subtree: true })
      }

      const timer = window.setTimeout(() => {
        observer.disconnect()
        resolve()
      }, timeoutMs)
    })
  }

  private refreshItems(): void {
    const items = Array.from(document.querySelectorAll<HTMLElement>(WORKSHOP_ITEM_SELECTOR))
    this.sorter.recordElements(items)

    const ids = items.map(getWorkshopItemId).filter((id): id is string => Boolean(id))
    this.itemIds = Array.from(new Set(ids))
    this.updateCount()
  }

  private getAppId(): string | null {
    const appId = new URLSearchParams(window.location.search).get('appid')
    if (appId) return appId

    const match = window.location.pathname.match(/\/app\/(\d+)/)
    return match ? match[1] : null
  }

  private get sortStorageKey(): `scsv_sort_${string}` {
    return StorageManager.myWorkshopSortKey(this.getAppId() ?? undefined)
  }

  private createPanel(): void {
    const panel = document.createElement('div')
    panel.id = 'scsv-mw-panel'

    const titleBar = document.createElement('div')
    titleBar.className = 'scsv-panel-title'
    titleBar.textContent = getMessage(
      'extensionName',
      undefined,
      'Steam Collection Size Viewer'
    )

    const minimizeBtn = document.createElement('button')
    minimizeBtn.type = 'button'
    minimizeBtn.className = 'scsv-panel-minimize'
    minimizeBtn.setAttribute('aria-label', 'Minimize panel')
    minimizeBtn.setAttribute('aria-expanded', 'true')
    minimizeBtn.textContent = '—'
    titleBar.appendChild(minimizeBtn)

    const panelBody = document.createElement('div')
    panelBody.className = 'scsv-panel-body'

    const calcButton = document.createElement('button')
    calcButton.type = 'button'
    calcButton.className = 'general_btn scsv-design'
    calcButton.textContent = this.getCalculateButtonLabel()
    this.calcButton = calcButton

    const sortButton = document.createElement('button')
    sortButton.type = 'button'
    sortButton.className = 'general_btn scsv-design'
    sortButton.textContent = getSortDirectionLabel('none')
    sortButton.disabled = true
    sortButton.setAttribute('aria-pressed', 'false')
    sortButton.title = getMessage(
      'content_sort_hint',
      undefined,
      'Calculate the size first, then sort by file size'
    )
    this.sortButton = sortButton

    const countElement = document.createElement('span')
    countElement.className = 'scsv-panel-count'
    this.countElement = countElement

    const statusElement = document.createElement('span')
    statusElement.className = 'scsv-note'
    statusElement.hidden = true
    this.statusElement = statusElement

    const liveElement = createLiveRegion()
    this.liveElement = liveElement

    panelBody.append(calcButton, sortButton, countElement, statusElement, liveElement)
    panel.append(titleBar, panelBody)
    document.body.appendChild(panel)

    this.updateCount()

    minimizeBtn.addEventListener('click', () => {
      const isHidden = panelBody.style.display === 'none'
      panelBody.style.display = isHidden ? 'flex' : 'none'
      minimizeBtn.setAttribute('aria-expanded', String(isHidden))
    })

    calcButton.addEventListener('click', () => {
      void this.calculate()
    })

    sortButton.addEventListener('click', () => {
      if (sortButton.disabled) return
      const next = nextSortDirection(this.sortDirection)
      this.setSortDirection(next)
      void StorageManager.setSortDirection(this.sortStorageKey, next)
      announceLive(this.liveElement, getSortDirectionLabel(next))
    })

    this.makeDraggable(panel, titleBar)
  }

  private makeDraggable(panel: HTMLElement, handle: HTMLElement): void {
    let dragging = false
    let offsetX = 0
    let offsetY = 0

    handle.addEventListener('mousedown', event => {
      if ((event.target as HTMLElement).closest('.scsv-panel-minimize')) return
      dragging = true
      const rect = panel.getBoundingClientRect()
      offsetX = event.clientX - rect.left
      offsetY = event.clientY - rect.top
      event.preventDefault()
    })

    document.addEventListener('mousemove', event => {
      if (!dragging) return
      const maxLeft = Math.max(0, window.innerWidth - panel.offsetWidth)
      const maxTop = Math.max(0, window.innerHeight - panel.offsetHeight)
      const left = Math.max(0, Math.min(event.clientX - offsetX, maxLeft))
      const top = Math.max(0, Math.min(event.clientY - offsetY, maxTop))
      panel.style.left = `${left}px`
      panel.style.top = `${top}px`
      panel.style.right = 'auto'
    })

    document.addEventListener('mouseup', () => {
      dragging = false
    })
  }

  private updateCount(): void {
    if (!this.countElement) return
    const label = getMessage('content_workshop_items', undefined, 'Workshop Items')
    this.countElement.textContent = `${this.itemIds.length} ${label}`
  }

  private setSortDirection(direction: SortDirection): void {
    this.sortDirection = direction
    if (this.sortButton) {
      this.sortButton.textContent = getSortDirectionLabel(direction)
      this.sortButton.setAttribute('aria-pressed', String(direction !== 'none'))
      this.sortButton.title = getMessage(
        'content_sort_click',
        undefined,
        'Click to change the sorting order'
      )
    }
    this.applySort()
  }

  private applySort(): void {
    this.sorter.applySort(
      WORKSHOP_ITEM_SELECTOR,
      this.itemSizes,
      this.sortDirection,
      getWorkshopItemId
    )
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

  private renderKnownSizes(fromCacheOnly: boolean): void {
    renderItemSizeBadges(
      WORKSHOP_ITEM_SELECTOR,
      this.itemSizes,
      getWorkshopItemId,
      this.sizeBadgePosition
    )

    if (this.sortButton) {
      this.sortButton.disabled = false
      this.sortButton.title = getMessage(
        'content_sort_click',
        undefined,
        'Click to change the sorting order'
      )
    }

    this.updateStatus(this.countFailedItems(this.itemIds))

    if (this.calcButton) {
      const totalBytes = this.computeTotalBytes(this.itemIds)
      this.calcButton.textContent = FileFormatter.formatSteamSizeWithUnit(
        totalBytes,
        this.useGB
      )
      this.calcButton.title = fromCacheOnly
        ? getMessage('content_cached_hint', undefined, 'From cache – click to refresh')
        : getMessage('content_refresh_hint', undefined, 'Click to refresh')
    }
  }

  private async restoreSortDirection(): Promise<void> {
    if (this.sortDirectionLoaded) return
    this.sortDirectionLoaded = true

    const direction = await StorageManager.getSortDirection(this.sortStorageKey)
    if (direction !== 'none') {
      this.setSortDirection(direction)
    }
  }

  private async runAutoCalculation(): Promise<void> {
    if (!this.calcButton || this.calcButton.classList.contains('scsv-loading')) return

    this.hasCalculated = true
    const missingIds = await this.loadCachedSizes()
    if (missingIds.length > 0) {
      await this.fetchMissingSizes(missingIds)
    }
  }

  private async loadCachedSizes(
    targetIds: string[] = this.itemIds
  ): Promise<string[]> {
    if (targetIds.length === 0) return []

    const cached = await StorageManager.sizeCache.getMany(targetIds)
    if (Object.keys(cached.sizes).length > 0) {
      this.itemSizes = { ...this.itemSizes, ...cached.sizes }
      this.renderKnownSizes(true)
      await this.restoreSortDirection()
    }

    return targetIds.filter(id => typeof cached.sizes[id] !== 'number')
  }

  private async fetchMissingSizes(missingIds: string[]): Promise<void> {
    if (
      missingIds.length === 0 ||
      !this.calcButton ||
      this.calcButton.classList.contains('scsv-loading')
    ) {
      return
    }

    this.calcButton.classList.add('scsv-loading')
    try {
      const result = await SteamAPI.calculateWorkshopItemsSize(missingIds)
      this.itemSizes = { ...this.itemSizes, ...result.itemSizes }
      await StorageManager.sizeCache.setMany(this.buildCacheEntries(result))

      this.renderKnownSizes(false)
      await this.restoreSortDirection()

      if (this.sortDirection !== 'none') {
        this.applySort()
      }
    } catch (error) {
      console.error('Error calculating missing workshop sizes:', error)
    } finally {
      this.calcButton.classList.remove('scsv-loading')
    }
  }

  private getUnseenDomItemIds(): string[] {
    const known = new Set(this.itemIds)
    const unseen: string[] = []
    for (const item of document.querySelectorAll<HTMLElement>(WORKSHOP_ITEM_SELECTOR)) {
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
    if (newIds.length > 0) {
      this.refreshItems()
      if (this.autoCalculate || this.hasCalculated) {
        const missingIds = await this.loadCachedSizes(newIds)
        if (missingIds.length > 0) {
          await this.fetchMissingSizes(missingIds)
        }
      }
    }

    if (this.sortDirection !== 'none') {
      this.applySort()
    }
  }

  private async calculate(): Promise<void> {
    if (!this.calcButton || this.calcButton.classList.contains('scsv-loading')) return

    this.refreshItems()
    if (this.itemIds.length === 0) return

    this.calcButton.classList.add('scsv-loading')

    try {
      const result = await SteamAPI.calculateWorkshopItemsSize(this.itemIds)
      this.itemSizes = result.itemSizes
      this.hasCalculated = true

      await StorageManager.sizeCache.setMany(this.buildCacheEntries(result))
      this.renderKnownSizes(false)
      await this.restoreSortDirection()

      const total = FileFormatter.formatSteamSizeWithUnit(
        result.totalSizeBytes,
        this.useGB
      )
      this.calcButton.textContent = total
      this.calcButton.classList.add('scsv-success')

      announceLive(this.liveElement, total)
      if (await copyText(total)) {
        showToast(getMessage('content_copied', undefined, 'Copied'))
      }

      if (this.sortDirection !== 'none') {
        this.applySort()
      }

      window.setTimeout(() => {
        this.calcButton?.classList.remove('scsv-success')
      }, 2000)
    } catch (error) {
      console.error('Error calculating workshop sizes:', error)
      this.calcButton.textContent = getMessage('content_error', undefined, 'Error')
      this.calcButton.classList.add('scsv-error')

      window.setTimeout(() => {
        if (!this.calcButton) return
        this.calcButton.classList.remove('scsv-error')
        if (Object.keys(this.itemSizes).length > 0) {
          this.renderKnownSizes(false)
        } else {
          this.calcButton.textContent = this.getCalculateButtonLabel()
        }
      }, 3000)
    } finally {
      this.calcButton.classList.remove('scsv-loading')
    }
  }

  private updateStatus(failedCount: number): void {
    if (!this.statusElement) return

    if (failedCount > 0) {
      const label = getMessage('content_missing_sizes', undefined, 'without size')
      this.statusElement.textContent = `${failedCount} ${label}`
      this.statusElement.title = getMessage(
        'content_missing_sizes_hint',
        undefined,
        'Private, deleted or API errors – the total only includes available items.'
      )
      this.statusElement.hidden = false
    } else {
      this.statusElement.textContent = ''
      this.statusElement.title = ''
      this.statusElement.hidden = true
    }
  }
}
