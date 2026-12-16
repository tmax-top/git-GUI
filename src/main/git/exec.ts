import { spawn } from 'node:child_process'

export interface GitExecOptions {
  cwd: string
  args: string[]
  signal?: AbortSignal
  timeoutMs?: number
  stdin?: string
  onStderr?: (chunk: string) => void
  env?: Record<string, string>
  /** Collect stdout as raw bytes (binary-safe). `stdout` stays empty. */
  binary?: boolean
}

export interface GitExecResult {
  stdout: string
  /** Populated only when `binary: true`. */
  stdoutBuf?: Buffer
  stderr: string
  code: number
}

/**
 * Strips non-fatal informational warning banners emitted by OpenSSH / Git
 * such as the OpenSSH 9.8+ post-quantum key exchange advisory banner.
 */
export function cleanGitStderr(stderr: string): string {
  if (!stderr) return ''
  return stderr
    .split('\n')
    .filter((line) => {
      const trimmed = line.trim()
      if (
        trimmed.startsWith(
          '** WARNING: connection is not using a post-quantum key exchange algorithm'
        )
      )
        return false
      if (
        trimmed.startsWith(
          '** This session may be vulnerable to "store now, decrypt later" attacks'
        )
      )
        return false
      if (
        trimmed.startsWith('** The server may need to be upgraded. See https://openssh.com/pq.html')
      )
        return false
      return true
    })
    .join('\n')
    .trim()
}

export class GitExecError extends Error {
  constructor(
    public readonly result: GitExecResult,
    public readonly args: string[]
  ) {
    const cleaned = cleanGitStderr(result.stderr)
    super(
      withSshHint(
        `git ${args.join(' ')} exited with code ${result.code}: ${cleaned || result.stdout.trim()}`,
        result.stderr
      )
    )
    this.name = 'GitExecError'
  }
}

/**
 * Actionable hints for the SSH failure modes a GUI user cannot otherwise
 * diagnose: the app has no tty, so git/ssh can only report the raw failure.
 */
const SSH_FAILURE_HINTS: Array<[RegExp, string]> = [
  [
    /Host key verification failed/i,
    'SSH 主机指纹未受信任：先在终端执行一次 `ssh -T git@<host>` 接受指纹，再重试。'
  ],
  [
    /Permission denied \(publickey/i,
    'SSH 公钥认证失败：确认公钥已添加到代码托管平台，且私钥已加载（`ssh-add ~/.ssh/id_rsa`）。'
  ],
  [/no such identity/i, 'SSH 私钥不存在：检查 ~/.ssh/config 或 GIT_SSH_COMMAND 指定的密钥路径。'],
  [
    /Could not resolve hostname|Connection timed out|Connection refused|Network is unreachable/i,
    'SSH 无法连接主机：检查网络、代理设置与主机名是否正确。'
  ]
]

/** Return an actionable hint for a failed SSH command, or null if none applies. */
export function describeSshFailure(stderr: string): string | null {
  if (!stderr) return null
  for (const [pattern, hint] of SSH_FAILURE_HINTS) {
    if (pattern.test(stderr)) return hint
  }
  return null
}

/** Append an actionable SSH hint to an error message when one applies. */
export function withSshHint(message: string, stderr: string): string {
  const hint = describeSshFailure(stderr)
  return hint ? `${message}\n${hint}` : message
}

export function gitBin(): string {
  return process.env.GIT_GUI_GIT_PATH || 'git'
}

/**
 * Environment for every git invocation.
 *
 * `GIT_TERMINAL_PROMPT=0` keeps HTTPS from blocking on a credential prompt, and
 * SSH runs with `BatchMode=yes` for the same reason: the GUI has no tty, so an
 * ssh prompt (passphrase, host key) would hang the operation instead of failing
 * with something the user can act on. An explicit `GIT_SSH_COMMAND`/`GIT_SSH`
 * from the user's environment always wins.
 */
function gitEnv(extra?: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...extra,
    LC_ALL: 'C',
    LANG: 'C',
    LANGUAGE: 'C',
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_PAGER: 'cat',
    PAGER: 'cat'
  }
  if (!env['GIT_SSH_COMMAND'] && !env['GIT_SSH']) {
    env['GIT_SSH_COMMAND'] = 'ssh -o BatchMode=yes'
  }
  return env
}

export interface ActiveProfileConfig {
  name?: string
  email?: string
  signingKey?: string
}

let activeProfileConfig: ActiveProfileConfig | null = null

export function setActiveProfileConfig(cfg: ActiveProfileConfig | null): void {
  activeProfileConfig = cfg
}

export function getActiveProfileConfig(): ActiveProfileConfig | null {
  return activeProfileConfig
}

export function execGit(opts: GitExecOptions): Promise<GitExecResult> {
  return new Promise((resolve, reject) => {
    const profileArgs: string[] = []
    if (activeProfileConfig) {
      if (activeProfileConfig.name) profileArgs.push('-c', `user.name=${activeProfileConfig.name}`)
      if (activeProfileConfig.email)
        profileArgs.push('-c', `user.email=${activeProfileConfig.email}`)
      if (activeProfileConfig.signingKey)
        profileArgs.push('-c', `user.signingkey=${activeProfileConfig.signingKey}`)
    }

    const child = spawn(gitBin(), ['-c', 'core.quotepath=false', ...profileArgs, ...opts.args], {
      cwd: opts.cwd,
      windowsHide: true,
      env: gitEnv(opts.env),
      stdio: ['pipe', 'pipe', 'pipe']
    })

    let stdout = ''
    let stderr = ''
    const stdoutChunks: Buffer[] = []
    let settled = false

    const kill = (): void => {
      if (!child.killed) child.kill('SIGTERM')
    }

    const timer =
      opts.timeoutMs != null
        ? setTimeout(() => {
            kill()
          }, opts.timeoutMs)
        : undefined

    const onAbort = (): void => kill()
    opts.signal?.addEventListener('abort', onAbort, { once: true })

    const cleanup = (): void => {
      if (timer) clearTimeout(timer)
      opts.signal?.removeEventListener('abort', onAbort)
    }

    if (opts.binary) {
      child.stdout.on('data', (d: Buffer) => {
        stdoutChunks.push(d)
      })
    } else {
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (d: string) => {
        stdout += d
      })
    }
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (d: string) => {
      stderr += d
      opts.onStderr?.(d)
    })

    child.on('error', (err) => {
      if (settled) return
      settled = true
      cleanup()
      reject(err)
    })

    child.on('close', (code) => {
      if (settled) return
      settled = true
      cleanup()
      resolve({
        stdout,
        stdoutBuf: opts.binary ? Buffer.concat(stdoutChunks) : undefined,
        stderr,
        code: code ?? -1
      })
    })

    if (opts.stdin != null) {
      child.stdin.end(opts.stdin)
    } else {
      child.stdin.end()
    }
  })
}

export async function execGitOrThrow(opts: GitExecOptions): Promise<GitExecResult> {
  const result = await execGit(opts)
  if (result.code !== 0) {
    throw new GitExecError(result, opts.args)
  }
  return result
}
