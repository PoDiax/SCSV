import { SteamAPI } from '../utils/steamAPI'
import { StorageManager } from '../utils/storage'
import { getMessage } from '../utils/i18n'
import type { CollectionItemEntry, SteamCollectionInfo } from '../types'

interface RequiredItem {
  id: string
  name: string
}

const SVG_NS = 'http://www.w3.org/2000/svg'

const LOGO_DATA_URI =
  'data:image/png;base64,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'

function createSpinnerSvg(size?: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.classList.add('scsv-spin-svg')
  if (size !== undefined) {
    svg.setAttribute('width', String(size))
    svg.setAttribute('height', String(size))
  }

  const circle = document.createElementNS(SVG_NS, 'circle')
  circle.setAttribute('cx', '12')
  circle.setAttribute('cy', '12')
  circle.setAttribute('r', '10')
  circle.setAttribute('stroke', 'currentColor')
  circle.setAttribute('stroke-width', '4')
  circle.setAttribute('fill', 'none')
  circle.setAttribute('opacity', '0.25')

  const path = document.createElementNS(SVG_NS, 'path')
  path.setAttribute('fill', 'currentColor')
  path.setAttribute('opacity', '0.75')
  path.setAttribute(
    'd',
    'M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z'
  )

  svg.appendChild(circle)
  svg.appendChild(path)
  return svg
}

export class SteamItemManager {
  private id: string | null = null
  private appId: string | null = null

  constructor(id?: string, appId?: string) {
    if (id) {
      this.id = id
    } else {
      const currentUrl = new URL(window.location.href)
      this.id = currentUrl.searchParams.get('id')
    }

    if (appId) {
      this.appId = appId
    }
  }

  async init(): Promise<void> {
    if (!this.id) return

    const originalBtn = document.getElementById('AddToCollectionBtn')
    if (!originalBtn) return

    this.resolveAppId()
    if (!this.appId) {
      console.warn('SCSV: Could not determine AppID for workshop item')
      return
    }

    this.replaceAddButton(originalBtn)
  }

  private resolveAppId(): void {
    if (this.appId) return

    const appidInput = document.querySelector<HTMLInputElement>('input[name="appid"]')
    if (appidInput?.value) {
      this.appId = appidInput.value
      return
    }

    const appLink = document.querySelector<HTMLAnchorElement>('.breadcrumbs a[href*="/app/"]')
    const match = appLink?.getAttribute('href')?.match(/\/app\/(\d+)/)
    if (match) {
      this.appId = match[1]
    }
  }

  private replaceAddButton(originalBtn: HTMLElement): void {
    const newBtn = document.createElement(originalBtn.tagName)
    newBtn.className = originalBtn.className
    Array.from(originalBtn.childNodes).forEach(child => {
      newBtn.appendChild(child.cloneNode(true))
    })

    newBtn.id = 'SCSV_AddToCollectionBtn'
    newBtn.classList.add('scsv-custom-add-btn')

    if (newBtn.tagName.toLowerCase() === 'a') {
      newBtn.removeAttribute('href')
    }

    newBtn.addEventListener('click', event => {
      event.preventDefault()
      event.stopPropagation()
      event.stopImmediatePropagation()
      void this.openCustomModal()
    })

    originalBtn.parentNode?.replaceChild(newBtn, originalBtn)
  }

  private async updateCache(
    itemId: string,
    collectionId: string,
    collectionTitle: string,
    action: 'add' | 'remove'
  ): Promise<void> {
    const user = await SteamAPI.getCurrentUser()
    if (!user) return

    const cache = await StorageManager.collectionItems.load(user.steamId)
    const current = [...(cache[itemId] ?? [])]

    if (action === 'add') {
      const filtered = current.filter(
        entry => !(typeof entry === 'string' && entry === collectionTitle)
      )
      const exists = filtered.some(
        (entry): entry is CollectionItemEntry =>
          typeof entry !== 'string' && entry.id === collectionId
      )
      if (!exists) {
        filtered.push({ id: collectionId, title: collectionTitle })
      }
      cache[itemId] = filtered
    } else {
      const filtered = current.filter(entry =>
        typeof entry === 'string' ? entry !== collectionTitle : entry.id !== collectionId
      )
      if (filtered.length === 0) {
        delete cache[itemId]
      } else {
        cache[itemId] = filtered
      }
    }

    await StorageManager.collectionItems.save(user.steamId, cache)
  }

