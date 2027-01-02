import type { EngineInterface } from 'claude-code'

/** 依頼前の状態。dirtyは、コミットとの差があるファイルとその内容の目印。 */
export type Snapshot = { cwd: string; root: string; prefix: string; head: string; dirty: Map<string, string> }

/**
 * Codexがシェルで変えたファイルは通知されないので、Gitの状態を前後で比べる。
 * Gitの管理外など、比べられない場合はundefinedを返す。
 */
export async function takeSnapshot($: EngineInterface, cwd: string): Promise<Snapshot | undefined> {
  try {
    const [root = '', prefix = ''] = (await git($, cwd, ['rev-parse', '--show-toplevel', '--show-prefix'])).split('\n')
    if (!root) return undefined
    const [head, paths] = await Promise.all([readHead($, cwd), listDirty($, cwd)])
    return { cwd, root, prefix, head, dirty: await fingerprint($, root, paths) }
  } catch {
    return undefined
  }
}

/** 依頼前から差があったファイルは、内容が変わったものだけを数える。人が先に加えた変更をCodexの編集と取り違えないため。 */
export async function changedSince($: EngineInterface, { cwd, root, prefix, head, dirty }: Snapshot): Promise<string[] | undefined> {
  try {
    const [newHead, paths] = await Promise.all([readHead($, cwd), listDirty($, cwd)])
    const committed = head && newHead && head !== newHead ? split(await git($, cwd, ['diff', '--name-only', '--no-renames', '-z', head, newHead])) : []
    const now = await fingerprint($, root, [...dirty.keys()])
    const changed = [
      ...[...paths, ...committed].filter(path => !dirty.has(path)),
      ...[...dirty].filter(([path, mark]) => now.get(path) !== mark).map(([path]) => path),
    ]
    // rootはシンボリックリンクを解決した後のパスなので、作業場所の中はcwdから組み立て直す。
    return [...new Set(changed)].sort().map(path => (path.startsWith(prefix) ? `${cwd}/${path.slice(prefix.length)}` : `${root}/${path}`))
  } catch {
    return undefined
  }
}

/** 今のブランチ名。Gitの管理外ならundefined。 */
export async function readBranch($: EngineInterface, cwd: string): Promise<string | undefined> {
  try {
    const { exitCode, stdout } = await $.process.run(['git', '-C', cwd, 'symbolic-ref', '--short', '-q', 'HEAD'])
    // ブランチを使わずにコミットを直接開いているときは1で終わる。
    return exitCode === 1 ? 'detached HEAD' : exitCode === 0 ? stdout.trim() || undefined : undefined
  } catch {
    return undefined
  }
}

async function git($: EngineInterface, cwd: string, args: string[]): Promise<string> {
  const { exitCode, stdout, isStdoutTruncated } = await $.process.run(['git', '--no-optional-locks', '-C', cwd, ...args])
  if (exitCode !== 0 || isStdoutTruncated) throw new Error('git failed')
  return stdout
}

/** まだコミットがなければ空文字。 */
async function readHead($: EngineInterface, cwd: string): Promise<string> {
  const { stdout } = await $.process.run(['git', '-C', cwd, 'rev-parse', '--verify', '--quiet', 'HEAD'])
  return stdout.trim()
}

async function listDirty($: EngineInterface, cwd: string): Promise<string[]> {
  const entries = split(await git($, cwd, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames']))
  return entries.map(entry => entry.slice(3))
}

/** 消えたファイルの目印は空のままにする。 */
async function fingerprint($: EngineInterface, root: string, paths: string[]): Promise<Map<string, string>> {
  const marks = new Map(paths.map(path => [path, '']))
  for (let start = 0; start < paths.length; start += 500) {
    const { stdout } = await $.process.run(['cksum', ...paths.slice(start, start + 500).map(path => `${root}/${path}`)])
    for (const line of stdout.split('\n')) {
      const [, mark, path] = /^(\d+ \d+) (.*)$/.exec(line) ?? []
      if (mark && path) marks.set(path.slice(root.length + 1), mark)
    }
  }
  return marks
}

function split(text: string): string[] {
  return text.split('\0').filter(Boolean)
}
