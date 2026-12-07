import browser from 'webextension-polyfill'
import { SteamItemManager } from './SteamItemManager'
import { SteamAPI } from '../utils/steamAPI'
import { STORAGE_KEYS, StorageManager } from '../utils/storage'
import { getMessage } from '../utils/i18n'
import type { CollectionItemEntry } from '../types'

const WORKSHOP_GRID_SELECTORS = [
  '.workshopBrowseItems',
  '.workshopItemCollectionContainer',
  '#profileBlock',
  '.published_files_list',
  '#ig_bottom',
]

export class WorkshopHighlighter {
  private steamId: string | null = null
  private cache: Record<string, Array<CollectionItemEntry | string>> = {}
  private hideCollected = false
  private observer: MutationObserver | null = null
  private pendingRoots = new Set<Element>()
  private scheduledFlushId: number | null = null
  private injectedElements = new WeakMap<HTMLAnchorElement, HTMLElement>()
  private storageChangeListener:
    | ((changes: Record<string, browser.Storage.StorageChange>, areaName: string) => void)
    | null = null

  async init(): Promise<void> {
    const user = await SteamAPI.getCurrentUser()
    if (!user) {
      console.log('SCSV: Not logged in, highlighting disabled.')
      return
    }

    this.steamId = user.steamId
    const [cache, hideCollected] = await Promise.all([
      StorageManager.collectionItems.load(user.steamId),
      this.isSearchOrBrowsePage() ? StorageManager.getHideCollectedInSearch() : Promise.resolve(false),
    ])
    this.cache = cache
    this.hideCollected = hideCollected

    this.processContainer(document)
    this.setupScopedObserver()
    this.setupStorageListener()
  }

  private isSearchOrBrowsePage(): boolean {
    const { pathname } = window.location
    if (pathname.includes('/myworkshopfiles')) return false
    return pathname.includes('/workshop/browse') || /\/app\/\d+\/workshop/.test(pathname)
  }

  private findCardElement(el: HTMLElement): HTMLElement {
    return (
      el.closest<HTMLElement>('.workshopItem') ??
      el.closest<HTMLElement>('.Panel:not([role="button"])') ??
      el
    )
  }

  private setupStorageListener(): void {
    if (this.storageChangeListener) return

    const collectionCacheKey = this.steamId
      ? StorageManager.collectionCacheKey(this.steamId)
      : null

    this.storageChangeListener = (changes, areaName) => {
      if (areaName !== 'local') return

      if (STORAGE_KEYS.HIDE_COLLECTED_IN_SEARCH in changes) {
        const nextHide = changes[STORAGE_KEYS.HIDE_COLLECTED_IN_SEARCH].newValue === true
        this.hideCollected = this.isSearchOrBrowsePage() ? nextHide : false
        this.applyVisibilityToCollectedItems()
      }

      if (collectionCacheKey && collectionCacheKey in changes) {
        const nextCache = changes[collectionCacheKey].newValue
        this.cache =
          nextCache && typeof nextCache === 'object'
            ? (nextCache as Record<string, Array<CollectionItemEntry | string>>)
            : {}
        this.refreshProcessedItems()
      }
    }

    browser.storage.onChanged.addListener(this.storageChangeListener)
  }

  private applyVisibilityToCollectedItems(): void {
    const shouldDim = this.hideCollected && this.isSearchOrBrowsePage()
    document.querySelectorAll<HTMLAnchorElement>('.scsv-item-collected').forEach(link => {
      this.findCardElement(link).classList.toggle('scsv-card-dimmed', shouldDim)
    })
  }

  private refreshProcessedItems(): void {
    const appId = this.getAppId()
    document
      .querySelectorAll<HTMLAnchorElement>('a.scsv-processed[data-scsv-item-id]')
      .forEach(link => {
        const itemId = link.dataset.scsvItemId
        if (!itemId) return
        this.applyItemState(link, itemId, appId)
      })
  }

  private getAppId(): string | null {
    const urlParams = new URLSearchParams(window.location.search)
    const paramAppId = urlParams.get('appid')
    if (paramAppId) return paramAppId

    const pathMatch = window.location.href.match(/\/app\/(\d+)/)
    if (pathMatch) return pathMatch[1]

    const inputAppId = document.querySelector<HTMLInputElement>('input[name="appid"]')?.value
    if (inputAppId) return inputAppId

    const breadcrumbMatch = document
      .querySelector<HTMLAnchorElement>('.breadcrumbs a[href*="/app/"]')
      ?.getAttribute('href')
      ?.match(/\/app\/(\d+)/)
    return breadcrumbMatch ? breadcrumbMatch[1] : null
  }

  private setupScopedObserver(): void {
    const targets = WORKSHOP_GRID_SELECTORS.flatMap(selector =>
      Array.from(document.querySelectorAll(selector))
    )
    const observeTargets: Node[] =
      targets.length > 0 ? targets : document.body ? [document.body] : []

    if (observeTargets.length === 0) return

    this.observer = new MutationObserver(mutations => {
      for (const mutation of mutations) {
        mutation.addedNodes.forEach(node => {
          if (node instanceof Element) {
            this.pendingRoots.add(node)
          }
        })
      }

      if (this.pendingRoots.size > 0 && this.scheduledFlushId === null) {
        this.scheduledFlushId = window.setTimeout(() => {
          this.scheduledFlushId = null
          const roots = Array.from(this.pendingRoots)
          this.pendingRoots.clear()
          for (const root of roots) {
            if (root.isConnected) {
              this.processContainer(root)
            }
          }
        }, 80)
      }
    })

    for (const target of observeTargets) {
      this.observer.observe(target, { childList: true, subtree: true })
    }
  }

