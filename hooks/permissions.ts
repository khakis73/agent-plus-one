import type { UI } from './ui'

function record(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every(key => keys.includes(key))
}

function absolute(path: unknown): path is string {
  return typeof path === 'string' && /^(?:\/|[a-zA-Z]:[\\/])/.test(path) &&
    !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(path)
}

// Only display and grant profiles whose entire scope can be explained.
// Codex can send legacy read/write arrays, structured entries, or both.
export function permissionDetails(ui: UI, profile: unknown): string | undefined {
  if (!record(profile, ['network', 'fileSystem'])) return
  const { network, fileSystem } = profile
  const lines = new Set<string>()
  if (network != null) {
    if (!record(network, ['enabled'])) return
    if (network.enabled === true) lines.add(ui.internet)
    else if (network.enabled != null && network.enabled !== false) return
  }
  if (fileSystem != null) {
    if (!record(fileSystem, ['read', 'write', 'entries', 'globScanMaxDepth'])) return
    if (fileSystem.globScanMaxDepth != null) return
    for (const mode of ['read', 'write'] as const) {
      const paths = fileSystem[mode] ?? []
      if (!Array.isArray(paths)) return
      for (const path of paths) {
        if (!absolute(path)) return
        lines.add(`${ui[mode]}: ${path}`)
      }
    }
    const entries = fileSystem.entries ?? []
    if (!Array.isArray(entries)) return
    for (const entry of entries) {
      if (!record(entry, ['access', 'path'])) return
      const { access, path } = entry
      if (access !== 'read' && access !== 'write') return
      if (!record(path, ['type', 'path']) || path.type !== 'path' || !absolute(path.path)) return
      lines.add(`${ui[access]}: ${path.path}`)
    }
  }
  if (lines.size) return [...lines].join('\n')
}
