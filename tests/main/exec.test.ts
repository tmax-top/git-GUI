import { describe, expect, it } from 'vitest'
import { cleanGitStderr, describeSshFailure, withSshHint } from '../../src/main/git/exec'

describe('describeSshFailure', () => {
  it('maps host key verification failures to actionable guidance', () => {
    const stderr = [
      'Host key verification failed.',
      'fatal: Could not read from remote repository.'
    ].join('\n')
    expect(describeSshFailure(stderr)).toContain('ssh -T')
  })

  it('maps publickey rejections to key setup guidance', () => {
    expect(describeSshFailure('git@github.com: Permission denied (publickey).')).toContain(
      'ssh-add'
    )
  })

  it('maps missing identities', () => {
    expect(describeSshFailure('no such identity: /Users/x/.ssh/id_ed25519')).toContain('私钥')
  })

  it('returns null for unrelated failures', () => {
    expect(describeSshFailure('git clone failed (128): fatal: repository not found')).toBeNull()
    expect(describeSshFailure('')).toBeNull()
  })
})

describe('withSshHint', () => {
  it('appends the hint on its own line', () => {
    const msg = withSshHint(
      'git clone failed (128): Host key verification failed.',
      'Host key verification failed.'
    )
    const lines = msg.split('\n')
    expect(lines[0]).toBe('git clone failed (128): Host key verification failed.')
    expect(lines[1]).toContain('ssh -T')
  })

  it('leaves the message untouched without an SSH failure', () => {
    expect(withSshHint('boom', 'fatal: not a git repository')).toBe('boom')
  })
})

describe('cleanGitStderr', () => {
  it('strips the OpenSSH post-quantum advisory banner', () => {
    const stderr = [
      '** WARNING: connection is not using a post-quantum key exchange algorithm',
      '** This session may be vulnerable to "store now, decrypt later" attacks',
      '** The server may need to be upgraded. See https://openssh.com/pq.html',
      'remote: TF200016: project does not exist'
    ].join('\n')
    expect(cleanGitStderr(stderr)).toBe('remote: TF200016: project does not exist')
  })
})
