import './styles.css'
import { MyWorkshopAnalyzer } from './MyWorkshopAnalyzer'
import { SteamCollectionAnalyzer } from './SteamCollectionAnalyzer'
import { initSteamItemManager } from './SteamItemManager'
import { initWorkshopHighlighter } from './WorkshopHighlighter'

function initContentScript(): void {
  const { pathname, search } = window.location

  if (pathname.includes('/filedetails') && new URLSearchParams(search).has('id')) {
    const collectionAnalyzer = new SteamCollectionAnalyzer()
    void collectionAnalyzer.init().catch(err => {
      console.error('SteamCollectionAnalyzer init error:', err)
    })

    if (document.getElementById('AddToCollectionBtn')) {
      void initSteamItemManager().catch(err => {
        console.error('SteamItemManager init error:', err)
      })
    }
  }

  if (pathname.includes('/myworkshopfiles')) {
    const myWorkshopAnalyzer = new MyWorkshopAnalyzer()
    void myWorkshopAnalyzer.init().catch(err => {
      console.error('MyWorkshopAnalyzer init error:', err)
    })
  }

  const isHighlighterPage =
    pathname.includes('/workshop/browse') ||
    /\/app\/\d+\/workshop/.test(pathname) ||
    pathname.includes('/myworkshopfiles')

  if (isHighlighterPage) {
    void initWorkshopHighlighter().catch(err => {
      console.error('WorkshopHighlighter init error:', err)
    })
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initContentScript)
} else {
  initContentScript()
}

window.onerror = (
  message: string | Event,
  source?: string,
  lineno?: number,
  colno?: number,
  error?: Error
): void => {
  console.error('Content script error:', { message, source, lineno, colno, error })
}

console.info('Steam Collection Size Viewer content script loaded')
