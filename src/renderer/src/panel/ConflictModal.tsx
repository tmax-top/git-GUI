import { Modal, btnDanger, btnGhost } from '../components/Modal'
import { t, tf } from '../i18n'
import { useApp } from '../store'

/**
 * Shown when a pull / merge / rebase stopped on conflicts. Lists every
 * conflicted file with a per-file "keep one side" shortcut plus a way to open
 * the three-way editor, so the user is never left with only a git error string.
 */
export function ConflictModal(): React.JSX.Element | null {
  const prompt = useApp((s) => s.conflictPrompt)
  const dismiss = useApp((s) => s.dismissConflictPrompt)
  const acceptFile = useApp((s) => s.acceptConflictFile)
  const abortOp = useApp((s) => s.opAbort)
  const selectFile = useApp((s) => s.selectFile)

  if (!prompt) return null
  const { files, kind } = prompt

  const open = (path: string): void => {
    selectFile(path, false, false)
    dismiss()
  }

  return (
    <Modal
      title={t('conflict.promptTitle')}
      onClose={dismiss}
      maxWidth="max-w-2xl"
      footer={
        <>
          <button
            className={btnDanger()}
            onClick={() => {
              dismiss()
              void abortOp()
            }}
          >
            {t('conflict.abortOp')}
          </button>
          <button className={btnGhost()} onClick={dismiss}>
            {t('common.close')}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-2 text-xs">
        <div className="text-zinc-400">{tf('conflict.promptBody', { n: files.length })}</div>
        <div className="max-h-72 overflow-auto rounded border border-zinc-800">
          {files.map((path) => (
            <div
              key={path}
              className="flex items-center gap-2 border-b border-zinc-800/60 px-2 py-1.5 last:border-b-0"
            >
              <span className="min-w-0 flex-1 truncate font-mono text-zinc-300" title={path}>
                {path}
              </span>
              <button
                className="shrink-0 rounded bg-zinc-800 px-2 py-0.5 text-[11px] text-emerald-300 hover:bg-zinc-700"
                onClick={() => void acceptFile(path, 'ours')}
              >
                {t('conflict.takeOurs')}
              </button>
              <button
                className="shrink-0 rounded bg-zinc-800 px-2 py-0.5 text-[11px] text-sky-300 hover:bg-zinc-700"
                onClick={() => void acceptFile(path, 'theirs')}
              >
                {t('conflict.takeTheirs')}
              </button>
              <button
                className="shrink-0 rounded px-2 py-0.5 text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                onClick={() => open(path)}
              >
                {t('conflict.openFile')}
              </button>
            </div>
          ))}
        </div>
        {kind === 'rebase' && (
          <div className="text-[11px] text-zinc-500">{t('op.resolveHint')}</div>
        )}
      </div>
    </Modal>
  )
}
