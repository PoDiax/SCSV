/// <reference types="node" />
import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'

const store: Record<string, unknown> = {}

const globalWithChrome = globalThis as typeof globalThis & {
  chrome?: {
    runtime: { id: string; lastError: null }
    storage: {
      local: {
        get: (key: string, cb: (result: Record<string, unknown>) => void) => void
        set: (items: Record<string, unknown>, cb: () => void) => void
      }
    }
  }
}

if (!globalWithChrome.chrome) {
  globalWithChrome.chrome = {
    runtime: { id: 'test-extension-id', lastError: null },
    storage: {
      local: {
        get: (key, cb) => cb({ [key]: store[key] }),
        set: (items, cb) => {
          Object.assign(store, items)
          cb()
        },
      },
    },
  }
}

const { STORAGE_KEYS, StorageManager } = await import('./storage.ts')

beforeEach(() => {
  for (const key of Object.keys(store)) {
    delete store[key]
  }
})

test('getHideCollectedInSearch defaults to false when unset', async () => {
  assert.equal(STORAGE_KEYS.HIDE_COLLECTED_IN_SEARCH, 'scsv_hide_collected_in_search')
  assert.equal(await StorageManager.getHideCollectedInSearch(), false)
})

test('setHideCollectedInSearch persists boolean preference', async () => {
  await StorageManager.setHideCollectedInSearch(true)
  assert.equal(store[STORAGE_KEYS.HIDE_COLLECTED_IN_SEARCH], true)
  assert.equal(await StorageManager.getHideCollectedInSearch(), true)

  await StorageManager.setHideCollectedInSearch(false)
  assert.equal(store[STORAGE_KEYS.HIDE_COLLECTED_IN_SEARCH], false)
  assert.equal(await StorageManager.getHideCollectedInSearch(), false)
})

test('getSizeBadgePosition defaults to left when unset or invalid', async () => {
  assert.equal(STORAGE_KEYS.SIZE_BADGE_POSITION, 'scsv_size_badge_position')
  assert.equal(await StorageManager.getSizeBadgePosition(), 'left')

  store[STORAGE_KEYS.SIZE_BADGE_POSITION] = 'right'
  assert.equal(await StorageManager.getSizeBadgePosition(), 'left')

  store[STORAGE_KEYS.SIZE_BADGE_POSITION] = 'invalid'
  assert.equal(await StorageManager.getSizeBadgePosition(), 'left')
})

test('setSizeBadgePosition persists position preference', async () => {
  await StorageManager.setSizeBadgePosition('inside')
  assert.equal(store[STORAGE_KEYS.SIZE_BADGE_POSITION], 'inside')
  assert.equal(await StorageManager.getSizeBadgePosition(), 'inside')

  await StorageManager.setSizeBadgePosition('left')
  assert.equal(store[STORAGE_KEYS.SIZE_BADGE_POSITION], 'left')
  assert.equal(await StorageManager.getSizeBadgePosition(), 'left')
})
