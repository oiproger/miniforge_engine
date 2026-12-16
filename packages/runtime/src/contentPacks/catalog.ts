import {
  MINIFORGE_ENGINE_VERSION,
  makeProject,
  migrateProjectToV4,
  type EduAssignment,
  type Entity,
  type Project,
  type Vec3,
} from '../../../project-schema/src'
import { computeIntegrityHash } from '../hub'
import type { LabPresetId } from '../lab'
import type { EduContentPack, EduPackLabMeta } from './types'

interface LabScenePart {
  id: string
  name: string
  shape: 'box' | 'cylinder' | 'sphere' | 'plane' | 'cone'
  pos: Vec3
  rot?: Vec3
  scale: Vec3
  color: string
  roughness?: number
  metallic?: number
  grabbable?: boolean
  sensor?: {
    sensorType: 'position' | 'velocity' | 'angle' | 'energy' | 'voltage' | 'temperature' | 'custom'
    channelId: string
    label: string
    unit: string
  }
}

interface LabBlueprintSpec {
  meta: EduPackLabMeta
  labPreset: LabPresetId
  labParams: Record<string, number>
  sensorChannel: string
  parts: LabScenePart[]
  assignment: EduAssignment
}

function makePartEntity(part: LabScenePart): Entity {
  const components: Entity['components'] = [
    {
      type: 'mesh',
      geometry: part.shape,
      color: part.color,
      roughness: part.roughness ?? 0.55,
      metallic: part.metallic ?? 0.1,
    },
  ]
  if (part.grabbable) {
    components.push({ type: 'xrGrabbable', enabled: true, throwScale: 1.0 })
  }
  if (part.sensor) {
    components.push({
      type: 'labSensor',
      enabled: true,
      sensorType: part.sensor.sensorType,
      channel: part.sensor.channelId,
      label: part.sensor.label,
      unit: part.sensor.unit,
      axis: 'y',
    })
  }
  return {
    id: part.id,
    name: part.name,
    parent: null,
    active: true,
    transform: {
      position: part.pos,
      rotation: part.rot ?? [0, 0, 0],
      scale: part.scale,
    },
    components,
    properties: {},
  }
}

function buildLabHtmlPanel(meta: EduPackLabMeta): string {
  const formulasHtml = meta.formulas
    .map((f) => `<div style="padding:4px 8px;background:#0f172a;border:1px solid #334155;border-radius:6px;font-family:monospace;font-size:13px;color:#38bdf8">${f}</div>`)
    .join('')
  const objHtml = meta.learningObjectives
    .map((o) => `<li style="margin:3px 0">${o}</li>`)
    .join('')
  return `<!doctype html>
<html>
<body style="margin:0;padding:14px;background:#0b1220;color:#e2e8f0;font-family:system-ui,sans-serif;border:2px solid #0ea5e9;border-radius:10px;">
  <div style="font-size:11px;color:#38bdf8;text-transform:uppercase;letter-spacing:0.06em">${meta.subject.toUpperCase()} · ${meta.grades.join('–')} класс</div>
  <h2 style="margin:4px 0 6px;font-size:16px;color:#f8fafc">${meta.title}</h2>
  <p style="margin:0 0 10px;font-size:12px;color:#cbd5e1">${meta.summary}</p>
  <div style="display:flex;flex-direction:column;gap:4px;margin-bottom:10px">${formulasHtml}</div>
  <ul style="margin:0 0 10px;padding-left:18px;font-size:11px;color:#94a3b8">${objHtml}</ul>
  ${meta.safetyNotes ? `<div style="font-size:11px;color:#fbbf24;background:rgba(251,191,36,0.1);padding:6px 8px;border-radius:6px">⚠ ${meta.safetyNotes}</div>` : ''}
</body>
</html>`
}

function buildCurriculumProject(spec: LabBlueprintSpec): Project {
  const project = migrateProjectToV4(makeProject(spec.meta.title))
  project.settings.language = 'ru'
  project.settings.editorMode = spec.meta.difficulty === 'beginner' ? 'beginner' : 'advanced'
  project.settings.xr = {
    ...(project.settings.xr || {}),
    enabled: true,
    allowDesktopEmulator: true,
  }
  project.settings.lab = {
    ...(project.settings.lab || {}),
    enabled: true,
    experimentTitle: spec.meta.title,
    activePreset: spec.labPreset,
    autoRecord: true,
    autoRecordOnPlay: true,
    showOverlay: true,
    showOscilloscopeInPlay: true,
    parameters: { ...spec.labParams },
  }
  project.settings.education = {
    enabled: true,
    showOverlayInPlay: true,
    studentName: '',
    activeAssignmentId: spec.assignment.id,
    assignments: [spec.assignment],
  }

  const htmlAssetId = `asset-hud-${spec.meta.id}`
  project.assets.push({
    id: htmlAssetId,
    name: `${spec.meta.id}-board.html`,
    type: 'html',
    data: buildLabHtmlPanel(spec.meta),
    properties: {},
  })

  const scene = project.scenes[0]
  scene.name = spec.meta.title
  scene.entities = [
    {
      id: 'lab-camera',
      name: 'Lab Camera',
      parent: null,
      active: true,
      transform: { position: [0, 2.0, 4.4], rotation: [-12, 0, 0], scale: [1, 1, 1] },
      components: [{ type: 'camera', fov: 55, primary: true }],
      properties: {},
    },
    {
      id: 'lab-sun',
      name: 'Lab Overhead Light',
      parent: null,
      active: true,
      transform: { position: [3, 6, 4], rotation: [-45, 30, 0], scale: [1, 1, 1] },
      components: [{ type: 'light', kind: 'directional', color: '#fff8ee', intensity: 1.5 }],
      properties: {},
    },
    {
      id: 'lab-floor',
      name: 'Lab Floor',
      parent: null,
      active: true,
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [12, 0.1, 12] },
      components: [{ type: 'mesh', geometry: 'box', color: '#1e293b', roughness: 0.85, metallic: 0.05 }],
      properties: {},
    },
    {
      id: 'lab-bench',
      name: 'Laboratory Bench',
      parent: null,
      active: true,
      transform: { position: [0, 0.45, 0], rotation: [0, 0, 0], scale: [4.2, 0.9, 1.8] },
      components: [{ type: 'mesh', geometry: 'box', color: '#334155', roughness: 0.6, metallic: 0.1 }],
      properties: {},
    },
    ...spec.parts.map(makePartEntity),
    {
      id: 'lab-board-3d',
      name: 'Lab Theory & Telemetry 3D Panel',
      parent: null,
      active: true,
      transform: { position: [1.65, 1.75, -0.45], rotation: [0, -18, 0], scale: [1.6, 1.15, 0.04] },
      components: [
        {
          type: 'worldUI',
          enabled: true,
          sourceType: 'html',
          htmlAssetId,
          width: 1.6,
          height: 1.15,
          pixelWidth: 640,
          pixelHeight: 460,
          interactive: true,
        },
      ],
      properties: {},
    },
  ]

  return project
}