  private getRequiredItems(): RequiredItem[] {
    const container = document.querySelector('#RequiredItems, .requiredItemsContainer')
    if (!container) return []

    const unique = new Map<string, RequiredItem>()
    const links = container.querySelectorAll<HTMLAnchorElement>('a[href*="?id="]')

    links.forEach(anchor => {
      const match = anchor.href.match(/\?id=(\d+)/)
      if (!match) return

      const id = match[1]
      if (unique.has(id)) return

      const labelEl = anchor.querySelector('.requiredItem')
      const rawName = (labelEl ?? anchor).textContent?.trim()
      unique.set(id, { id, name: rawName || `Item ${id}` })
    })

    return Array.from(unique.values())
  }

  private promptRequiredItems(items: RequiredItem[]): Promise<string[] | null> {
    return new Promise(resolve => {
      const dialog = document.createElement('dialog')
      dialog.className = 'scsv-dialog scsv-nested-dialog'
      dialog.setAttribute('aria-modal', 'true')
      dialog.setAttribute('aria-labelledby', 'scsv-nested-title')

      const shell = document.createElement('div')
      shell.className = 'scsv-nested-modal'

      const header = document.createElement('div')
      header.className = 'scsv-nested-header'

      const title = document.createElement('h3')
      title.id = 'scsv-nested-title'
      title.textContent = getMessage('content_req_items_title', undefined, 'Also add required items?')

      const closeBtn = document.createElement('button')
      closeBtn.type = 'button'
      closeBtn.className = 'scsv-nested-close'
      closeBtn.setAttribute('aria-label', 'Close')
      closeBtn.textContent = '\u00d7'

      header.appendChild(title)
      header.appendChild(closeBtn)

      const content = document.createElement('div')
      content.className = 'scsv-nested-content custom-scrollbar'

      const checkboxes: HTMLInputElement[] = []
      items.forEach(item => {
        const label = document.createElement('label')
        label.className = 'scsv-nested-row'

        const cb = document.createElement('input')
        cb.type = 'checkbox'
        cb.value = item.id
        cb.checked = true
        cb.className = 'scsv-req-checkbox'
        checkboxes.push(cb)

        const span = document.createElement('span')
        span.className = 'scsv-req-name'
        span.textContent = item.name

        label.appendChild(cb)
        label.appendChild(span)
        content.appendChild(label)
      })

      const actions = document.createElement('div')
      actions.className = 'scsv-nested-actions'

      const skipBtn = document.createElement('button')
      skipBtn.type = 'button'
      skipBtn.className = 'scsv-btn-skip'
      skipBtn.textContent = getMessage('content_skip', undefined, 'Skip')

      const addBtn = document.createElement('button')
      addBtn.type = 'button'
      addBtn.className = 'scsv-btn-add scsv-active'
      addBtn.textContent = getMessage('content_add_selected', undefined, 'Add Selected')

      actions.appendChild(skipBtn)
      actions.appendChild(addBtn)

      shell.appendChild(header)
      shell.appendChild(content)
      shell.appendChild(actions)
      dialog.appendChild(shell)
      document.body.appendChild(dialog)

      let settled = false
      const finish = (result: string[] | null) => {
        if (settled) return
        settled = true
        if (dialog.open) {
          dialog.close()
        }
        dialog.remove()
        resolve(result)
      }

      closeBtn.addEventListener('click', () => finish(null))
      skipBtn.addEventListener('click', () => finish([]))
      addBtn.addEventListener('click', () => {
        const selected = checkboxes.filter(cb => cb.checked).map(cb => cb.value)
        finish(selected)
      })
      dialog.addEventListener('click', event => {
        if (event.target === dialog) finish(null)
      })
      dialog.addEventListener('cancel', event => {
        event.preventDefault()
        finish(null)
      })

      dialog.showModal()
    })
  }