  private processContainer(root: ParentNode): void {
    const candidates: HTMLAnchorElement[] = []

    if (root instanceof HTMLAnchorElement && root.matches('a[href*="?id="]:not(.scsv-processed)')) {
      candidates.push(root)
    }

    root.querySelectorAll<HTMLAnchorElement>('a[href*="?id="]:not(.scsv-processed)').forEach(el => {
      candidates.push(el)
    })

    const appId = this.getAppId()

    for (const link of candidates) {
      if (
        link.closest('.scsv-collection-badge') ||
        link.closest('.scsv-modal') ||
        link.closest('dialog.scsv-dialog')
      ) {
        continue
      }

      const href = link.getAttribute('href')
      if (!href || !href.includes('?id=')) continue
      if (link.querySelector('img')) continue

      const match = href.match(/\?id=(\d+)/)
      if (!match) continue

      const itemId = match[1]
      link.classList.add('scsv-processed')
      link.dataset.scsvItemId = itemId

      this.applyItemState(link, itemId, appId)
    }
  }

  private applyItemState(
    link: HTMLAnchorElement,
    itemId: string,
    appId: string | null
  ): void {
    const collections = this.cache[itemId]
    const quickAddBtn = this.createQuickAddButton(itemId, appId)

    if (collections && collections.length > 0) {
      this.decorateCollectedItem(link, collections, quickAddBtn)
    } else {
      this.clearCollectedState(link)
      this.appendQuickAddOnly(link, quickAddBtn)
    }
  }

  private clearCollectedState(link: HTMLAnchorElement): void {
    link.classList.remove('scsv-item-collected')
    const card = this.findCardElement(link)
    card.classList.remove('scsv-highlighted', 'scsv-card-dimmed')
  }

  private createQuickAddButton(itemId: string, appId: string | null): HTMLButtonElement {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'scsv-quick-add-btn'
    btn.textContent = `+ ${getMessage('content_add', undefined, 'Add')}`
    btn.title = getMessage('content_add_to_collection', undefined, 'Add to Collection')

    btn.addEventListener('click', event => {
      event.preventDefault()
      event.stopPropagation()

      const resolvedAppId = appId ?? this.getAppId()
      if (resolvedAppId) {
        const manager = new SteamItemManager(itemId, resolvedAppId)
        void manager.openCustomModal()
      } else {
        console.warn('SCSV: Could not determine AppID to fetch collections.')
      }
    })

    return btn
  }

  private decorateCollectedItem(
    link: HTMLAnchorElement,
    collections: Array<CollectionItemEntry | string>,
    quickAddBtn: HTMLButtonElement
  ): void {
    link.classList.add('scsv-item-collected')
    const card = this.findCardElement(link)
    card.classList.add('scsv-highlighted')

    const shouldDim = this.hideCollected && this.isSearchOrBrowsePage()
    card.classList.toggle('scsv-card-dimmed', shouldDim)

    const badge = document.createElement('div')
    badge.className = 'scsv-collection-badge'

    const title = document.createElement('strong')
    title.className = 'scsv-collection-badge-title'
    title.textContent = getMessage('content_in_collections', undefined, 'In Collections:')
    badge.appendChild(title)

    const list = document.createElement('div')
    list.className = 'scsv-collection-badge-list'

    for (const entry of collections) {
      if (typeof entry === 'string') {
        const span = document.createElement('span')
        span.className = 'scsv-collection-text'
        span.textContent = entry
        list.appendChild(span)
      } else {
        const anchor = document.createElement('a')
        anchor.href = `https://steamcommunity.com/sharedfiles/filedetails/?id=${entry.id}`
        anchor.target = '_blank'
        anchor.rel = 'noopener noreferrer'
        anchor.className = 'scsv-collection-link scsv-processed'
        anchor.textContent = entry.title
        list.appendChild(anchor)
      }
    }

    badge.appendChild(list)

    const actionsDiv = document.createElement('div')
    actionsDiv.className = 'scsv-quick-add-actions'
    actionsDiv.appendChild(quickAddBtn)
    badge.appendChild(actionsDiv)

    this.injectedElements.get(link)?.remove()
    link.parentElement?.appendChild(badge)
    this.injectedElements.set(link, badge)
  }

  private appendQuickAddOnly(link: HTMLAnchorElement, quickAddBtn: HTMLButtonElement): void {
    const actionsDiv = document.createElement('div')
    actionsDiv.className = 'scsv-quick-add-actions'
    actionsDiv.appendChild(quickAddBtn)
    this.injectedElements.get(link)?.remove()
    link.parentElement?.appendChild(actionsDiv)
    this.injectedElements.set(link, actionsDiv)
  }

  destroy(): void {
    this.observer?.disconnect()
    this.observer = null
    if (this.storageChangeListener) {
      browser.storage.onChanged.removeListener(this.storageChangeListener)
      this.storageChangeListener = null
    }
    if (this.scheduledFlushId !== null) {
      window.clearTimeout(this.scheduledFlushId)
      this.scheduledFlushId = null
    }
    this.pendingRoots.clear()
  }
}

export function initWorkshopHighlighter(): Promise<void> {
  return new WorkshopHighlighter().init()
}