// ============================================================================
// CURATED SCHOOL CURRICULUM BLUEPRINTS: PHYSICS & CHEMISTRY (GRADES 7-11)
// ============================================================================

const CURRICULUM_BLUEPRINTS: LabBlueprintSpec[] = [
  // -------------------- PHYSICS 7-11 --------------------
  {
    meta: {
      id: 'phys-7-archimedes',
      title: 'Архимедова сила и плотность тел (7 класс)',
      subject: 'physics',
      grades: [7],
      difficulty: 'beginner',
      durationMin: 30,
      topic: 'Гидростатика и плотность вещества',
      summary: 'Исследование выталкивающей силы в жидкостях разной плотности (вода, солевой раствор, масло) с помощью динамометра и мерного цилиндра.',
      formulas: ['F_A = ρ_ж · g · V_погр', 'ρ = m / V', 'P_в_жидкости = P_в_воздухе - F_A'],
      learningObjectives: [
        'Измерить вес тела в воздухе и при погружении в жидкость',
        'Проверить зависимость силы Архимеда от объёма тела и плотности жидкости',
        'Зафиксировать контрольную точку измерений на осциллографе',
      ],
      tags: ['физика', '7 класс', 'архимед', 'плотность', 'гидростатика'],
    },
    labPreset: 'archimedes',
    labParams: { fluidDensity: 1000, bodyDensity: 2700, volumeL: 0.5, damping: 4.0, gravity: 9.81 },
    sensorChannel: 'buoyancy',
    parts: [
      { id: 'beaker-water', name: 'Мензурка с водой', shape: 'cylinder', pos: [-0.6, 1.25, 0], scale: [0.55, 0.7, 0.55], color: '#38bdf8', roughness: 0.15 },
      { id: 'dynamometer-stand', name: 'Штатив динамометра', shape: 'box', pos: [-1.2, 1.55, 0], scale: [0.08, 1.3, 0.08], color: '#94a3b8', metallic: 0.7 },
      {
        id: 'metal-weight',
        name: 'Алюминиевый цилиндр (датчик силы)',
        shape: 'cylinder',
        pos: [-0.6, 1.55, 0],
        scale: [0.18, 0.28, 0.18],
        color: '#cbd5e1',
        metallic: 0.85,
        grabbable: true,
        sensor: { sensorType: 'custom', channelId: 'buoyancy', label: 'Сила Архимеда F_A', unit: 'N' },
      },
      { id: 'iron-weight', name: 'Стальной груз (7800 кг/м³)', shape: 'cylinder', pos: [0.25, 1.04, 0.25], scale: [0.18, 0.28, 0.18], color: '#64748b', metallic: 0.9, grabbable: true },
    ],
    assignment: {
      id: 'assign-phys-7-archimedes',
      title: 'Лабораторная работа: Сила Архимеда (7 класс)',
      subject: 'Физика · 7 класс',
      difficulty: 'beginner',
      description: 'Убедитесь в наличии датчика и 3D-панели, запишите не менее 25 отсчётов погружения и поставьте маркер равновесия.',
      passingScorePercent: 70,
      showOverlayInPlay: true,
      tasks: [
        { id: 't-sensor', title: 'Установка с датчиком на стенде', description: 'В сцене должен присутствовать компонент labSensor.', points: 30, required: true, criterion: { type: 'component', componentType: 'labSensor', minEntities: 1 } },
        { id: 't-ui', title: '3D-стенд теории и показаний', description: 'В сцене присутствует интерактивная 3D-панель worldUI.', points: 20, required: true, criterion: { type: 'component', componentType: 'worldUI', minEntities: 1 } },
        { id: 't-samples', title: 'Записать 25 отсчётов датчика', description: 'Запустите Play и снимите показания выталкивающей силы.', points: 30, required: true, criterion: { type: 'sensor', channelId: 'buoyancy', sensorMetric: 'samples', operator: '>=', target: 25 } },
        { id: 't-mark', title: 'Поставить маркер равновесия', description: 'Нажмите Mark на осциллографе при установившемся равновесии.', points: 20, required: false, criterion: { type: 'event', eventName: 'lab.annotation', minCount: 1 } },
      ],
    },
  },
  {
    meta: {
      id: 'phys-8-ohm-circuit',
      title: 'Закон Ома и переходные процессы в RC-цепи (8 класс)',
      subject: 'physics',
      grades: [8],
      difficulty: 'beginner',
      durationMin: 35,
      topic: 'Электрические явления',
      summary: 'Сборка и исследование электрической цепи постоянного тока: измерение силы тока и напряжения на резисторе и конденсаторе.',
      formulas: ['I = U / R', 'P = U · I', 'τ = R · C', 'U_C(t) = U_0 (1 - e^{-t/τ})'],
      learningObjectives: [
        'Снять зависимость напряжения на конденсаторе от времени при зарядке',
        'Определить постоянную времени цепи τ = RC по графику осциллографа',
        'Проверить справедливость закона Ома для участка цепи',
      ],
      safetyNotes: 'В реальной лаборатории проверяйте полярность подключения приборов до подачи напряжения.',
      tags: ['физика', '8 класс', 'закон ома', 'электричество', 'rc-цепь'],
    },
    labPreset: 'rc-circuit',
    labParams: { resistance: 10, capacitance: 100, voltage: 5.0, freqHz: 0.1, waveType: 0 },
    sensorChannel: 'v_cap',
    parts: [
      { id: 'power-supply', name: 'Источник питания 5 В', shape: 'box', pos: [-1.1, 1.1, 0], scale: [0.5, 0.4, 0.4], color: '#ef4444', metallic: 0.3 },
      { id: 'resistor-block', name: 'Резистор R = 1 кОм', shape: 'cylinder', pos: [-0.25, 1.02, 0.15], rot: [0, 0, 90], scale: [0.12, 0.45, 0.12], color: '#f59e0b', metallic: 0.4 },
      {
        id: 'capacitor-block',
        name: 'Конденсатор C (вольтметр)',
        shape: 'cylinder',
        pos: [0.45, 1.12, 0.15],
        scale: [0.22, 0.42, 0.22],
        color: '#2563eb',
        metallic: 0.6,
        sensor: { sensorType: 'custom', channelId: 'v_cap', label: 'Напряжение U_C', unit: 'V' },
      },
    ],
    assignment: {
      id: 'assign-phys-8-ohm',
      title: 'Лабораторная работа: Закон Ома и RC-цепь (8 класс)',
      subject: 'Физика · 8 класс',
      difficulty: 'beginner',
      description: 'Снимите кривую зарядки конденсатора, проверьте достижение напряжения >= 3 В и отметьте постоянную времени τ.',
      passingScorePercent: 70,
      showOverlayInPlay: true,
      tasks: [
        { id: 't-sensor', title: 'Подключён датчик напряжения', description: 'Наличие labSensor на участке цепи.', points: 25, required: true, criterion: { type: 'component', componentType: 'labSensor', minEntities: 1 } },
        { id: 't-samples', title: 'Снять 30 отсчётов переходного процесса', description: 'Запустите Play и запишите зарядку на осциллографе.', points: 35, required: true, criterion: { type: 'sensor', channelId: 'v_cap', sensorMetric: 'samples', operator: '>=', target: 30 } },
        { id: 't-volt', title: 'Достичь напряжения >= 3.0 В', description: 'Дождитесь зарядки конденсатора до 63% от U_0.', points: 25, required: false, criterion: { type: 'sensor', channelId: 'v_cap', sensorMetric: 'max', operator: '>=', target: 3.0 } },
        { id: 't-mark', title: 'Отметить точку τ маркером', description: 'Нажмите Mark в осциллографе.', points: 15, required: false, criterion: { type: 'event', eventName: 'lab.annotation', minCount: 1 } },
      ],
    },
  },
  {
    meta: {
      id: 'phys-9-ballistics',
      title: 'Баллистическое движение с сопротивлением воздуха (9 класс)',
      subject: 'physics',
      grades: [9],
      difficulty: 'intermediate',
      durationMin: 40,
      topic: 'Кинематика и законы Ньютона',
      summary: 'Исследование движения тела, брошенного под углом к горизонту, с учётом силы тяжести и квадратичного сопротивления воздуха.',
      formulas: ['x(t) = v_0 cos(α) · t', 'y(t) = v_0 sin(α) · t - g t² / 2', 'a = g - (c_d / m) · |v| · v'],
      learningObjectives: [
        'Определить угол броска для максимальной дальности полёта',
        'Сравнить траекторию в вакууме и при сопротивлении воздуха',
        'Измерить максимальную высоту подъёма и время полёта',
      ],
      tags: ['физика', '9 класс', 'баллистика', 'кинематика', 'ньютон'],
    },
    labPreset: 'projectile',
    labParams: { speed: 18, angleDeg: 45, drag: 0.015, mass: 1.0, gravity: 9.81 },
    sensorChannel: 'y',
    parts: [
      { id: 'launcher-base', name: 'Пусковая установка', shape: 'box', pos: [-1.4, 1.05, 0], scale: [0.45, 0.3, 0.35], color: '#475569', metallic: 0.7 },
      { id: 'launcher-barrel', name: 'Ствол (угол α = 45°)', shape: 'cylinder', pos: [-1.2, 1.28, 0], rot: [0, 0, -45], scale: [0.1, 0.65, 0.1], color: '#0ea5e9', metallic: 0.8 },
      {
        id: 'projectile-sphere',
        name: 'Снаряд (датчик высоты)',
        shape: 'sphere',
        pos: [-0.95, 1.5, 0],
        scale: [0.18, 0.18, 0.18],
        color: '#f97316',
        metallic: 0.3,
        grabbable: true,
        sensor: { sensorType: 'custom', channelId: 'y', label: 'Высота y(t)', unit: 'm' },
      },
      { id: 'target-ring', name: 'Мишень дальности', shape: 'cylinder', pos: [1.1, 0.93, 0], scale: [0.45, 0.05, 0.45], color: '#22c55e' },
    ],
    assignment: {
      id: 'assign-phys-9-ballistics',
      title: 'Лабораторная работа: Баллистика (9 класс)',
      subject: 'Физика · 9 класс',
      difficulty: 'intermediate',
      description: 'Запишите траекторию полёта, сравните дальность и высоту при разных углах запуска.',
      passingScorePercent: 75,
      showOverlayInPlay: true,
      tasks: [
        { id: 't-sensor', title: 'Датчик траектории установлен', description: 'Компонент labSensor закреплён на снаряде.', points: 25, required: true, criterion: { type: 'component', componentType: 'labSensor', minEntities: 1 } },
        { id: 't-samples', title: 'Записать не менее 30 отсчётов полёта', description: 'Выполните запуск в Play-режиме.', points: 45, required: true, criterion: { type: 'sensor', channelId: 'y', sensorMetric: 'samples', operator: '>=', target: 30 } },
        { id: 't-mark', title: 'Отметить точку апогея (Mark)', description: 'Зафиксируйте максимальную высоту маркером.', points: 30, required: false, criterion: { type: 'event', eventName: 'lab.annotation', minCount: 1 } },
      ],
    },
  },
  {
    meta: {
      id: 'phys-10-pendulum',
      title: 'Математический маятник и сохранение энергии (10 класс)',
      subject: 'physics',
      grades: [10],
      difficulty: 'intermediate',
      durationMin: 40,
      topic: 'Механические колебания и энергия',
      summary: 'Нелинейный маятник (RK4): измерение периода колебаний, ускорения свободного падения g и диссипации полной механической энергии.',
      formulas: ['T = 2π √(L / g)', 'θ″ = -(g / L) · sin(θ) - b · θ′', 'E = m g L (1 - cos θ) + ½ m L² ω²'],
      learningObjectives: [
        'Проверить изохронность малых колебаний и отклонение при больших углах',
        'Определить ускорение свободного падения g по периоду колебаний',
        'Проанализировать график полной энергии E(t) при затухании',
      ],
      tags: ['физика', '10 класс', 'маятник', 'колебания', 'энергия', 'rk4'],
    },
    labPreset: 'pendulum',
    labParams: { length: 1.5, gravity: 9.81, damping: 0.05, mass: 1.0, initAngleDeg: 35 },
    sensorChannel: 'angle',
    parts: [
      { id: 'pendulum-base', name: 'Основание штатива', shape: 'box', pos: [-0.5, 0.94, 0], scale: [0.7, 0.08, 0.5], color: '#1e293b', metallic: 0.6 },
      { id: 'pendulum-pillar', name: 'Стойка штатива', shape: 'cylinder', pos: [-0.75, 1.85, 0], scale: [0.06, 1.8, 0.06], color: '#94a3b8', metallic: 0.8 },
      { id: 'pendulum-rod', name: 'Нить маятника (L = 1.5 м)', shape: 'cylinder', pos: [-0.45, 2.05, 0], scale: [0.025, 1.1, 0.025], color: '#eab308', metallic: 0.5 },
      {
        id: 'pendulum-bob',
        name: 'Груз маятника (датчик угла)',
        shape: 'sphere',
        pos: [-0.45, 1.45, 0],
        scale: [0.24, 0.24, 0.24],
        color: '#a855f7',
        metallic: 0.7,
        grabbable: true,
        sensor: { sensorType: 'custom', channelId: 'angle', label: 'Угол θ (рад)', unit: 'rad' },
      },
    ],
    assignment: {
      id: 'assign-phys-10-pendulum',
      title: 'Лабораторная работа: Маятник и энергия (10 класс)',
      subject: 'Физика · 10 класс',
      difficulty: 'intermediate',
      description: 'Запишите не менее 40 отсчётов колебаний маятника и поставьте маркер полного периода T.',
      passingScorePercent: 75,
      showOverlayInPlay: true,
      tasks: [
        { id: 't-sensor', title: 'Датчик угла установлен на маятнике', description: 'Проверка labSensor.', points: 25, required: true, criterion: { type: 'component', componentType: 'labSensor', minEntities: 1 } },
        { id: 't-samples', title: 'Записать 40 отсчётов колебаний', description: 'Запустите Play и снимите 2–3 периода.', points: 50, required: true, criterion: { type: 'sensor', channelId: 'angle', sensorMetric: 'samples', operator: '>=', target: 40 } },
        { id: 't-mark', title: 'Поставить маркер периода T', description: 'Нажмите Mark в осциллографе.', points: 25, required: false, criterion: { type: 'event', eventName: 'lab.annotation', minCount: 1 } },
      ],
    },
  },
  {
    meta: {
      id: 'phys-11-optics-em',
      title: 'Дифракция света и электромагнитные колебания (11 класс)',
      subject: 'physics',
      grades: [11],
      difficulty: 'advanced',
      durationMin: 45,
      topic: 'Волновая оптика и колебательный контур',
      summary: 'Оптическая скамья с лазером и дифракционной решёткой для определения длины волны λ, сопоставление с гармоническим контуром Томсона.',
      formulas: ['d · sin(φ) = k · λ', 'T = 2π √(L · C)', 'ν = c / λ'],
      learningObjectives: [
        'Изучить условие главных дифракционных максимумов',
        'Определить длину волны лазера по положению максимумов 1-го и 2-го порядков',
        'Сопоставить волновую фазу и период колебаний в контуре',
      ],
      safetyNotes: 'Не направляйте луч реального лазера в глаза; используйте защитный экран.',
      tags: ['физика', '11 класс', 'оптика', 'дифракция', 'лазер', 'томсон'],
    },
    labPreset: 'diffraction',
    labParams: { wavelengthNm: 650, gratingUm: 10, slits: 6, scanSpeedDeg: 5, maxAngleDeg: 15 },
    sensorChannel: 'intensity',
    parts: [
      { id: 'optics-rail', name: 'Оптическая скамья', shape: 'box', pos: [-0.2, 0.95, 0], scale: [2.8, 0.08, 0.25], color: '#475569', metallic: 0.7 },
      { id: 'laser-emitter', name: 'Лазерный излучатель (650 нм)', shape: 'cylinder', pos: [-1.35, 1.2, 0], rot: [0, 0, 90], scale: [0.12, 0.35, 0.12], color: '#dc2626', metallic: 0.8 },
      { id: 'diffraction-grating', name: 'Дифракционная решётка (d = 10 мкм)', shape: 'box', pos: [-0.35, 1.22, 0], scale: [0.04, 0.45, 0.35], color: '#38bdf8', roughness: 0.1 },
      {
        id: 'optics-screen',
        name: 'Экран с фотодатчиком интенсивности',
        shape: 'box',
        pos: [0.85, 1.28, 0],
        scale: [0.06, 0.6, 0.85],
        color: '#0f172a',
        sensor: { sensorType: 'custom', channelId: 'intensity', label: 'Интенсивность I/I₀', unit: 'a.u.' },
      },
    ],
    assignment: {
      id: 'assign-phys-11-optics',
      title: 'Лабораторная работа: Дифракция и колебания (11 класс)',
      subject: 'Физика · 11 класс',
      difficulty: 'advanced',
      description: 'Запишите профиль интенсивности/фазы на фотодатчике и зафиксируйте положение главного максимума.',
      passingScorePercent: 75,
      showOverlayInPlay: true,
      tasks: [
        { id: 't-sensor', title: 'Фотодатчик на оптической скамье', description: 'Компонент labSensor присутствует на экране.', points: 25, required: true, criterion: { type: 'component', componentType: 'labSensor', minEntities: 1 } },
        { id: 't-samples', title: 'Снять 35 отсчётов профиля волны', description: 'Запустите Play для записи сигнала.', points: 50, required: true, criterion: { type: 'sensor', channelId: 'intensity', sensorMetric: 'samples', operator: '>=', target: 35 } },
        { id: 't-mark', title: 'Отметить максимум 1-го порядка', description: 'Нажмите Mark в осциллографе.', points: 25, required: false, criterion: { type: 'event', eventName: 'lab.annotation', minCount: 1 } },
      ],
    },
  },

  // -------------------- CHEMISTRY 7-11 --------------------
  {
    meta: {
      id: 'chem-7-8-mixtures',
      title: 'Разделение смесей и массовая доля раствора (7–8 класс)',
      subject: 'chemistry',
      grades: [7, 8],
      difficulty: 'beginner',
      durationMin: 30,
      topic: 'Вещества, смеси и растворы',
      summary: 'Безопасная 3D-лаборатория по очистке поваренной соли от песка (растворение, фильтрование, выпаривание) и расчёту массовой доли ω.',
      formulas: ['ω = (m_в-ва / m_р-ра) · 100%', 'm_р-ра = m_в-ва + m_воды', 'ρ = m / V'],
      learningObjectives: [
        'Освоить этапы разделения неоднородной смеси (фильтрование) и однородного раствора (выпаривание)',
        'Рассчитать массовую долю растворённого вещества',
        'Снять показания массы и концентрации на электронном датчике',
      ],
      safetyNotes: 'При работе с горячей фарфоровой чашкой используйте тигельные щипцы.',
      tags: ['химия', '7 класс', '8 класс', 'смеси', 'растворы', 'массовая доля'],
    },
    labPreset: 'solution-evaporation',
    labParams: { soluteMassG: 20, initWaterG: 180, evapRateGs: 5.0, solubility: 36 },
    sensorChannel: 'omega',
    parts: [
      { id: 'chem-flask-mix', name: 'Колба со смесью (NaCl + SiO₂)', shape: 'cylinder', pos: [-1.1, 1.15, 0.1], scale: [0.35, 0.5, 0.35], color: '#38bdf8', roughness: 0.15, grabbable: true },
      { id: 'chem-funnel', name: 'Воронка с бумажным фильтром', shape: 'cone', pos: [-0.35, 1.45, 0.1], rot: [180, 0, 0], scale: [0.32, 0.35, 0.32], color: '#f8fafc' },
      {
        id: 'chem-filtrate-beaker',
        name: 'Стакан фильтрата (датчик концентрации ω%)',
        shape: 'cylinder',
        pos: [-0.35, 1.08, 0.1],
        scale: [0.34, 0.36, 0.34],
        color: '#22d3ee',
        roughness: 0.15,
        sensor: { sensorType: 'custom', channelId: 'omega', label: 'Концентрация ω (%)', unit: '%' },
      },
      { id: 'chem-scales', name: 'Лабораторные весы', shape: 'box', pos: [0.45, 0.98, 0.15], scale: [0.48, 0.16, 0.42], color: '#cbd5e1', metallic: 0.4 },
    ],
    assignment: {
      id: 'assign-chem-7-8-mixtures',
      title: 'Лабораторная работа: Разделение смесей (7–8 класс)',
      subject: 'Химия · 7–8 класс',
      difficulty: 'beginner',
      description: 'Проверьте состав установки, запишите кривую роста концентрации при выпаривании и поставьте маркер насыщения.',
      passingScorePercent: 70,
      showOverlayInPlay: true,
      tasks: [
        { id: 't-sensor', title: 'Датчик концентрации установлен', description: 'Компонент labSensor в сцене.', points: 30, required: true, criterion: { type: 'component', componentType: 'labSensor', minEntities: 1 } },
        { id: 't-samples', title: 'Записать 25 отсчётов концентрации', description: 'Запустите Play и пронаблюдайте изменение ω%.', points: 45, required: true, criterion: { type: 'sensor', channelId: 'omega', sensorMetric: 'samples', operator: '>=', target: 25 } },
        { id: 't-mark', title: 'Поставить маркер завершения выпаривания', description: 'Нажмите Mark в осциллографе.', points: 25, required: false, criterion: { type: 'event', eventName: 'lab.annotation', minCount: 1 } },
      ],
    },
  },
  {
    meta: {
      id: 'chem-8-9-titration',
      title: 'Реакция нейтрализации и титрование pH (8–9 класс)',
      subject: 'chemistry',
      grades: [8, 9],
      difficulty: 'intermediate',
      durationMin: 35,
      topic: 'Кислоты, основания и pH-индикаторы',
      summary: 'Кислотно-основное титрование соляной кислоты HCl раствором гидроксида натрия NaOH с построением кривой pH и фиксацией точки эквивалентности (pH = 7).',
      formulas: ['HCl + NaOH → NaCl + H₂O', 'H⁺ + OH⁻ → H₂O', 'pH = -lg[H⁺]'],
      learningObjectives: [
        'Провести безопасное виртуальное титрование сильной кислоты сильным основанием',
        'Определить точку эквивалентности (pH = 7) по скачку на графике',
        'Записать полное и сокращённое ионные уравнения нейтрализации',
      ],
      safetyNotes: 'Кислоты и щёлочи едкие: в реальной лаборатории обязательны защитные очки и перчатки.',
      tags: ['химия', '8 класс', '9 класс', 'нейтрализация', 'титрование', 'ph'],
    },
    labPreset: 'acid-base-titration',
    labParams: { acidConc: 0.1, acidVolMl: 25, baseConc: 0.1, dripRateMlS: 3.0 },
    sensorChannel: 'ph',
    parts: [
      { id: 'burette-stand', name: 'Штатив для бюретки', shape: 'box', pos: [-0.95, 1.55, 0], scale: [0.08, 1.3, 0.08], color: '#94a3b8', metallic: 0.7 },
      { id: 'burette-tube', name: 'Бюретка с NaOH (0.1 M)', shape: 'cylinder', pos: [-0.55, 1.85, 0], scale: [0.07, 0.9, 0.07], color: '#e2e8f0', roughness: 0.1 },
      {
        id: 'titration-flask',
        name: 'Коническая колба с HCl + фенолфталеин (pH-метр)',
        shape: 'cone',
        pos: [-0.55, 1.12, 0],
        scale: [0.42, 0.45, 0.42],
        color: '#ec4899',
        roughness: 0.15,
        sensor: { sensorType: 'custom', channelId: 'ph', label: 'Уровень pH', unit: 'pH' },
      },
      { id: 'indicator-bottle', name: 'Флакон индикатора', shape: 'cylinder', pos: [0.25, 1.06, 0.2], scale: [0.16, 0.32, 0.16], color: '#a855f7', grabbable: true },
    ],
    assignment: {
      id: 'assign-chem-8-9-titration',
      title: 'Лабораторная работа: Кислотно-основное титрование (8–9 класс)',
      subject: 'Химия · 8–9 класс',
      difficulty: 'intermediate',
      description: 'Запишите кривую титрования до достижения нейтральной среды (pH >= 7) и отметьте точку эквивалентности маркером.',
      passingScorePercent: 75,
      showOverlayInPlay: true,
      tasks: [
        { id: 't-sensor', title: 'pH-датчик погружён в колбу', description: 'Компонент labSensor присутствует.', points: 25, required: true, criterion: { type: 'component', componentType: 'labSensor', minEntities: 1 } },
        { id: 't-samples', title: 'Снять 30 отсчётов кривой pH', description: 'Запустите Play и запишите титрование.', points: 35, required: true, criterion: { type: 'sensor', channelId: 'ph', sensorMetric: 'samples', operator: '>=', target: 30 } },
        { id: 't-ph7', title: 'Достичь точки нейтрализации (pH >= 7)', description: 'Зафиксируйте переход через нейтральную точку.', points: 25, required: false, criterion: { type: 'sensor', channelId: 'ph', sensorMetric: 'max', operator: '>=', target: 7 } },
        { id: 't-mark', title: 'Отметить точку эквивалентности', description: 'Нажмите Mark при pH ≈ 7.', points: 15, required: false, criterion: { type: 'event', eventName: 'lab.annotation', minCount: 1 } },
      ],
    },
  },
  {
    meta: {
      id: 'chem-9-10-kinetics',
      title: 'Скорость химических реакций и равновесие (9–10 класс)',
      subject: 'chemistry',
      grades: [9, 10],
      difficulty: 'intermediate',
      durationMin: 40,
      topic: 'Химическая кинетика и принцип Ле Шателье',
      summary: 'Изучение влияния температуры, концентрации и катализатора на скорость химической реакции и смещение равновесия.',
      formulas: ['v = k · [A]^m · [B]^n', 'v_2 / v_1 = γ^((T_2 - T_1)/10)', 'K_p = [C]^c [D]^d / ([A]^a [B]^b)'],
      learningObjectives: [
        'Построить кинетическую кривую накопления продукта реакции',
        'Проверить правило Вант-Гоффа при изменении температуры реактора',
        'Определить момент установления динамического равновесия',
      ],
      tags: ['химия', '9 класс', '10 класс', 'кинетика', 'равновесие', 'ле шателье'],
    },
    labPreset: 'chemical-kinetics',
    labParams: { initA: 1.0, initB: 1.0, tempC: 40, gamma: 2.0, catalyst: 0 },
    sensorChannel: 'productC',
    parts: [
      { id: 'reactor-base', name: 'Термостат-нагреватель', shape: 'box', pos: [-0.5, 0.98, 0], scale: [0.8, 0.16, 0.8], color: '#ea580c', metallic: 0.5 },
      {
        id: 'reactor-vessel',
        name: 'Химический реактор (датчик продукта [C])',
        shape: 'cylinder',
        pos: [-0.5, 1.38, 0],
        scale: [0.55, 0.65, 0.55],
        color: '#10b981',
        roughness: 0.15,
        sensor: { sensorType: 'custom', channelId: 'productC', label: 'Выход продукта [C]', unit: 'mol/L' },
      },
      { id: 'catalyst-vial', name: 'Катализатор MnO₂', shape: 'cylinder', pos: [0.35, 1.05, 0.25], scale: [0.16, 0.28, 0.16], color: '#334155', grabbable: true },
    ],
    assignment: {
      id: 'assign-chem-9-10-kinetics',
      title: 'Лабораторная работа: Кинетика и равновесие (9–10 класс)',
      subject: 'Химия · 9–10 класс',
      difficulty: 'intermediate',
      description: 'Снимите кинетическую кривую в реакторе и отметьте момент выхода на плато равновесия.',
      passingScorePercent: 75,
      showOverlayInPlay: true,
      tasks: [
        { id: 't-sensor', title: 'Датчик концентрации в реакторе', description: 'Компонент labSensor активен.', points: 25, required: true, criterion: { type: 'component', componentType: 'labSensor', minEntities: 1 } },
        { id: 't-samples', title: 'Записать 35 отсчётов кинетической кривой', description: 'Запустите Play и снимите выход продукта.', points: 50, required: true, criterion: { type: 'sensor', channelId: 'productC', sensorMetric: 'samples', operator: '>=', target: 35 } },
        { id: 't-mark', title: 'Зафиксировать установление равновесия', description: 'Поставьте маркер Mark на плато кривой.', points: 25, required: false, criterion: { type: 'event', eventName: 'lab.annotation', minCount: 1 } },
      ],
    },
  },
  {
    meta: {
      id: 'chem-10-organic-molecules',
      title: 'Органическая химия: 3D-модели молекул и изомерия (10 класс)',
      subject: 'chemistry',
      grades: [10],
      difficulty: 'intermediate',
      durationMin: 35,
      topic: 'Строение органических соединений (алканы и спирты)',
      summary: 'Интерактивный 3D/VR молекулярный конструктор: пространственная геометрия тетраэдрического углерода sp³ (угол 109.5°) на примере этанола C₂H₅OH.',
      formulas: ['C_nH_{2n+2} (Алканы)', 'CH₃–CH₂–OH (Этанол)', '∠H–C–H ≈ 109.5° (sp³-гибридизация)'],
      learningObjectives: [
        'Изучить пространственное строение молекулы этанола в 3D и VR',
        'Различать углеродный скелет и функциональную гидроксильную группу -OH',
        'Понять различие структурных изомеров (этанол и диметиловый эфир C₂H₆O)',
      ],
      tags: ['химия', '10 класс', 'органика', 'молекулы', 'изомерия', 'vr'],
    },
    labPreset: 'pendulum',
    labParams: { length: 1.0, gravity: 9.81, damping: 0.1, mass: 1.0, initAngleDeg: 20 },
    sensorChannel: 'angle',
    parts: [
      { id: 'atom-c1', name: 'Атом углерода C1 (sp³)', shape: 'sphere', pos: [-0.6, 1.45, 0], scale: [0.32, 0.32, 0.32], color: '#1f2937', grabbable: true },
      { id: 'atom-c2', name: 'Атом углерода C2 (sp³)', shape: 'sphere', pos: [0.0, 1.65, 0], scale: [0.32, 0.32, 0.32], color: '#1f2937', grabbable: true },
      {
        id: 'atom-o',
        name: 'Атом кислорода O (-OH группа)',
        shape: 'sphere',
        pos: [0.55, 1.4, 0],
        scale: [0.3, 0.3, 0.3],
        color: '#ef4444',
        grabbable: true,
        sensor: { sensorType: 'custom', channelId: 'angle', label: 'Торсионный угол связи', unit: 'rad' },
      },
      { id: 'atom-h1', name: 'Атом водорода H (гидроксил)', shape: 'sphere', pos: [0.82, 1.62, 0], scale: [0.18, 0.18, 0.18], color: '#f8fafc', grabbable: true },
      { id: 'bond-cc', name: 'Ковалентная связь C–C', shape: 'cylinder', pos: [-0.3, 1.55, 0], rot: [0, 0, -72], scale: [0.07, 0.62, 0.07], color: '#94a3b8' },
      { id: 'bond-co', name: 'Ковалентная связь C–O', shape: 'cylinder', pos: [0.28, 1.52, 0], rot: [0, 0, 65], scale: [0.07, 0.58, 0.07], color: '#94a3b8' },
    ],
    assignment: {
      id: 'assign-chem-10-organic',
      title: 'Практикум: 3D-модель молекулы этанола (10 класс)',
      subject: 'Химия · 10 класс',
      difficulty: 'intermediate',
      description: 'Изучите 3D-модель молекулы с интерактивными атомами (xrGrabbable) и снимите колебания торсионного угла связи.',
      passingScorePercent: 70,
      showOverlayInPlay: true,
      tasks: [
        { id: 't-grab', title: 'Интерактивные 3D/VR атомы', description: 'В сцене есть не менее 3 атомов с xrGrabbable.', points: 30, required: true, criterion: { type: 'component', componentType: 'xrGrabbable', minEntities: 3 } },
        { id: 't-ui', title: '3D-стенд формул изомерии', description: 'Компонент worldUI отображает формулы.', points: 25, required: true, criterion: { type: 'component', componentType: 'worldUI', minEntities: 1 } },
        { id: 't-samples', title: 'Записать 25 отсчётов торсионного угла', description: 'Запустите Play и снимите показания.', points: 45, required: true, criterion: { type: 'sensor', channelId: 'angle', sensorMetric: 'samples', operator: '>=', target: 25 } },
      ],
    },
  },
  {
    meta: {
      id: 'chem-11-electrochemistry',
      title: 'Гальванический элемент и электролиз (11 класс)',
      subject: 'chemistry',
      grades: [11],
      difficulty: 'advanced',
      durationMin: 45,
      topic: 'Электрохимия и ОВР',
      summary: 'Исследование гальванического элемента Даниэля–Якоби (Zn | ZnSO₄ || CuSO₄ | Cu): измерение стандартной ЭДС (1.10 В) и анализ электродных полуреакций.',
      formulas: ['Zn⁰ - 2e⁻ → Zn²⁺ (анод)', 'Cu²⁺ + 2e⁻ → Cu⁰ (катод)', 'E⁰ = E⁰(Cu²⁺/Cu) - E⁰(Zn²⁺/Zn) = +0.34 - (-0.76) = 1.10 В'],
      learningObjectives: [
        'Собрать гальванический элемент из цинкового и медного полуэлементов с солевым мостиком',
        'Измерить ЭДС элемента и сопоставить с табличным значением 1.10 В',
        'Записать анодный и катодный процессы окисления и восстановления',
      ],
      safetyNotes: 'Соли меди токсичны; не допускайте попадания раствора CuSO₄ на кожу.',
      tags: ['химия', '11 класс', 'электрохимия', 'электролиз', 'овр', 'гальванический элемент'],
    },
    labPreset: 'galvanic-cell',
    labParams: { cuConcInit: 1.0, znConcInit: 1.0, tempC: 25, loadOhm: 50 },
    sensorChannel: 'emf',
    parts: [
      { id: 'beaker-zn', name: 'Полуэлемент ZnSO₄', shape: 'cylinder', pos: [-0.95, 1.15, 0], scale: [0.42, 0.48, 0.42], color: '#cbd5e1', roughness: 0.15 },
      { id: 'electrode-zn', name: 'Цинковый анод (Zn)', shape: 'box', pos: [-0.95, 1.35, 0], scale: [0.08, 0.55, 0.2], color: '#94a3b8', metallic: 0.9 },
      { id: 'beaker-cu', name: 'Полуэлемент CuSO₄ (голубой раствор)', shape: 'cylinder', pos: [0.05, 1.15, 0], scale: [0.42, 0.48, 0.42], color: '#0284c7', roughness: 0.15 },
      {
        id: 'electrode-cu',
        name: 'Медный катод (Cu, датчик ЭДС)',
        shape: 'box',
        pos: [0.05, 1.35, 0],
        scale: [0.08, 0.55, 0.2],
        color: '#d97706',
        metallic: 0.9,
        sensor: { sensorType: 'custom', channelId: 'emf', label: 'ЭДС элемента E', unit: 'V' },
      },
      { id: 'salt-bridge', name: 'Солевой мостик (KCl)', shape: 'box', pos: [-0.45, 1.48, 0], scale: [0.95, 0.08, 0.1], color: '#f8fafc', roughness: 0.2 },
    ],
    assignment: {
      id: 'assign-chem-11-electro',
      title: 'Лабораторная работа: Гальванический элемент Даниэля–Якоби (11 класс)',
      subject: 'Химия · 11 класс',
      difficulty: 'advanced',
      description: 'Измерьте ЭДС гальванического элемента на вольтметре (ожидается ~1.10 В) и зафиксируйте установившееся значение.',
      passingScorePercent: 75,
      showOverlayInPlay: true,
      tasks: [
        { id: 't-sensor', title: 'Вольтметр подключён к электродам', description: 'Компонент labSensor присутствует.', points: 25, required: true, criterion: { type: 'component', componentType: 'labSensor', minEntities: 1 } },
        { id: 't-samples', title: 'Записать 30 отсчётов ЭДС', description: 'Запустите Play и снимите показания потенциала.', points: 40, required: true, criterion: { type: 'sensor', channelId: 'emf', sensorMetric: 'samples', operator: '>=', target: 30 } },
        { id: 't-emf', title: 'Зафиксировать ЭДС >= 0.9 В', description: 'Подтвердите генерацию разности потенциалов.', points: 20, required: false, criterion: { type: 'sensor', channelId: 'emf', sensorMetric: 'max', operator: '>=', target: 0.9 } },
        { id: 't-mark', title: 'Отметить стандартную ЭДС маркером', description: 'Нажмите Mark в осциллографе.', points: 15, required: false, criterion: { type: 'event', eventName: 'lab.annotation', minCount: 1 } },
      ],
    },
  },
]

