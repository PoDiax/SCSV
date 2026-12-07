import type { SortDirection } from '../types/index.ts'

export type { SortDirection }

const SORT_CYCLE: Record<SortDirection, SortDirection> = {
  none: 'desc',
  desc: 'asc',
  asc: 'none',
}

export function nextSortDirection(current: SortDirection): SortDirection {
  return SORT_CYCLE[current] ?? 'none'
}

export function compareBySize(
  aId: string,
  bId: string,
  sizes: Record<string, number | string>,
  direction: SortDirection
): number {
  if (direction === 'none') return 0

  const aVal = sizes[aId]
  const bVal = sizes[bId]
  const aSize = typeof aVal === 'number' && Number.isFinite(aVal) ? aVal : null
  const bSize = typeof bVal === 'number' && Number.isFinite(bVal) ? bVal : null

  if (aSize === null) return bSize === null ? 0 : 1
  if (bSize === null) return -1

  return (aSize - bSize) * (direction === 'asc' ? 1 : -1)
}

export function buildOrderRank(originalOrder: string[]): Map<string, number> {
  const rank = new Map<string, number>()
  for (let i = 0; i < originalOrder.length; i++) {
    const id = originalOrder[i]
    if (id && !rank.has(id)) {
      rank.set(id, i)
    }
  }
  return rank
}

export function compareByOriginalOrder(
  aId: string,
  bId: string,
  rank: Map<string, number>
): number {
  const aRank = rank.get(aId) ?? Number.MAX_SAFE_INTEGER
  const bRank = rank.get(bId) ?? Number.MAX_SAFE_INTEGER
  return aRank - bRank
}

export function sortItemIds(
  ids: string[],
  sizes: Record<string, number | string>,
  direction: SortDirection,
  originalRank?: Map<string, number>
): string[] {
  const copy = [...ids]
  if (direction === 'none') {
    return originalRank
      ? copy.sort((a, b) => compareByOriginalOrder(a, b, originalRank))
      : copy
  }
  return copy.sort((a, b) => compareBySize(a, b, sizes, direction))
}
