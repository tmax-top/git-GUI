import { useState } from 'react'
import { errText, useApp } from '../store'
import { t, tf } from '../i18n'
import { Modal, btnGhost, btnPrimary, inputClass } from '../components/Modal'

const HEAD_SENTINEL = '__HEAD__'
const CUSTOM_SENTINEL = '__CUSTOM__'

export function CreateBranchDialog(): React.JSX.Element {
  const close = useApp((s) => s.closeCreateBranch)
  const initialStartPoint = useApp((s) => s.createBranchStartPoint)
  const refs = useApp((s) => s.refs)
  const status = useApp((s) => s.status)
  const commits = useApp((s) => s.commits)
  const branchCreate = useApp((s) => s.branchCreate)

  const branches = refs?.branches ?? []
  const localBranches = branches.filter((b) => !b.isRemote)
  const remoteBranches = branches.filter((b) => b.isRemote)
  const tags = refs?.tags ?? []

  const headLabel = status?.detached
    ? `${t('status.detached')} @ ${status.oid?.slice(0, 8) ?? '?'}`
    : (refs?.current ?? status?.head ?? 'HEAD')

  const [name, setName] = useState('')
  const [startSelection, setStartSelection] = useState(
    initialStartPoint ? CUSTOM_SENTINEL : HEAD_SENTINEL
  )
  const [customRef, setCustomRef] = useState(initialStartPoint ?? '')
  const [shouldCheckout, setShouldCheckout] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const matchedCommit =
    startSelection === CUSTOM_SENTINEL && customRef.trim()
      ? commits.find(
          (c) => c.oid === customRef.trim() || c.shortOid === customRef.trim()
        )
      : undefined

  const resolvedStartPoint =
    startSelection === HEAD_SENTINEL
      ? undefined
      : startSelection === CUSTOM_SENTINEL
        ? customRef.trim()
        : startSelection

  const canSubmit =
    !busy &&
    Boolean(name.trim()) &&
    (startSelection !== CUSTOM_SENTINEL || Boolean(customRef.trim()))

  const submit = async (e?: React.FormEvent): Promise<void> => {
    e?.preventDefault()
    if (!canSubmit) return
    setBusy(true)
    setError(null)
    try {
      await branchCreate(name.trim(), {
        startPoint: resolvedStartPoint,
        checkout: shouldCheckout
      })
      close()
    } catch (err) {
      setError(errText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={t('branchDialog.title')}
      onClose={busy ? () => {} : close}
      footer={
        <>
          <button className={btnGhost()} onClick={close} disabled={busy}>
            {t('common.cancel')}
          </button>
          <button
            className={btnPrimary()}
            disabled={!canSubmit}
            onClick={() => void submit()}
            data-testid="create-branch-submit"
          >
            {busy ? t('branchDialog.creating') : t('branchDialog.submit')}
          </button>
        </>
      }
    >
      <form className="space-y-3 text-sm" onSubmit={(e) => void submit(e)}>
        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">{t('branchDialog.name')}</span>
          <input
            className={inputClass()}
            value={name}
            placeholder={t('branchDialog.namePlaceholder')}
            autoFocus
            disabled={busy}
            onChange={(e) => {
              setName(e.target.value)
              if (error) setError(null)
            }}
            data-testid="create-branch-name"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">{t('branchDialog.startPoint')}</span>
          <select
            className={inputClass()}
            value={startSelection}
            disabled={busy}
            onChange={(e) => {
              setStartSelection(e.target.value)
              if (error) setError(null)
            }}
            data-testid="create-branch-start"
          >
            <option value={HEAD_SENTINEL}>
              {tf('branchDialog.startHead', { ref: headLabel })}
            </option>
            {localBranches.length > 0 && (
              <optgroup label={t('left.branchesLocal')}>
                {localBranches.map((b) => (
                  <option key={b.fullName} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </optgroup>
            )}
            {remoteBranches.length > 0 && (
              <optgroup label={t('left.branchesRemote')}>
                {remoteBranches.map((b) => (
                  <option key={b.fullName} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </optgroup>
            )}
            {tags.length > 0 && (
              <optgroup label={t('left.tags')}>
                {tags.map((tag) => (
                  <option key={tag.fullName} value={tag.name}>
                    {tag.name}
                  </option>
                ))}
              </optgroup>
            )}
            <option value={CUSTOM_SENTINEL}>{t('branchDialog.startCustom')}</option>
          </select>
        </label>

        {startSelection === CUSTOM_SENTINEL && (
          <div className="space-y-1">
            <input
              className={`${inputClass()} font-mono text-xs`}
              value={customRef}
              placeholder={t('branchDialog.customRefPlaceholder')}
              disabled={busy}
              onChange={(e) => {
                setCustomRef(e.target.value)
                if (error) setError(null)
              }}
              data-testid="create-branch-custom-ref"
            />
            {matchedCommit && (
              <div className="truncate text-[11px] text-zinc-500" title={matchedCommit.subject}>
                <span className="font-mono text-zinc-400">{matchedCommit.shortOid}</span>{' '}
                {matchedCommit.subject}
              </div>
            )}
          </div>
        )}

        <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs text-zinc-300 select-none">
          <input
            type="checkbox"
            checked={shouldCheckout}
            disabled={busy}
            onChange={(e) => setShouldCheckout(e.target.checked)}
            className="h-3.5 w-3.5 accent-emerald-600"
            data-testid="create-branch-checkout"
          />
          <span>{t('branchDialog.checkout')}</span>
        </label>

        {error && <div className="text-xs text-rose-400">{error}</div>}
      </form>
    </Modal>
  )
}

type MergeStrategy = 'default' | 'no-ff' | 'ff-only'

export function MergeBranchDialog(): React.JSX.Element {
  const close = useApp((s) => s.closeMergeDialog)
  const refs = useApp((s) => s.refs)
  const status = useApp((s) => s.status)
  const merge = useApp((s) => s.merge)

  const currentBranch = status?.detached
    ? `${t('status.detached')} @ ${status.oid?.slice(0, 8) ?? '?'}`
    : (refs?.current ?? status?.head ?? 'HEAD')

  const branches = refs?.branches ?? []
  const currentRef = refs?.current
  const localCandidates = branches.filter((b) => !b.isRemote && b.name !== currentRef)
  const remoteCandidates = branches.filter((b) => b.isRemote)
  const tagCandidates = refs?.tags ?? []

  const defaultSource =
    localCandidates[0]?.name ?? remoteCandidates[0]?.name ?? tagCandidates[0]?.name ?? ''

  const [source, setSource] = useState(defaultSource)
  const [strategy, setStrategy] = useState<MergeStrategy>('default')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const hasCandidates =
    localCandidates.length > 0 || remoteCandidates.length > 0 || tagCandidates.length > 0
  const canSubmit = !busy && hasCandidates && Boolean(source)

  const submit = async (e?: React.FormEvent): Promise<void> => {
    e?.preventDefault()
    if (!canSubmit) return
    setBusy(true)
    setError(null)
    try {
      const ok = await merge(source, {
        noFF: strategy === 'no-ff' ? true : undefined,
        ffOnly: strategy === 'ff-only' ? true : undefined,
        message: strategy !== 'ff-only' && message.trim() ? message.trim() : undefined
      })
      if (ok) {
        close()
      } else {
        setError(useApp.getState().error ?? t('error.generic'))
      }
    } finally {
      setBusy(false)
    }
  }

  const strategies: Array<{
    id: MergeStrategy
    label: string
    desc: string
    testId: string
  }> = [
    {
      id: 'default',
      label: t('mergeDialog.strategyDefault'),
      desc: t('mergeDialog.strategyDefaultDesc'),
      testId: 'merge-strategy-default'
    },
    {
      id: 'no-ff',
      label: t('mergeDialog.strategyNoFF'),
      desc: t('mergeDialog.strategyNoFFDesc'),
      testId: 'merge-strategy-no-ff'
    },
    {
      id: 'ff-only',
      label: t('mergeDialog.strategyFFOnly'),
      desc: t('mergeDialog.strategyFFOnlyDesc'),
      testId: 'merge-strategy-ff-only'
    }
  ]

  return (
    <Modal
      title={t('mergeDialog.title')}
      onClose={busy ? () => {} : close}
      footer={
        <>
          <button className={btnGhost()} onClick={close} disabled={busy}>
            {t('common.cancel')}
          </button>
          <button
            className={btnPrimary()}
            disabled={!canSubmit}
            onClick={() => void submit()}
            data-testid="merge-branch-submit"
          >
            {busy ? t('mergeDialog.merging') : t('mergeDialog.submit')}
          </button>
        </>
      }
    >
      <form className="space-y-3 text-sm" onSubmit={(e) => void submit(e)}>
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <span>{t('mergeDialog.into')}:</span>
          <span className="max-w-[260px] truncate rounded bg-zinc-800 px-2 py-0.5 font-medium text-emerald-400">
            {currentBranch}
          </span>
        </div>

        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">{t('mergeDialog.source')}</span>
          {hasCandidates ? (
            <select
              className={inputClass()}
              value={source}
              disabled={busy}
              autoFocus
              onChange={(e) => {
                setSource(e.target.value)
                if (error) setError(null)
              }}
              data-testid="merge-branch-select"
            >
              {localCandidates.length > 0 && (
                <optgroup label={t('left.branchesLocal')}>
                  {localCandidates.map((b) => (
                    <option key={b.fullName} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {remoteCandidates.length > 0 && (
                <optgroup label={t('left.branchesRemote')}>
                  {remoteCandidates.map((b) => (
                    <option key={b.fullName} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {tagCandidates.length > 0 && (
                <optgroup label={t('left.tags')}>
                  {tagCandidates.map((tag) => (
                    <option key={tag.fullName} value={tag.name}>
                      {tag.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          ) : (
            <div className="rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-500">
              {t('mergeDialog.noCandidates')}
            </div>
          )}
        </label>

        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-xs text-zinc-400">{t('mergeDialog.strategy')}</legend>
          {strategies.map((opt) => (
            <label
              key={opt.id}
              className={`flex cursor-pointer items-start gap-2 rounded border px-2.5 py-2 text-xs transition ${
                strategy === opt.id
                  ? 'border-emerald-600/60 bg-emerald-950/30 text-zinc-100'
                  : 'border-zinc-800 bg-zinc-950/60 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              <input
                type="radio"
                name="merge-strategy"
                value={opt.id}
                checked={strategy === opt.id}
                disabled={busy}
                onChange={() => {
                  setStrategy(opt.id)
                  if (error) setError(null)
                }}
                className="mt-0.5 accent-emerald-600"
                data-testid={opt.testId}
              />
              <span className="flex flex-col">
                <span className="font-medium">{opt.label}</span>
                <span className="text-[11px] text-zinc-500">{opt.desc}</span>
              </span>
            </label>
          ))}
        </fieldset>

        {strategy !== 'ff-only' && (
          <label className="block">
            <span className="mb-1 block text-xs text-zinc-400">{t('mergeDialog.message')}</span>
            <input
              className={inputClass()}
              value={message}
              placeholder={t('mergeDialog.messagePlaceholder')}
              disabled={busy}
              onChange={(e) => setMessage(e.target.value)}
              data-testid="merge-commit-message"
            />
          </label>
        )}

        {error && <div className="text-xs text-rose-400">{error}</div>}
      </form>
    </Modal>
  )
}
