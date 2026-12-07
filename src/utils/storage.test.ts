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
        remove: (keys: string | string[], cb: () => void) => void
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
        remove: (keys, cb) => {
          const list = Array.isArray(keys) ? keys : [keys]
          for (const k of list) {
            delete store[k]
          }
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

test('getAutoCalculate defaults to true when unset', async () => {
  assert.equal(STORAGE_KEYS.AUTO_CALCULATE, 'scsv_auto_calculate')
  assert.equal(await StorageManager.getAutoCalculate(), true)
})

test('setAutoCalculate persists boolean preference', async () => {
  await StorageManager.setAutoCalculate(false)
  assert.equal(store[STORAGE_KEYS.AUTO_CALCULATE], false)
  assert.equal(await StorageManager.getAutoCalculate(), false)

  await StorageManager.setAutoCalculate(true)
  assert.equal(store[STORAGE_KEYS.AUTO_CALCULATE], true)
  assert.equal(await StorageManager.getAutoCalculate(), true)
})

test('getAnimationDelays defaults to true when unset', async () => {
  assert.equal(STORAGE_KEYS.ANIMATION_DELAYS, 'scsv_animation_delays')
  assert.equal(await StorageManager.getAnimationDelays(), true)
})

test('setAnimationDelays persists boolean preference', async () => {
  await StorageManager.setAnimationDelays(false)
  assert.equal(store[STORAGE_KEYS.ANIMATION_DELAYS], false)
  assert.equal(await StorageManager.getAnimationDelays(), false)

  await StorageManager.setAnimationDelays(true)
  assert.equal(store[STORAGE_KEYS.ANIMATION_DELAYS], true)
  assert.equal(await StorageManager.getAnimationDelays(), true)
})

test('collectionCalc returns valid entry within 48h TTL', async () => {
  assert.equal(STORAGE_KEYS.COLLECTION_CALC, 'scsv_collection_calc_v1')

  const now = 1_700_000_000_000
  const entry = {
    totalSize: 123456,
    missingCount: 2,
    itemCount: 10,
    itemSignature: '1,2,3',
    updatedAt: now - 47 * 60 * 60 * 1000,
  }

  await StorageManager.collectionCalc.set('col-1', entry)
  const hit = await StorageManager.collectionCalc.get('col-1', now)
  assert.deepEqual(hit, entry)
  assert.equal(await StorageManager.collectionCalc.get('missing-col', now), null)
})

test('collectionCalc returns null when entry is older than 48h TTL and supports clear()', async () => {
  const now = 1_700_000_000_000
  const expiredEntry = {
    totalSize: 999,
    missingCount: 0,
    itemCount: 5,
    itemSignature: 'a,b',
    updatedAt: now - (48 * 60 * 60 * 1000 + 1),
  }

  await StorageManager.collectionCalc.set('col-expired', expiredEntry)
  assert.equal(await StorageManager.collectionCalc.get('col-expired', now), null)

  const freshEntry = {
    totalSize: 555,
    missingCount: 1,
    itemCount: 3,
    itemSignature: 'x,y',
    updatedAt: now,
  }
  await StorageManager.collectionCalc.set('col-fresh', freshEntry)
  assert.deepEqual(await StorageManager.collectionCalc.get('col-fresh', now), freshEntry)

  await StorageManager.collectionCalc.clear()
  assert.equal(await StorageManager.collectionCalc.get('col-fresh', now), null)
})
