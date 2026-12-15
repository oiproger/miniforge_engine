import type { Asset } from '../../../packages/project-schema/src'

/**
 * Resolve a console line to a script asset that should open on click.
 * Recognizes module-load failures ("Cannot load game module <id>") and any
 * script asset whose id or file name appears in an error line.
 */
export function findScriptRefInLine(line: string, scripts: Asset[]): Asset | null {
  if (!line || !scripts.length) return null
  const moduleMatch = line.match(/Cannot load game module\s+([^\s'":]+)/)
  if (moduleMatch) {
    const byId = scripts.find((a) => a.id === moduleMatch[1])
    if (byId) return byId
  }
  const lower = line.toLowerCase()
  const isError = /(\[error\])|game script|script\.error|failed to start/i.test(line)
  if (!isError) return null
  for (const a of scripts) {
    if (a.id && line.includes(a.id)) return a
    const name = a.name?.toLowerCase()
    if (name && name.length > 3 && lower.includes(name)) return a
  }
  return null
}
