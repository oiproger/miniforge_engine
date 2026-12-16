import { MINIFORGE_ENGINE_VERSION, migrateProjectToV4, type Project } from '../../../project-schema/src'
import { computeIntegrityHash } from '../hub'
import { getBuiltinContentPacks, instantiateCurriculumLab, listCurriculumBlueprints } from './catalog'
import type { EduContentPack, EduPackLabMeta, EduSubject, SchoolGrade } from './types'

export * from './types'
export { getBuiltinContentPacks, instantiateCurriculumLab, listCurriculumBlueprints }

export function filterCurriculumLabs(
  packs: EduContentPack[],
  filter?: { subject?: EduSubject | 'all'; grade?: SchoolGrade | 'all'; query?: string },
): Array<{ pack: EduContentPack; lab: EduPackLabMeta }> {
  const q = (filter?.query || '').trim().toLowerCase()
  const out: Array<{ pack: EduContentPack; lab: EduPackLabMeta }> = []
  for (const pack of packs) {
    for (const lab of pack.labs) {
      if (filter?.subject && filter.subject !== 'all' && lab.subject !== filter.subject) continue
      if (filter?.grade && filter.grade !== 'all' && !lab.grades.includes(filter.grade)) continue
      if (q) {
        const hay = `${lab.title} ${lab.topic} ${lab.summary} ${lab.tags.join(' ')} ${lab.formulas.join(' ')}`.toLowerCase()
        if (!hay.includes(q)) continue
      }
      out.push({ pack, lab })
    }
  }
  return out
}

/**
 * Exports a self-contained portable Educational Content Pack (.mfpack.json)
 * embedding full runnable 3D project templates for every lab in the pack + integrity checksum.
 */
export function exportContentPackBundle(pack: EduContentPack): EduContentPack {
  const hydratedLabs: EduPackLabMeta[] = pack.labs.map((lab) => {
    const tpl = lab.projectTemplate
      ? migrateProjectToV4(JSON.parse(JSON.stringify(lab.projectTemplate)) as Project)
      : instantiateCurriculumLab(lab.id) || undefined
    return {
      ...lab,
      ...(tpl ? { projectTemplate: tpl } : {}),
    }
  })

  const core = {
    format: 'miniforge-edu-pack' as const,
    formatVersion: 1 as const,
    id: pack.id,
    title: pack.title,
    subject: pack.subject,
    grades: [...pack.grades],
    language: pack.language,
    version: pack.version,
    author: pack.author,
    description: pack.description,
    ...(pack.curriculumStandard ? { curriculumStandard: pack.curriculumStandard } : {}),
    exportedAt: new Date().toISOString(),
    engineVersion: MINIFORGE_ENGINE_VERSION,
    labs: hydratedLabs,
  }
  return {
    ...core,
    checksum: computeIntegrityHash(core),
  }
}

export function verifyContentPackBundle(pack: EduContentPack): boolean {
  if (!pack || pack.format !== 'miniforge-edu-pack' || pack.formatVersion !== 1 || !Array.isArray(pack.labs)) {
    return false
  }
  const { checksum, ...core } = pack
  return computeIntegrityHash(core) === checksum
}

export function importContentPackBundle(raw: string | EduContentPack): {
  ok: boolean
  checksumMatch: boolean
  error?: string
  pack?: EduContentPack
} {
  let parsed: EduContentPack
  try {
    parsed = typeof raw === 'string' ? (JSON.parse(raw) as EduContentPack) : (JSON.parse(JSON.stringify(raw)) as EduContentPack)
  } catch {
    return { ok: false, checksumMatch: false, error: 'Invalid JSON in educational content pack.' }
  }
  if (!parsed || parsed.format !== 'miniforge-edu-pack' || parsed.formatVersion !== 1 || !Array.isArray(parsed.labs)) {
    return { ok: false, checksumMatch: false, error: 'Not a valid Miniforge Educational Content Pack (.mfpack.json).' }
  }
  const checksumMatch = verifyContentPackBundle(parsed)
  return { ok: true, checksumMatch, pack: parsed }
}

export function openLabFromPack(lab: EduPackLabMeta): Project | null {
  if (lab.projectTemplate) {
    return migrateProjectToV4(JSON.parse(JSON.stringify(lab.projectTemplate)) as Project)
  }
  return instantiateCurriculumLab(lab.id)
}
