export type LocaleCode = 'en' | 'ru'

export type TranslationDict = Record<string, string>

const EN_MESSAGES: TranslationDict = {
  // General & Editor Modes
  'app.engineTitle': 'Miniforge Engine 4.0',
  'mode.label': 'Editor Mode',
  'mode.beginner': 'Beginner',
  'mode.advanced': 'Advanced',
  'mode.professional': 'Professional',
  'mode.beginner.desc': 'Simplified interface, ready-made prefabs, core actions and guided tips.',
  'mode.advanced.desc': 'Full Event Graph, variables, functions, physics and visual debugging.',
  'mode.professional.desc': 'All 3D, Compute, XR, Lab, Shader Studio, Multiplayer and Export tools.',

  // Subsystems
  'subsystem.scene': 'Scene Runtime',
  'subsystem.graphics': 'Graphics Backend',
  'subsystem.physics': 'Physics Backend',
  'subsystem.compute': 'Compute Backend',
  'subsystem.xr': 'XR Runtime',
  'subsystem.lab': 'Lab Runtime',
  'subsystem.edu': 'Education Runtime',
  'subsystem.export': 'Export System',
  'subsystem.plugin': 'Plugin Runtime',

  // Performance Profiles
  'perf.title': 'Performance Profile',
  'perf.low': 'Low (Mobile / iGPU)',
  'perf.balanced': 'Balanced (Desktop Default)',
  'perf.high': 'High (Dedicated GPU)',
  'perf.vr': 'VR (High-FPS Stereo)',
  'perf.resolutionScale': 'Resolution Scale',
  'perf.shadows': 'Dynamic Shadows',
  'perf.reflections': 'Reflections',
  'perf.fixedStepHz': 'Physics Fixed Step (Hz)',
  'perf.cullDistance': 'Cull Distance (m)',
  'perf.applied': 'Performance profile applied: {profile}',

  // Capabilities
  'cap.title': 'Device Capabilities',
  'cap.webgl2': 'WebGL2 Renderer',
  'cap.webgpu': 'WebGPU & Compute Pipelines',
  'cap.wasm': 'WebAssembly',
  'cap.webxr': 'WebXR Immersive VR',
  'cap.input': 'Input Devices',
  'cap.computeBackend': 'Selected Compute Backend',
  'cap.recommendedProfile': 'Recommended Profile',
  'cap.supported': 'Supported',
  'cap.unsupported': 'Unavailable',

  // Security & Sandbox
  'sec.title': 'Script & Plugin Security',
  'sec.trusted': 'Trusted (Full Engine API)',
  'sec.untrusted': 'Untrusted (Educational Sandbox)',
  'sec.maxHookMs': 'Max Hook Budget (ms)',
  'sec.maxLoopIterations': 'Max Loop Iterations',
  'sec.allowUntrustedPlugins': 'Allow Untrusted Plugins (Sandboxed)',
  'sec.permissions': 'Allowed Capabilities',
  'sec.denied': 'Permission denied: {permission} ({target})',

  // Simulation
  'sim.title': 'Simulation Loop',
  'sim.fixedStepHz': 'Fixed Timestep (Hz)',
  'sim.maxSubSteps': 'Max Sub-Steps per Frame',
  'sim.timeScale': 'Time Scale',
  'sim.run': 'Run',
  'sim.pause': 'Pause',
  'sim.step': 'Step',
  'sim.reset': 'Reset',

  // Lab & Edu
  'lab.studio': 'Virtual Lab Studio',
  'lab.oscilloscope': 'Live Oscilloscope',
  'lab.presets': 'Scientific Presets',
  'lab.record': 'Record',
  'lab.stop': 'Stop',
  'lab.clear': 'Clear Data',
  'lab.annotate': 'Add Marker',
  'lab.exportCsv': 'Export CSV',
  'lab.exportJson': 'Export JSON',
  'lab.measurements': 'Measurements',
  'lab.parameters': 'Experiment Parameters',
  'lab.stats': 'Channel Statistics',
  'edu.studio': 'Education Studio',
  'edu.assignments': 'Assignments',
  'edu.tasks': 'Interactive Tasks',
  'edu.verification': 'Auto-Verification',
  'edu.reports': 'Reports & Grading',
  'edu.passed': 'Passed',
  'edu.inProgress': 'In Progress',
  'edu.hint': 'Hint',
  'edu.exportHtml': 'Export HTML Report',
  'edu.exportJson': 'Export JSON',
  'edu.exportCsv': 'Export CSV',
  'edu.checkScene': 'Verify Scene',
  'edu.loadTemplate': 'Load Template',
  'edu.verified': 'Verified',
  'edu.progress': 'Progress: {done}/{total}',
  'hub.title': 'School & University Hub',
  'hub.classrooms': 'Classrooms & Roster',
  'hub.templates': 'Distribute Templates',
  'hub.submissions': 'Submissions & Grading',
  'hub.gradebook': 'Gradebook & Offline Sync',
  'hub.offlineMode': 'Offline Mode (Local-First)',
  'hub.exportTemplate': 'Export Template (.mfclass.json)',
  'hub.importTemplate': 'Import Template (.mfclass.json)',
  'hub.submitWork': 'Submit Work (.mfsub.json)',
  'hub.importSubmissions': 'Import Submissions (.mfsub.json)',
  'hub.exportGradebookCsv': 'Export Gradebook CSV',
  'hub.exportGradebookHtml': 'Export Printable Gradebook (HTML)',
  'hub.exportArchive': 'Backup Classroom (.mfhub.json)',
  'hub.importArchive': 'Restore Classroom (.mfhub.json)',
  'export.pwa': 'Web / PWA (Offline Installable App)',
  'export.mobile': 'Mobile / Touch (PWA + Capacitor Android/iOS)',
  'export.vr': 'VR / WebXR (Quest / Pico / PCVR)',
  'export.classroomOffline': 'Offline Classroom Lab (PWA + Edu HUD)',
  'collab.title': 'Collaboration & Content Packs',
  'collab.packs': 'Physics & Chemistry Packs (7-11)',
  'collab.live': 'Live Room & Comments',
  'collab.diff': 'Project Diff',

  // Common UI
  'ui.language': 'Language',
  'ui.save': 'Save Settings',
  'ui.cancel': 'Cancel',
  'ui.close': 'Close',
  'menu.file': 'File',
  'menu.edit': 'Edit',
  'menu.assets': 'Assets',
  'menu.plugins': 'Plugins',
  'menu.project': 'Project',
    'xr.studio': 'VR / WebXR Studio',
    'xr.enter': 'Enter VR',
    'xr.exit': 'Exit VR',
    'xr.emulator': 'Desktop VR Emulator',
    'xr.teleport': 'Teleport',
    'xr.grab': 'Grab / Release',
  'tab.scene': 'Scene',
  'tab.game': 'Game',
  'tab.script': 'Script',
  'btn.projects': 'Projects',
  'btn.play': 'Play',
  'btn.export': 'Export',
  'mode.beginner.banner': 'Beginner Mode: simplified workspace with core 3D scene & Play tools.',
  'mode.switchBtn': 'Mode & Settings',
}

