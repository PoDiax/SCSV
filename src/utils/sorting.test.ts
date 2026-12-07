/// <reference types="node" />
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  buildOrderRank,
  compareByOriginalOrder,
  compareBySize,
  nextSortDirection,
  sortItemIds,
} from './sorting.ts'

const sizes: Record<string, number | string> = {
  a: 100,
  b: 300,
  c: 200,
  unknown: 'N/A',
}

test('nextSortDirection cycles none -> desc -> asc -> none', () => {
  assert.equal(nextSortDirection('none'), 'desc')
  assert.equal(nextSortDirection('desc'), 'asc')
  assert.equal(nextSortDirection('asc'), 'none')
})

test('compareBySize sorts desc and asc while keeping unknown sizes last', () => {
  assert.deepEqual(
    ['unknown', 'a', 'b', 'c'].sort((x, y) => compareBySize(x, y, sizes, 'desc')),
    ['b', 'c', 'a', 'unknown']
  )
  assert.deepEqual(
    ['unknown', 'a', 'b', 'c'].sort((x, y) => compareBySize(x, y, sizes, 'asc')),
    ['a', 'c', 'b', 'unknown']
  )
  assert.equal(compareBySize('a', 'b', sizes, 'none'), 0)
})

test('compareByOriginalOrder restores captured order with unknown IDs last', () => {
  const rank = buildOrderRank(['c', 'a', 'b'])
  assert.deepEqual(
    ['a', 'extra', 'b', 'c'].sort((x, y) => compareByOriginalOrder(x, y, rank)),
    ['c', 'a', 'b', 'extra']
  )
})

test('sortItemIds does not mutate input and restores original order on none', () => {
  const input = ['a', 'b', 'c']
  const rank = buildOrderRank(['c', 'a', 'b'])
  assert.deepEqual(sortItemIds(input, sizes, 'desc'), ['b', 'c', 'a'])
  assert.deepEqual(sortItemIds(input, sizes, 'none', rank), ['c', 'a', 'b'])
  assert.deepEqual(input, ['a', 'b', 'c'])
})