export function listCurriculumBlueprints(): EduPackLabMeta[] {
  return CURRICULUM_BLUEPRINTS.map((b) => ({ ...b.meta }))
}

export function instantiateCurriculumLab(labId: string): Project | null {
  const spec = CURRICULUM_BLUEPRINTS.find((b) => b.meta.id === labId)
  if (!spec) return null
  return buildCurriculumProject(spec)
}

function makePack(
  id: string,
  title: string,
  subject: 'physics' | 'chemistry',
  description: string,
  labs: EduPackLabMeta[],
): EduContentPack {
  const core = {
    format: 'miniforge-edu-pack' as const,
    formatVersion: 1 as const,
    id,
    title,
    subject,
    grades: [7, 8, 9, 10, 11] as (7 | 8 | 9 | 10 | 11)[],
    language: 'ru' as const,
    version: '1.0.0',
    author: 'Miniforge EduTech Curriculum Team',
    description,
    curriculumStandard: 'ФГОС ООО / СОО (7–11 классы)',
    exportedAt: '2026-12-16T00:00:00.000Z',
    engineVersion: MINIFORGE_ENGINE_VERSION,
    labs,
  }
  return {
    ...core,
    checksum: computeIntegrityHash(core),
  }
}

export function getBuiltinContentPacks(): EduContentPack[] {
  const physicsLabs = CURRICULUM_BLUEPRINTS.filter((b) => b.meta.subject === 'physics').map((b) => ({ ...b.meta }))
  const chemistryLabs = CURRICULUM_BLUEPRINTS.filter((b) => b.meta.subject === 'chemistry').map((b) => ({ ...b.meta }))
  return [
    makePack(
      'pack-physics-7-11',
      'Физика 7–11 классы: Интерактивные 3D/VR лаборатории',
      'physics',
      'Полный учебный комплект из 5 готовых 3D-лабораторных работ по физике для 7–11 классов: гидростатика (Архимед), закон Ома и RC-цепь, баллистика, маятник (RK4) и волновая оптика.',
      physicsLabs,
    ),
    makePack(
      'pack-chemistry-7-11',
      'Химия 7–11 классы: Безопасные 3D/VR лаборатории',
      'chemistry',
      'Полный учебный комплект из 5 безопасных 3D-лабораторных работ по химии для 7–11 классов: разделение смесей и растворы, титрование pH, кинетика и равновесие, 3D-модели органических молекул и гальванический элемент.',
      chemistryLabs,
    ),
  ]
}