const RU_MESSAGES: TranslationDict = {
  // General & Editor Modes
  'app.engineTitle': 'Miniforge Engine 4.0',
  'mode.label': 'Режим редактора',
  'mode.beginner': 'Начальный (Beginner)',
  'mode.advanced': 'Продвинутый (Advanced)',
  'mode.professional': 'Профессиональный (Professional)',
  'mode.beginner.desc': 'Упрощённый интерфейс, готовые префабы, базовые действия и подсказки.',
  'mode.advanced.desc': 'Полноценный Event Graph, переменные, функции, физика и визуальная отладка.',
  'mode.professional.desc': 'Все инструменты 3D, Compute, XR, Lab, Shader Studio, мультиплеера и экспорта.',

  // Subsystems
  'subsystem.scene': 'Среда сцены',
  'subsystem.graphics': 'Графический бэкенд',
  'subsystem.physics': 'Физический бэкенд',
  'subsystem.compute': 'Вычислительный бэкенд',
  'subsystem.xr': 'XR-рантайм',
  'subsystem.lab': 'Среда лабораторий',
  'subsystem.edu': 'Образовательный рантайм',
  'subsystem.export': 'Система экспорта',
  'subsystem.plugin': 'Среда плагинов',

  // Performance Profiles
  'perf.title': 'Профиль производительности',
  'perf.low': 'Низкий (Мобильные / iGPU)',
  'perf.balanced': 'Сбалансированный (ПК по умолчанию)',
  'perf.high': 'Высокий (Дискретная GPU)',
  'perf.vr': 'VR (Высокий FPS, стерео)',
  'perf.resolutionScale': 'Масштаб разрешения',
  'perf.shadows': 'Динамические тени',
  'perf.reflections': 'Отражения',
  'perf.fixedStepHz': 'Шаг физики (Гц)',
  'perf.cullDistance': 'Дистанция отсечения (м)',
  'perf.applied': 'Применён профиль производительности: {profile}',

  // Capabilities
  'cap.title': 'Возможности устройства',
  'cap.webgl2': 'Рендерер WebGL2',
  'cap.webgpu': 'WebGPU и Compute Pipelines',
  'cap.wasm': 'WebAssembly',
  'cap.webxr': 'WebXR (Immersive VR)',
  'cap.input': 'Устройства ввода',
  'cap.computeBackend': 'Выбранный Compute-бэкенд',
  'cap.recommendedProfile': 'Рекомендуемый профиль',
  'cap.supported': 'Поддерживается',
  'cap.unsupported': 'Недоступно',

  // Security & Sandbox
  'sec.title': 'Безопасность скриптов и плагинов',
  'sec.trusted': 'Доверенный (полный API движка)',
  'sec.untrusted': 'Недоверенный (учебная песочница)',
  'sec.maxHookMs': 'Лимит выполнения хука (мс)',
  'sec.maxLoopIterations': 'Лимит итераций цикла',
  'sec.allowUntrustedPlugins': 'Разрешить недоверенные плагины (в песочнице)',
  'sec.permissions': 'Разрешённые возможности',
  'sec.denied': 'Доступ запрещён: {permission} ({target})',

  // Simulation
  'sim.title': 'Цикл симуляции',
  'sim.fixedStepHz': 'Фиксированный шаг (Гц)',
  'sim.maxSubSteps': 'Макс. подшагов за кадр',
  'sim.timeScale': 'Масштаб времени',
  'sim.run': 'Запуск',
  'sim.pause': 'Пауза',
  'sim.step': 'Шаг',
  'sim.reset': 'Сброс',

  // Lab & Edu
  'lab.studio': 'Студия виртуальных лабораторий',
  'lab.oscilloscope': 'Живой осциллограф',
  'lab.presets': 'Научные пресеты',
  'lab.record': 'Запись',
  'lab.stop': 'Стоп',
  'lab.clear': 'Очистить',
  'lab.annotate': 'Метка',
  'lab.exportCsv': 'Экспорт CSV',
  'lab.exportJson': 'Экспорт JSON',
  'lab.measurements': 'Измерения',
  'lab.parameters': 'Параметры эксперимента',
  'lab.stats': 'Статистика каналов',
  'edu.studio': 'Образовательная студия',
  'edu.assignments': 'Задания',
  'edu.tasks': 'Интерактивные задачи',
  'edu.verification': 'Автопроверка',
  'edu.reports': 'Отчёты и оценки',
  'edu.passed': 'Зачтено',
  'edu.inProgress': 'В процессе',
  'edu.hint': 'Подсказка',
  'edu.exportHtml': 'Отчёт HTML',
  'edu.exportJson': 'Экспорт JSON',
  'edu.exportCsv': 'Экспорт CSV',
  'edu.checkScene': 'Проверить сцену',
  'edu.loadTemplate': 'Загрузить шаблон',
  'xr.studio': 'VR / WebXR Студия',
  'xr.enter': 'Войти в VR',
  'xr.exit': 'Выйти из VR',
  'xr.emulator': 'Десктопный VR-эмулятор',
  'xr.teleport': 'Телепортация',
  'xr.grab': 'Взять / Отпустить',
  'edu.verified': 'Проверено',
  'edu.progress': 'Прогресс: {done}/{total}',
  'hub.title': 'Школьный и университетский хаб',
  'hub.classrooms': 'Классы и студенты',
  'hub.templates': 'Раздача шаблонов',
  'hub.submissions': 'Сдача работ и проверка',
  'hub.gradebook': 'Ведомость и оффлайн-режим',
  'hub.offlineMode': 'Оффлайн-режим (локально)',
  'hub.exportTemplate': 'Экспорт шаблона (.mfclass.json)',
  'hub.importTemplate': 'Импорт шаблона (.mfclass.json)',
  'hub.submitWork': 'Сдать работу (.mfsub.json)',
  'hub.importSubmissions': 'Загрузить работы (.mfsub.json)',
  'hub.exportGradebookCsv': 'Экспорт ведомости CSV',
  'hub.exportGradebookHtml': 'Печатная ведомость (HTML)',
  'hub.exportArchive': 'Резервная копия класса (.mfhub.json)',
  'hub.importArchive': 'Восстановить класс (.mfhub.json)',
  'export.pwa': 'Web / PWA (Оффлайн веб-приложение)',
  'export.mobile': 'Mobile / Touch (PWA + Capacitor Android/iOS)',
  'export.vr': 'VR / WebXR (Quest / Pico / PCVR)',
  'export.classroomOffline': 'Оффлайн-лаборатория класса (PWA + Edu HUD)',
  'collab.title': 'Совместная работа и учебные пакеты',
  'collab.packs': 'Пакеты: Физика и Химия (7–11 кл.)',
  'collab.live': 'Комната и комментарии',
  'collab.diff': 'Сравнение версий (Diff)',

  // Common UI
  'ui.language': 'Язык',
  'ui.save': 'Сохранить настройки',
  'ui.cancel': 'Отмена',
  'ui.close': 'Закрыть',
  'menu.file': 'Файл',
  'menu.edit': 'Правка',
  'menu.assets': 'Ассеты',
  'menu.plugins': 'Плагины',
  'menu.project': 'Проект',
  'tab.scene': 'Сцена',
  'tab.game': 'Игра',
  'tab.script': 'Скрипт',
  'btn.projects': 'Проекты',
  'btn.play': 'Играть',
  'btn.export': 'Экспорт',
  'mode.beginner.banner': 'Начальный режим: упрощённый интерфейс с базовыми инструментами сцены и запуска.',
  'mode.switchBtn': 'Режим и настройки',
}

