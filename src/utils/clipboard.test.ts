/// <reference types="node" />
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'

import { copyText } from './clipboard.ts'

const originalDocument = globalThis.document
const originalNavigator = globalThis.navigator

afterEach(() => {
  Object.defineProperty(globalThis, 'document', { value: originalDocument, configurable: true })
  Object.defineProperty(globalThis, 'navigator', { value: originalNavigator, configurable: true })
})

test('copyText uses navigator.clipboard when focused', async () => {
  let written = ''
  Object.defineProperty(globalThis, 'document', {
    value: { hasFocus: () => true },
    configurable: true,
  })
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      clipboard: {
        writeText: async (text: string) => {
          written = text
        },
      },
    },
    configurable: true,
  })

  const ok = await copyText('hello steam')
  assert.equal(ok, true)
  assert.equal(written, 'hello steam')
})

test('copyText falls back to execCommand when clipboard API fails', async () => {
  let removed = false
  let selected = false
  let executedCmd = ''
  const fakeTextarea = {
    value: '',
    style: { cssText: '' },
    setAttribute: () => {},
    select: () => {
      selected = true
    },
    remove: () => {
      removed = true
    },
  }

  Object.defineProperty(globalThis, 'document', {
    value: {
      hasFocus: () => true,
      body: { appendChild: () => {} },
      createElement: () => fakeTextarea,
      execCommand: (cmd: string) => {
        executedCmd = cmd
        return true
      },
    },
    configurable: true,
  })
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      clipboard: {
        writeText: async () => {
          throw new Error('denied')
        },
      },
    },
    configurable: true,
  })

  const ok = await copyText('fallback text')
  assert.equal(ok, true)
  assert.equal(fakeTextarea.value, 'fallback text')
  assert.equal(selected, true)
  assert.equal(removed, true)
  assert.equal(executedCmd, 'copy')
})
