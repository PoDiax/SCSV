import type { SizeBadgePosition } from '../types/index'
import { copyText } from '../utils/clipboard'
import { FileFormatter } from '../utils/formatter'
import { getMessage } from '../utils/i18n'
import { compareBySize, type SortDirection } from '../utils/sorting'

export type ItemIdExtractor = (item: HTMLElement) => string | null

const SIZE_BADGE_SELECTOR = '.scsv-item-size, .item-size'
const SIDE_BADGE_HOST_CLASS = 'scsv-item-has-side-badge'
const BADGE_VISIBLE_CLASS = 'scsv-item-size--visible'
const BADGE_COPIED_CLASS = 'scsv-item-size--copied'
const COPY_FEEDBACK_DURATION_MS = 1200

const copyResetTimers = new WeakMap<HTMLElement, number>()
let sharedRevealObserver: IntersectionObserver | null = null

function getRevealObserver(): IntersectionObserver | null {
  if (typeof IntersectionObserver === 'undefined') {
    return null
  }

  if (!sharedRevealObserver) {
    sharedRevealObserver = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          const badge = entry.target
          if (!badge.isConnected) {
            sharedRevealObserver?.unobserve(badge)
            continue
          }
          badge.classList.toggle(BADGE_VISIBLE_CLASS, entry.isIntersecting)
        }
      },
      { threshold: 0.05 }
    )
  }

  return sharedRevealObserver
}

function isElementInViewport(el: HTMLElement): boolean {
  if (typeof window === 'undefined') return true
  const rect = el.getBoundingClientRect()
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight
  const viewportWidth = window.innerWidth || document.documentElement.clientWidth
  return rect.bottom > 0 && rect.right > 0 && rect.top < viewportHeight && rect.left < viewportWidth
}

function observeBadgeReveal(badge: HTMLElement): void {
  const observer = getRevealObserver()
  if (!observer) {
    badge.classList.add(BADGE_VISIBLE_CLASS)
    return
  }

  if (isElementInViewport(badge)) {
    badge.classList.add(BADGE_VISIBLE_CLASS)
  }

  observer.observe(badge)
}

function attachBadgeCopyHandler(badge: HTMLElement): void {
  badge.addEventListener('click', async e => {
    e.preventDefault()
    e.stopPropagation()

    const sizeToCopy = badge.dataset.scsvSize
    if (!sizeToCopy) return

    const copied = await copyText(sizeToCopy)
    if (!copied) return

    const existingTimer = copyResetTimers.get(badge)
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer)
    }

    badge.classList.add(BADGE_COPIED_CLASS)
    badge.textContent = `✓ ${sizeToCopy}`
    showToast(getMessage('content_copied', undefined, 'Copied'))

    const timer = window.setTimeout(() => {
      copyResetTimers.delete(badge)
      badge.classList.remove(BADGE_COPIED_CLASS)
      if (badge.dataset.scsvDisplayText) {
        badge.textContent = badge.dataset.scsvDisplayText
      }
    }, COPY_FEEDBACK_DURATION_MS)

    copyResetTimers.set(badge, timer)
  })
}

export function getWorkshopItemId(item: HTMLElement): string | null {
  if (item.id && item.id.startsWith('sharedfile_')) {
    const id = item.id.slice('sharedfile_'.length)
    if (id) return id
  }

  const dataElement = item.matches('[data-publishedfileid]')
    ? item
    : item.querySelector<HTMLElement>('[data-publishedfileid]')
  const dataId = dataElement?.getAttribute('data-publishedfileid')
  if (dataId && dataId !== '0') return dataId

  const link = item.querySelector<HTMLAnchorElement>("a[href*='filedetails/?id=']")
  if (link) {
    const match = link.href.match(/[?&]id=(\d+)/)
    if (match) return match[1]
  }

  return null
}

function removeExistingSizeBadges(item: HTMLElement): void {
  item.querySelectorAll<HTMLElement>(SIZE_BADGE_SELECTOR).forEach(el => {
    sharedRevealObserver?.unobserve(el)
    const timer = copyResetTimers.get(el)
    if (timer !== undefined) {
      window.clearTimeout(timer)
      copyResetTimers.delete(el)
    }
    el.remove()
  })
  item.classList.remove(SIDE_BADGE_HOST_CLASS)
}

function updateSizeBadge(
  badge: HTMLElement,
  positionClass: string,
  formattedSize: string,
  displayText: string
): void {
  badge.classList.add('item-size', 'scsv-item-size', positionClass)
  badge.dataset.scsvSize = formattedSize
  badge.dataset.scsvDisplayText = displayText
  if (!badge.classList.contains(BADGE_COPIED_CLASS) && badge.textContent !== displayText) {
    badge.textContent = displayText
  }
  observeBadgeReveal(badge)
}

function createSizeBadge(
  badgeClass: string,
  formattedSize: string,
  displayText: string
): HTMLSpanElement {
  const sizeSpan = document.createElement('span')
  sizeSpan.className = badgeClass
  sizeSpan.textContent = displayText
  sizeSpan.dataset.scsvSize = formattedSize
  sizeSpan.dataset.scsvDisplayText = displayText
  sizeSpan.title = getMessage('content_copy_size', undefined, 'Click to copy size')
  attachBadgeCopyHandler(sizeSpan)
  return sizeSpan
}

