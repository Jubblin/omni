// Copyright (c) 2026 Sidero Labs, Inc.
//
// Use of this software is governed by the Business Source License
// included in the LICENSE file.

const MAX_FILE_SIZE_BYTES = 1_000_000

export type GitHubFetchErrorKind =
  'not-found' | 'invalid-token' | 'rate-limited' | 'is-directory' | 'too-large' | 'network'

export class GitHubFetchError extends Error {
  kind: GitHubFetchErrorKind

  constructor(kind: GitHubFetchErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}

export interface GitHubFile {
  content: string
  sha: string
}

// GitHub returns 404 (not 403) for a private repo/path the caller can't see, to avoid
// confirming the resource exists — so "not found" and "no access" are indistinguishable
// by status code alone.
// See https://docs.github.com/en/rest/using-the-rest-api/troubleshooting-the-rest-api
export async function fetchGitHubFile(
  repo: string,
  path: string,
  pat?: string,
): Promise<GitHubFile> {
  const encodedPath = path.split('/').filter(Boolean).map(encodeURIComponent).join('/')
  const url = `https://api.github.com/repos/${repo}/contents/${encodedPath}`

  let res: Response

  try {
    res = await fetch(url, {
      headers: {
        Accept: 'application/vnd.github+json',
        ...(pat ? { Authorization: `Bearer ${pat}` } : {}),
      },
    })
  } catch {
    throw new GitHubFetchError('network', "Couldn't reach GitHub. Check your connection.")
  }

  if (res.status === 401) {
    throw new GitHubFetchError('invalid-token', 'Invalid or expired token.')
  }

  if (res.status === 404) {
    throw new GitHubFetchError(
      'not-found',
      pat
        ? 'File not found at this path.'
        : 'File not found at this path — or this may be a private repo. Add a token if you have access.',
    )
  }

  if (res.status === 403) {
    throw new GitHubFetchError(
      'rate-limited',
      `GitHub rate limit hit, retry in ${rateLimitRetryMinutes(res)}m.`,
    )
  }

  if (!res.ok) {
    throw new GitHubFetchError('network', "Couldn't reach GitHub. Check your connection.")
  }

  const body = await res.json()

  if (Array.isArray(body)) {
    throw new GitHubFetchError('is-directory', 'This is a folder, not a file.')
  }

  if (
    body.encoding !== 'base64' ||
    typeof body.content !== 'string' ||
    body.size > MAX_FILE_SIZE_BYTES
  ) {
    throw new GitHubFetchError('too-large', 'File is too large or not text.')
  }

  let content: string

  try {
    content = decodeBase64Utf8(body.content)
  } catch {
    throw new GitHubFetchError('too-large', 'File is too large or not text.')
  }

  return { content, sha: body.sha }
}

function rateLimitRetryMinutes(res: Response): number {
  const retryAfter = res.headers.get('Retry-After')
  if (retryAfter) {
    return Math.max(1, Math.ceil(Number(retryAfter) / 60))
  }

  const reset = res.headers.get('X-RateLimit-Reset')
  if (reset) {
    return Math.max(1, Math.ceil((Number(reset) * 1000 - Date.now()) / 60_000))
  }

  return 1
}

function decodeBase64Utf8(base64: string): string {
  const binary = atob(base64.replace(/\n/g, ''))
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}

const REMEMBERED_REPO_KEY = 'omni.configPatchGitHubImport.repo'
const SESSION_PAT_KEY = 'omni.configPatchGitHubImport.pat'

export function getRememberedRepo(): string {
  try {
    return localStorage.getItem(REMEMBERED_REPO_KEY) ?? ''
  } catch {
    return ''
  }
}

export function setRememberedRepo(repo: string) {
  try {
    if (repo) {
      localStorage.setItem(REMEMBERED_REPO_KEY, repo)
    } else {
      localStorage.removeItem(REMEMBERED_REPO_KEY)
    }
  } catch {
    // localStorage unavailable (private browsing, quota) — remembering the repo is a
    // convenience, not a requirement, so fail silently.
  }
}

// Session-scoped only (cleared on tab close), never sent to Omni's own backend —
// matches the omni-headlamp-plugin's existing precedent for the same credential class.
export function getSessionPat(): string {
  try {
    return sessionStorage.getItem(SESSION_PAT_KEY) ?? ''
  } catch {
    return ''
  }
}

export function setSessionPat(pat: string) {
  try {
    if (pat) {
      sessionStorage.setItem(SESSION_PAT_KEY, pat)
    } else {
      sessionStorage.removeItem(SESSION_PAT_KEY)
    }
  } catch {
    // sessionStorage unavailable — PAT just won't be remembered for this tab.
  }
}
