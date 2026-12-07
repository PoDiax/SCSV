/// <reference types="node" />
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'

import { LikeBurstTracker, SteamAPI } from './steamAPI.ts'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
  SteamAPI.clearCurrentUserCache()
})

test('calculateWorkshopItemsSize batches by 100 and retries failed chunk once', async () => {
  const ids = Array.from({ length: 105 }, (_, i) => String(i + 1))
  let callCount = 0
  const chunkSizes: number[] = []

  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    callCount++
    const body = new URLSearchParams(String(init?.body ?? ''))
    const count = Number(body.get('itemcount'))
    chunkSizes.push(count)

    // Fail the first attempt of chunk 1, succeed on retry and chunk 2
    if (callCount === 1) {
      return new Response('server error', { status: 500 })
    }

    const publishedfiledetails = Array.from({ length: count }, (_, idx) => {
      const id = body.get(`publishedfileids[${idx}]`)!
      if (id === '105') {
        return { result: 9, publishedfileid: id }
      }
      return {
        result: 1,
        publishedfileid: id,
        file_size: '1000',
        title: `Item ${id}`,
      }
    })

    return new Response(JSON.stringify({ response: { publishedfiledetails } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }) as typeof fetch

  const result = await SteamAPI.calculateWorkshopItemsSize(ids, {
    retryDelayMs: 0,
    timeoutMs: 1000,
  })

  assert.equal(callCount, 3)
  assert.deepEqual(chunkSizes, [100, 100, 5])
  assert.equal(result.totalSizeBytes, 104_000)
  assert.deepEqual(result.failedIds, ['105'])
  assert.equal(result.itemSizes['105'], 'N/A')
  assert.equal(result.itemTitles['1'], 'Item 1')
})

test('getCurrentUser caches result across rapid calls', async () => {
  let fetchCount = 0
  let capturedCredentials: RequestCredentials | undefined
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    fetchCount++
    capturedCredentials = init?.credentials
    return new Response(
      `<script>g_sessionID = "sess123"; g_steamID = "76561198000000000";</script>`,
      { status: 200 }
    )
  }) as typeof fetch

  const [u1, u2] = await Promise.all([SteamAPI.getCurrentUser(), SteamAPI.getCurrentUser()])
  const u3 = await SteamAPI.getCurrentUser()

  assert.equal(fetchCount, 1)
  assert.equal(capturedCredentials, 'include')
  assert.deepEqual(u1, { sessionId: 'sess123', steamId: '76561198000000000' })
  assert.deepEqual(u2, u1)
  assert.deepEqual(u3, u1)
})

test('getMyCollections and toggleItemInCollection send expected payloads', async () => {
  const requests: Array<{ url: string; body: string; credentials?: RequestCredentials }> = []
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const urlStr = String(url)
    requests.push({ url: urlStr, body: String(init?.body ?? ''), credentials: init?.credentials })

    if (urlStr === 'https://steamcommunity.com/') {
      return new Response(`g_sessionID = "s1"; g_steamID = "id1";`, { status: 200 })
    }
    if (urlStr.endsWith('ajaxgetmycollections')) {
      return new Response(
        JSON.stringify({
          all_collections: {
            publishedfiledetails: [
              {
                publishedfileid: 'c1',
                title: 'Favorites',
                app_name: 'Garry',
                num_children: 1,
                children: [{ publishedfileid: '99', file_type: 0 }],
              },
            ],
          },
        }),
        { status: 200 }
      )
    }
    return new Response(JSON.stringify({ success: 1 }), { status: 200 })
  }) as typeof fetch

  const collections = await SteamAPI.getMyCollections('4000')
  assert.equal(collections.length, 1)
  assert.equal(collections[0].publishedfileid, 'c1')

  const added = await SteamAPI.toggleItemInCollection('c1', 'Favorites', '99', 'add')
  assert.equal(added, true)
  assert.equal(requests.length, 3)
  assert.equal(requests[0].credentials, 'include')
  assert.equal(requests[1].credentials, 'include')
  assert.equal(requests[2].credentials, 'include')
  assert.match(requests[1].body, /appid=4000/)
  assert.match(requests[2].body, /collections%5Bc1%5D%5Badd%5D=true/)
})

test('LikeBurstTracker detects 5 status-15 events within window', async () => {
  const tracker = new LikeBurstTracker(5000, 5)
  assert.equal(tracker.record(1000), false)
  assert.equal(tracker.record(2000), false)
  assert.equal(tracker.record(3000), false)
  assert.equal(tracker.record(4000), false)
  assert.equal(tracker.record(5000), true)

  tracker.reset()
  assert.equal(tracker.record(1000), false)
  assert.equal(tracker.record(10000), false)
})

test('likeItemWithBurstCheck classifies liked and rate_limited responses', async () => {
  const tracker = new LikeBurstTracker(5000, 2)
  let seq = 0
  globalThis.fetch = (async () => {
    seq++
    if (seq === 1) {
      return new Response(JSON.stringify({ success: 1 }), { status: 200 })
    }
    return new Response(JSON.stringify({ success: 15 }), { status: 200 })
  }) as typeof fetch

  const r1 = await SteamAPI.likeItemWithBurstCheck('s', '1', tracker)
  const r2 = await SteamAPI.likeItemWithBurstCheck('s', '2', tracker)
  const r3 = await SteamAPI.likeItemWithBurstCheck('s', '3', tracker)

  assert.equal(r1.status, 'liked')
  assert.equal(r2.status, 'rate_limited')
  assert.equal(r2.burstExceeded, false)
  assert.equal(r3.status, 'rate_limited')
  assert.equal(r3.burstExceeded, true)
})