export function renderItemSizeBadges(
  itemSelector: string,
  sizes: Record<string, number | string>,
  getItemId: ItemIdExtractor = getWorkshopItemId,
  position: SizeBadgePosition = 'left'
): void {
  const normalizedPosition: SizeBadgePosition = position === 'inside' ? 'inside' : 'left'
  const positionClass = `scsv-item-size--${normalizedPosition}`
  const badgeClass = `item-size scsv-item-size ${positionClass}`

  document.querySelectorAll<HTMLElement>(itemSelector).forEach(item => {
    const itemId = getItemId(item)
    if (!itemId) return

    const size = sizes[itemId]
    if (typeof size !== 'number' || !Number.isFinite(size)) {
      removeExistingSizeBadges(item)
      return
    }

    const formattedSize = FileFormatter.formatSteamSize(size)
    const displayText = normalizedPosition === 'inside' ? `(${formattedSize})` : formattedSize

    if (normalizedPosition === 'inside') {
      const titleElement = item.querySelector('.workshopItemTitle')
      if (!titleElement) {
        removeExistingSizeBadges(item)
        return
      }

      const existingInside = titleElement.querySelector<HTMLElement>(
        `:scope > .${positionClass}`
      )
      if (
        existingInside &&
        !item.classList.contains(SIDE_BADGE_HOST_CLASS) &&
        item.querySelectorAll(SIZE_BADGE_SELECTOR).length === 1
      ) {
        updateSizeBadge(existingInside, positionClass, formattedSize, displayText)
        return
      }

      removeExistingSizeBadges(item)
      const sizeSpan = createSizeBadge(badgeClass, formattedSize, displayText)
      titleElement.appendChild(sizeSpan)
      observeBadgeReveal(sizeSpan)
      return
    }

    const existingSide = item.querySelector<HTMLElement>(`:scope > .${positionClass}`)
    if (existingSide && item.querySelectorAll(SIZE_BADGE_SELECTOR).length === 1) {
      item.classList.add(SIDE_BADGE_HOST_CLASS)
      updateSizeBadge(existingSide, positionClass, formattedSize, displayText)
      return
    }

    removeExistingSizeBadges(item)
    item.classList.add(SIDE_BADGE_HOST_CLASS)
    const sizeSpan = createSizeBadge(badgeClass, formattedSize, displayText)
    item.appendChild(sizeSpan)
    observeBadgeReveal(sizeSpan)
  })
}

export function getSortDirectionLabel(direction: SortDirection): string {
  if (direction === 'desc') {
    return getMessage('content_sort_large', undefined, 'Sort: Large → Small')
  }
  if (direction === 'asc') {
    return getMessage('content_sort_small', undefined, 'Sort: Small → Large')
  }
  return getMessage('content_sort_default', undefined, 'Sort: Default')
}

export function createLiveRegion(): HTMLSpanElement {
  const live = document.createElement('span')
  live.className = 'scsv-sr-only'
  live.setAttribute('role', 'status')
  live.setAttribute('aria-live', 'polite')
  return live
}

export function announceLive(liveRegion: HTMLElement | null, message: string): void {
  if (!liveRegion) return
  liveRegion.textContent = message
}

export function showToast(text: string, durationMs = 1800): void {
  if (!text || !document.body) return

  const toast = document.createElement('span')
  toast.className = 'scsv-toast'
  toast.textContent = text
  document.body.appendChild(toast)

  window.setTimeout(() => toast.remove(), durationMs)
}

export class WorkshopSorter {
  // WeakMap preserves initial DOM order without retaining detached nodes across Steam re-renders
  private readonly originalOrder = new WeakMap<HTMLElement, number>()
  private nextOrderIndex = 0
  private observer: MutationObserver | null = null
  private sortTimer: number | undefined

  recordElements(elements: Iterable<HTMLElement>): void {
    for (const element of elements) {
      if (!this.originalOrder.has(element)) {
        this.originalOrder.set(element, this.nextOrderIndex++)
      }
    }
  }

  applySort(
    itemSelector: string,
    sizes: Record<string, number | string>,
    direction: SortDirection,
    getItemId: ItemIdExtractor = getWorkshopItemId
  ): void {
    const items = Array.from(document.querySelectorAll<HTMLElement>(itemSelector))
    if (items.length === 0) return

    this.recordElements(items)

    const itemsByParent = new Map<HTMLElement, HTMLElement[]>()
    for (const item of items) {
      const parent = item.parentElement
      if (!parent) continue
      const siblings = itemsByParent.get(parent)
      if (siblings) {
        siblings.push(item)
      } else {
        itemsByParent.set(parent, [item])
      }
    }

    itemsByParent.forEach((siblings, parent) => {
      const sorted = siblings.slice().sort((a, b) => {
        if (direction !== 'none') {
          const aId = getItemId(a) ?? ''
          const bId = getItemId(b) ?? ''
          const sizeDiff = compareBySize(aId, bId, sizes, direction)
          if (sizeDiff !== 0) return sizeDiff
        }

        const aRank = this.originalOrder.get(a) ?? Number.MAX_SAFE_INTEGER
        const bRank = this.originalOrder.get(b) ?? Number.MAX_SAFE_INTEGER
        return aRank - bRank
      })

      if (sorted.every((item, index) => item === siblings[index])) return

      const fragment = document.createDocumentFragment()
      sorted.forEach(item => fragment.appendChild(item))
      parent.appendChild(fragment)
    })
  }

  observeMutations(
    shouldResort: () => boolean,
    onResort: () => void,
    root: Node | null = document.body,
    debounceMs = 150
  ): void {
    this.disconnect()
    if (!root) return

    this.observer = new MutationObserver(() => {
      if (!shouldResort()) return
      window.clearTimeout(this.sortTimer)
      this.sortTimer = window.setTimeout(() => onResort(), debounceMs)
    })

    this.observer.observe(root, { childList: true, subtree: true })
  }

  disconnect(): void {
    this.observer?.disconnect()
    this.observer = null
    if (this.sortTimer !== undefined) {
      window.clearTimeout(this.sortTimer)
      this.sortTimer = undefined
    }
  }
}