  public async openCustomModal(): Promise<void> {
    if (!this.id) return
    this.resolveAppId()

    document.querySelectorAll('dialog.scsv-main-dialog').forEach(existing => existing.remove())

    const dialog = document.createElement('dialog')
    dialog.className = 'scsv-dialog scsv-main-dialog'
    dialog.setAttribute('aria-modal', 'true')
    dialog.setAttribute('aria-labelledby', 'scsv-modal-title')

    const shell = document.createElement('div')
    shell.className = 'scsv-modal'

    const header = document.createElement('div')
    header.className = 'scsv-modal-header'

    const headerTitleContainer = document.createElement('div')
    headerTitleContainer.className = 'scsv-header-title-container'

    const logoImg = document.createElement('img')
    logoImg.src = LOGO_DATA_URI
    logoImg.className = 'scsv-header-logo'
    logoImg.alt = 'SCSV'

    const heading = document.createElement('h2')
    heading.id = 'scsv-modal-title'
    heading.textContent = getMessage('content_add_to_collection', undefined, 'Add to Collection')

    headerTitleContainer.appendChild(logoImg)
    headerTitleContainer.appendChild(heading)

    const headerActions = document.createElement('div')
    headerActions.className = 'scsv-header-actions'

    const addCollectionLink = document.createElement('a')
    addCollectionLink.className = 'scsv-modal-add-btn'
    addCollectionLink.href = `https://steamcommunity.com/workshop/editcollection/?appid=${this.appId ?? ''}`
    addCollectionLink.target = '_blank'
    addCollectionLink.rel = 'noopener noreferrer'
    addCollectionLink.textContent = '+'
    addCollectionLink.title = getMessage('content_create_new', undefined, 'Create new collection')

    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'scsv-modal-close'
    closeBtn.setAttribute('aria-label', 'Close')
    closeBtn.textContent = '\u00d7'

    headerActions.appendChild(addCollectionLink)
    headerActions.appendChild(closeBtn)

    header.appendChild(headerTitleContainer)
    header.appendChild(headerActions)

    const content = document.createElement('div')
    content.className = 'scsv-modal-content custom-scrollbar'

    const spinnerContainer = document.createElement('div')
    spinnerContainer.className = 'scsv-loading-spinner'
    spinnerContainer.appendChild(createSpinnerSvg())

    const spinnerText = document.createElement('span')
    spinnerText.textContent = getMessage(
      'content_loading_collections',
      undefined,
      'Loading Collections...'
    )
    spinnerContainer.appendChild(spinnerText)
    content.appendChild(spinnerContainer)

    shell.appendChild(header)
    shell.appendChild(content)
    dialog.appendChild(shell)
    document.body.appendChild(dialog)

    const closeModal = () => {
      if (dialog.open) {
        dialog.close()
      }
      dialog.remove()
    }

    closeBtn.addEventListener('click', closeModal)
    dialog.addEventListener('click', event => {
      if (event.target === dialog) closeModal()
    })
    dialog.addEventListener('cancel', event => {
      event.preventDefault()
      closeModal()
    })

    dialog.showModal()

    const requiredItems = this.getRequiredItems()

    try {
      const collections = await SteamAPI.getMyCollections(this.appId ?? undefined)

      if (collections.length === 0) {
        this.renderEmptyState(content)
        return
      }

      content.textContent = ''
      collections.forEach(collection => {
        content.appendChild(this.buildCollectionRow(collection, requiredItems))
      })
    } catch (error) {
      console.error('SCSV: Failed to load collections:', error)
      const errorDiv = document.createElement('div')
      errorDiv.className = 'scsv-error scsv-modal-error'
      errorDiv.textContent = 'Failed to load collections. Please make sure you are logged in.'
      content.textContent = ''
      content.appendChild(errorDiv)
    }
  }

  private renderEmptyState(container: HTMLElement): void {
    const appHubName = document.querySelector('.apphub_AppName')?.textContent?.trim() || 'this game'

    const emptyDiv = document.createElement('div')
    emptyDiv.className = 'scsv-empty scsv-modal-empty'

    const prefix = getMessage(
      'content_no_collections_link_1',
      undefined,
      "It doesn't look like you have any collections for "
    )
    const middle = getMessage('content_no_collections_link_2', undefined, '. Click ')
    const linkLabel = getMessage('content_no_collections_link_3', undefined, 'here')
    const suffix = getMessage('content_no_collections_link_4', undefined, ' to create one.')

    const link = document.createElement('a')
    link.href = `https://steamcommunity.com/workshop/editcollection/?appid=${this.appId ?? ''}`
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    link.className = 'scsv-empty-link'
    link.textContent = linkLabel

    emptyDiv.appendChild(document.createTextNode(`${prefix}${appHubName}${middle}`))
    emptyDiv.appendChild(link)
    emptyDiv.appendChild(document.createTextNode(suffix))

    container.textContent = ''
    container.appendChild(emptyDiv)
  }

