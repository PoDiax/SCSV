/// <reference types="node" />
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { FileFormatter } from './formatter.ts'

test('formatSteamSize uses 1000-based decimal units', () => {
  assert.equal(FileFormatter.formatSteamSize(0), '0 B')
  assert.equal(FileFormatter.formatSteamSize(-10), '0 B')
  assert.equal(FileFormatter.formatSteamSize(999), '999 B')
  assert.equal(FileFormatter.formatSteamSize(1_024), '1.02 KB')
  assert.equal(FileFormatter.formatSteamSize(970_350_000), '970.350 MB')
  assert.equal(FileFormatter.formatSteamSize(1_500_000_000), '1.500 GB')
})

test('formatSteamSizeWithUnit formats decimal MB or GB', () => {
  assert.equal(FileFormatter.formatSteamSizeWithUnit(970_350_000, false), '970.35 MB')
  assert.equal(FileFormatter.formatSteamSizeWithUnit(970_350_000, true), '0.97 GB')
  assert.equal(FileFormatter.formatSteamSizeWithUnit(0, false), '0.00 MB')
  assert.equal(FileFormatter.formatSteamSizeWithUnit(0, true), '0.00 GB')
})

test('formatSize preserves 1024-based formatting', () => {
  assert.equal(FileFormatter.formatSize(0), '0 B')
  assert.equal(FileFormatter.formatSize(1024), '1 KB')
  assert.equal(FileFormatter.formatSize(1024 * 1024), '1 MB')
})
