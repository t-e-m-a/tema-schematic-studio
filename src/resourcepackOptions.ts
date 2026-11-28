import { unzipSync, zipSync } from 'fflate'

interface OptionGroup { [key: string]: OptionValue }
type OptionValue = boolean | string | number | OptionGroup
type ToggleRule = { condition?: string; conditions?: string; fallback?: string; fallbacks?: string[]; expansions?: Record<string, string> }

function parseRpo(raw: string): ToggleRule | null {
  try { return JSON.parse(raw) as ToggleRule } catch { /* Resource Pack Options accepts JSON5-style keys and trailing commas. */ }
  try {
    const normalized = raw
      .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":')
      .replace(/,\s*([}\]])/g, '$1')
    return JSON.parse(normalized) as ToggleRule
  } catch { return null }
}

function optionMatches(path: string, options: OptionGroup): boolean {
  const parts = path.trim().split('.').filter(Boolean)
  if (!parts.length) return false
  let value: OptionValue | undefined = options
  for (const part of parts) {
    if (value && typeof value === 'object' && Object.hasOwn(value, part)) value = value[part]
    else if ((typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') && String(value) === part) return true
    else return false
  }
  return value === true
}

function evaluateCondition(expression: string, options: OptionGroup): boolean {
  const tokens = expression.match(/[A-Za-z0-9_:.\-]+|[!&|()]/g) ?? []
  let cursor = 0
  const atom = (): boolean => {
    if (tokens[cursor] === '!') { cursor++; return !atom() }
    if (tokens[cursor] === '(') {
      cursor++
      const value = disjunction()
      if (tokens[cursor] === ')') cursor++
      return value
    }
    const token = tokens[cursor++] ?? ''
    if (token === 'true') return true
    if (token === 'false' || !token) return false
    return optionMatches(token, options)
  }
  const conjunction = (): boolean => {
    let value = atom()
    while (tokens[cursor] === '&') { cursor++; const next = atom(); value = value && next }
    return value
  }
  const disjunction = (): boolean => {
    let value = conjunction()
    while (tokens[cursor] === '|') { cursor++; const next = conjunction(); value = value || next }
    return value
  }
  const result = disjunction()
  return cursor === tokens.length && result
}

/** Applies the supplied Respackopts configuration to a pack's `.rpo` sidecars. */
export function applyResourcePackOptions(pack: ArrayBuffer, options: OptionGroup): ArrayBuffer {
  const input = unzipSync(new Uint8Array(pack))
  const parsed = new Map<string, ToggleRule | null>()
  for (const [path, bytes] of Object.entries(input)) {
    if (path.endsWith('.rpo')) parsed.set(path.slice(0, -4), parseRpo(new TextDecoder().decode(bytes)))
  }

  const resolve = (path: string, seen = new Set<string>()): Uint8Array | undefined => {
    if (seen.has(path)) return undefined
    const bytes = input[path]
    if (!bytes) return undefined
    const rule = parsed.get(path)
    if (!rule) return path.includes('/lang_rpo/') ? undefined : bytes
    const condition = rule.condition ?? rule.conditions
    if (!condition || evaluateCondition(condition, options)) return bytes
    const fallbacks = rule.fallbacks ?? (rule.fallback ? [rule.fallback] : [])
    const nextSeen = new Set(seen).add(path)
    for (const fallback of fallbacks) {
      const selected = resolve(fallback, nextSeen)
      if (selected) return selected
    }
    return undefined
  }

  const output: Record<string, Uint8Array> = {}
  for (const path of Object.keys(input)) {
    if (path.endsWith('.rpo') || path.includes('/lang_rpo/')) continue
    const selected = resolve(path)
    if (selected) output[path] = selected
  }
  const zipped = zipSync(output, { level: 0 })
  return zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength) as ArrayBuffer
}

/** Removes TEMA's custom font assets so they cannot replace the vanilla UI fonts. */
export function removeTemaFonts(pack: ArrayBuffer): ArrayBuffer {
  const input = unzipSync(new Uint8Array(pack))
  const output: Record<string, Uint8Array> = {}
  for (const [path, bytes] of Object.entries(input)) {
    if (/^assets\/(?:minecraft\/font|caxton\/textures\/font)\//i.test(path)) continue
    output[path] = bytes
  }
  const zipped = zipSync(output, { level: 0 })
  return zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength) as ArrayBuffer
}