export class I18nRegistry {
  private locale: LocaleCode
  private dicts: Record<string, TranslationDict>

  constructor(initialLocale: LocaleCode = 'en') {
    this.locale = initialLocale === 'ru' ? 'ru' : 'en'
    this.dicts = {
      en: { ...EN_MESSAGES },
      ru: { ...RU_MESSAGES },
    }
  }

  getLocale(): LocaleCode {
    return this.locale
  }

  setLocale(locale: string): LocaleCode {
    this.locale = locale.toLowerCase().startsWith('ru') ? 'ru' : 'en'
    return this.locale
  }

  getSupportedLocales(): LocaleCode[] {
    return ['en', 'ru']
  }

  registerMessages(locale: string, messages: TranslationDict): void {
    const code = locale.toLowerCase().startsWith('ru') ? 'ru' : 'en'
    this.dicts[code] = { ...(this.dicts[code] || {}), ...messages }
  }

  has(key: string, locale?: string): boolean {
    const code = locale ? (locale.toLowerCase().startsWith('ru') ? 'ru' : 'en') : this.locale
    return Object.prototype.hasOwnProperty.call(this.dicts[code] || {}, key)
  }

  t(key: string, params?: Record<string, string | number | boolean>, locale?: string): string {
    const code = locale ? (locale.toLowerCase().startsWith('ru') ? 'ru' : 'en') : this.locale
    const template = this.dicts[code]?.[key] ?? this.dicts.en?.[key] ?? key
    if (!params) return template
    return template.replace(/\{([a-zA-Z0-9_.-]+)\}/g, (_, k) =>
      params[k] !== undefined ? String(params[k]) : `{${k}}`,
    )
  }
}

export const defaultI18n = new I18nRegistry('en')

export function tEngine(key: string, params?: Record<string, string | number | boolean>, locale?: string): string {
  return defaultI18n.t(key, params, locale)
}
