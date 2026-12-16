import type { EduDifficulty, Project } from '../../../project-schema/src'

export type EduSubject = 'physics' | 'chemistry' | 'stem'
export type SchoolGrade = 7 | 8 | 9 | 10 | 11

export interface EduPackLabMeta {
  id: string
  title: string
  subject: EduSubject
  grades: SchoolGrade[]
  difficulty: EduDifficulty
  durationMin: number
  topic: string
  summary: string
  formulas: string[]
  learningObjectives: string[]
  safetyNotes?: string
  tags: string[]
  /** Embedded serialized project template (present in exported .mfpack.json bundles or custom packs). */
  projectTemplate?: Project
}

export interface EduContentPack {
  format: 'miniforge-edu-pack'
  formatVersion: 1
  id: string
  title: string
  subject: EduSubject
  grades: SchoolGrade[]
  language: 'ru' | 'en'
  version: string
  author: string
  description: string
  curriculumStandard?: string
  exportedAt: string
  engineVersion: string
  labs: EduPackLabMeta[]
  checksum: string
}
