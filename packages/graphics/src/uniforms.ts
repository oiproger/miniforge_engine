export const BUILTIN_SHADER_UNIFORMS = new Set([
  "iTime", "iResolution", "cameraPos", "cameraDir", "viewProj",
  "lightDir", "lightColor", "ambientFog", "ambientGround", "fogColor",
  "shadowParams", "fogFade", "materialParams", "emissiveTint",
  "skyTop", "skyHorizon", "skyBottom", "gelAxes", "premultipliedTexture",
  "tex", "normalTex", "emissiveTex", "gelTex", "envMap", "envParams", "shadowMap",
  "mfShadowCount", "mfShadowSlots", "mfShadowMatrices", "mfShadowParameters", "mfGelAxes", "mfGelEnabled",
  "mfShadow0", "mfShadow1", "mfShadow2", "mfShadow3", "mfGel0", "mfGel1", "mfGel2", "mfGel3",
])

function parseHexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, "")
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255
    const g = parseInt(clean[1] + clean[1], 16) / 255
    const b = parseInt(clean[2] + clean[2], 16) / 255
    return Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b) ? [r, g, b] : null
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255
    const g = parseInt(clean.slice(2, 4), 16) / 255
    const b = parseInt(clean.slice(4, 6), 16) / 255
    return Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b) ? [r, g, b] : null
  }
  return null
}

export function normalizeUniformValue(type: string | undefined, raw: any): any {
  if (type === "bool") return typeof raw === "string" ? /^(true|1)$/i.test(raw.trim()) : Boolean(raw)
  if (type === "float") return Number(raw) || 0
  if (typeof raw === "string" && (type === "vec3" || type === "vec4")) {
    const rgb = parseHexToRgb(raw)
    if (rgb) return type === "vec4" ? [rgb[0], rgb[1], rgb[2], 1] : rgb
  }
  if (type === "vec2") {
    if (Array.isArray(raw)) return [Number(raw[0]) || 0, Number(raw[1]) || 0]
    return [Number(raw?.x) || 0, Number(raw?.y) || 0]
  }
  if (type === "vec3") {
    if (Array.isArray(raw)) return [Number(raw[0]) || 0, Number(raw[1]) || 0, Number(raw[2]) || 0]
    return [Number(raw?.x ?? raw?.r) || 0, Number(raw?.y ?? raw?.g) || 0, Number(raw?.z ?? raw?.b) || 0]
  }
  if (type === "vec4") {
    if (Array.isArray(raw)) return [Number(raw[0]) || 0, Number(raw[1]) || 0, Number(raw[2]) || 0, raw[3] === undefined ? 1 : Number(raw[3]) || 0]
    return [Number(raw?.x ?? raw?.r) || 0, Number(raw?.y ?? raw?.g) || 0, Number(raw?.z ?? raw?.b) || 0, raw?.w ?? raw?.a ?? 1]
  }
  return raw
}

export type UniformType = 'bool' | 'float' | 'vec2' | 'vec3' | 'vec4'

export function uniformDefault(type: UniformType) {
  switch (type) {
    case 'float': return 1
    case 'bool': return false
    case 'vec2': return [0, 0]
    case 'vec3': return '#38bdf8'
    case 'vec4': return [1, 1, 1, 1]
  }
}

// LittleJS injects these declarations in both stages. Preserve comments and line
// numbers for driver diagnostics, including multiple declarations on one line.
export function collectUniforms(source: string, types: Map<string, UniformType>): string {
  return source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|\buniform\s+(float|bool|vec2|vec3|vec4)\s+([A-Za-z_]\w*)\s*;/g,
    (match, type: UniformType | undefined, name: string) => {
      if (!type || BUILTIN_SHADER_UNIFORMS.has(name)) return match
      types.set(name, type)
      return match.replace(/[^\n]/g, ' ')
    })
}