  private buildCollectionRow(
    collection: SteamCollectionInfo,
    requiredItems: RequiredItem[]
  ): HTMLElement {
    const isAlreadyIn = collection.children?.some(child => child.publishedfileid === this.id)

    const row = document.createElement('div')
    row.className = 'scsv-collection-row'

    const infoDiv = document.createElement('div')
    infoDiv.className = 'scsv-collection-info'

    const titleLink = document.createElement('a')
    titleLink.href = `https://steamcommunity.com/sharedfiles/filedetails/?id=${collection.publishedfileid}`
    titleLink.target = '_blank'
    titleLink.rel = 'noopener noreferrer'
    titleLink.className = 'scsv-collection-title scsv-processed'
    titleLink.textContent = collection.title

    const itemsLabel = getMessage('content_items', undefined, 'items')
    const countSpan = document.createElement('span')
    countSpan.className = 'scsv-collection-count'
    countSpan.textContent = `${collection.num_children} ${itemsLabel}`

    infoDiv.appendChild(titleLink)
    infoDiv.appendChild(countSpan)

    const actionBtn = document.createElement('button')
    actionBtn.type = 'button'
    actionBtn.className = `scsv-toggle-btn ${isAlreadyIn ? 'scsv-active' : ''}`.trim()
    actionBtn.textContent = isAlreadyIn
      ? getMessage('content_added', undefined, 'Added')
      : getMessage('content_add', undefined, 'Add')

    row.appendChild(infoDiv)
    row.appendChild(actionBtn)

    actionBtn.addEventListener('click', () => {
      void this.handleToggleClick(actionBtn, countSpan, collection, requiredItems)
    })

    return row
  }

  private async handleToggleClick(
    btn: HTMLButtonElement,
    countSpan: HTMLSpanElement,
    collection: SteamCollectionInfo,
    requiredItems: RequiredItem[]
  ): Promise<void> {
    if (btn.disabled || !this.id) return
    btn.disabled = true

    const action: 'add' | 'remove' = btn.classList.contains('scsv-active') ? 'remove' : 'add'
    let selectedReqIds: string[] = []

    if (action === 'add' && requiredItems.length > 0) {
      const result = await this.promptRequiredItems(requiredItems)
      if (result === null) {
        btn.disabled = false
        return
      }
      selectedReqIds = result
    }

    btn.textContent = ''
    btn.appendChild(createSpinnerSvg(16))

    try {
      const success = await SteamAPI.toggleItemInCollection(
        collection.publishedfileid,
        collection.title,
        this.id,
        action
      )

      if (!success) {
        btn.textContent = getMessage('content_error', undefined, 'Error')
        return
      }

      if (action === 'add') {
        btn.classList.add('scsv-active')
        btn.textContent = getMessage('content_added', undefined, 'Added')
        collection.num_children++
        void this.updateCache(this.id, collection.publishedfileid, collection.title, 'add')

        if (selectedReqIds.length > 0) {
          void this.addRequiredItemsSequentially(btn, collection, selectedReqIds)
        }
      } else {
        btn.classList.remove('scsv-active')
        btn.textContent = getMessage('content_add', undefined, 'Add')
        collection.num_children = Math.max(0, collection.num_children - 1)
        void this.updateCache(this.id, collection.publishedfileid, collection.title, 'remove')
      }

      const itemsLabel = getMessage('content_items', undefined, 'items')
      countSpan.textContent = `${collection.num_children} ${itemsLabel}`
    } catch (error) {
      console.error('SCSV: Failed to toggle collection item:', error)
      btn.textContent = getMessage('content_error', undefined, 'Error')
    } finally {
      btn.disabled = false
    }
  }

  private async addRequiredItemsSequentially(
    btn: HTMLButtonElement,
    collection: SteamCollectionInfo,
    reqIds: string[]
  ): Promise<void> {
    const addingLabel = getMessage('content_adding', undefined, 'Adding')
    let addedCount = 0

    for (const reqId of reqIds) {
      addedCount++
      btn.textContent = `${addingLabel} ${addedCount}/${reqIds.length}...`
      try {
        await SteamAPI.toggleItemInCollection(
          collection.publishedfileid,
          collection.title,
          reqId,
          'add'
        )
        await this.updateCache(reqId, collection.publishedfileid, collection.title, 'add')
        await new Promise(resolve => setTimeout(resolve, 500))
      } catch (error) {
        console.error('SCSV: Error adding required item:', reqId, error)
      }
    }

    btn.textContent = getMessage('content_added_all', undefined, 'Added All!')
    window.setTimeout(() => {
      if (btn.classList.contains('scsv-active')) {
        btn.textContent = getMessage('content_added', undefined, 'Added')
      }
    }, 2000)
  }
}

export function initSteamItemManager(): Promise<void> {
  return new SteamItemManager().init()
}
