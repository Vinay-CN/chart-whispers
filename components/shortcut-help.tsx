'use client'

import { useEffect, useRef } from 'react'

export function ShortcutHelp() {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    function help(event: KeyboardEvent) {
      if (event.defaultPrevented || event.key !== '?' || event.altKey || event.ctrlKey || event.metaKey ||
        document.querySelector('dialog[open]') || event.target instanceof HTMLElement &&
        event.target.closest('input,textarea,select,[contenteditable]')) return
      event.preventDefault()
      dialog.current?.showModal()
    }
    window.addEventListener('keydown', help)
    return () => window.removeEventListener('keydown', help)
  }, [])

  return <dialog id="shortcut-guide" ref={dialog} aria-label="Keyboard shortcuts" className="panel search-dialog">
    <div className="stack">
      <div className="page-head"><h2>Keyboard shortcuts</h2>
        <button type="button" onClick={() => dialog.current?.close()}>Close</button></div>
      <p><kbd>/</kbd> Search symbols · <kbd>?</kbd> Shortcuts</p>
      <p><kbd>Ctrl / Cmd + K</kbd> Paste levels</p>
      <h3>Watch Board</h3>
      <p><kbd>[</kbd> Previous page · <kbd>]</kbd> Next page</p>
      <h3>Chart</h3>
      <p><kbd>S</kbd> Support · <kbd>R</kbd> Resistance · <kbd>F</kbd> Fit levels</p>
      <p><kbd>1–5</kbd> Timeframe · <kbd>Esc</kbd> Cancel</p>
      <h3>Review speed mode</h3>
      <p><kbd>1–4</kbd> S1, S2, R1, R2 · Click a price to set it</p>
      <p><kbd>A</kbd> Accept suggestion · <kbd>U</kbd> Unchanged · <kbd>Enter</kbd> Next</p>
    </div>
  </dialog>
}
