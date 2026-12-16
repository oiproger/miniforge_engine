# Miniforge Engine 4.0 — Блок VI: Школьный и университетский хаб (School & University Hub)

## Назначение
Школьный и университетский хаб обеспечивает полный учебный цикл **в оффлайн-режиме (Local-First)** — для школьных компьютерных классов, вузовских лабораторий, закрытых локальных сетей и раздачи материалов без обязательного облачного сервера, а также с опциональной синхронизацией по LAN/LMS endpoint.

## Ключевые компоненты

1. **Схема проекта (`packages/project-schema/src/v4.ts`)**
   - `ClassroomHubSettings` (`enabled`, `role: 'teacher' | 'student'`, `institutionName`, `classroomId`, `classroomName`, `courseCode`, `joinCode`, `instructorName`, `templateId`, `dueDate`, `studentId`, `studentName`, `studentGroup`, `offlineMode`, `syncEndpointUrl`, `lockTemplateAssets`).
   - Неразрушающая миграция в `migrateProjectToV4()`.

2. **Ядро хаба (`packages/runtime/src/hub/index.ts`, `types.ts`)**
   - `ClassroomHubStore` — локальное хранилище классов, списков студентов, выданных шаблонов, собранных работ и очереди синхронизации.
   - `computeIntegrityHash()` — детерминированная контрольная сумма FNV-1a для проверки целостности шаблонов, работ студентов и резервных копий.
   - **Портативные оффлайн-форматы**:
     - `.mfclass.json` (`HubTemplateBundle`) — шаблон лабораторной/проекта от преподавателя с привязкой к классу, кодом подключения `MF4-XXXX`, дедлайном, режимом редактора для студента и контрольной суммой.
     - `.mfsub.json` (`HubSubmissionBundle`) — сданная работа студента с результатами автопроверки (`EduAssignmentReport`), опциональным полным снимком 3D-сцены (`projectSnapshot`) и контрольной суммой.
     - `.mfhub.json` (`HubClassroomArchive`) — полная резервная копия класса (состав, шаблоны, все работы и оценки) для переноса на флешке или между ПК преподавателей.
   - **Ведомости**: `exportGradebookCSV()` (для Excel/Moodle/LMS) и `exportGradebookHTML()` (печатная HTML-ведомость со сводной статистикой).
   - **Оффлайн-очередь синхронизации**: `enqueueSync()`, `getPendingSyncQueue()`, `flushSyncQueue()`.

3. **Интеграция в Play / HTML5 и скрипты (`packages/runtime/src/index.ts`, `education/overlay.ts`)**
   - При активной привязке проекта к классу в Play/HTML5 HUD-оверлее задания появляется кнопка **Submit (.mfsub)** для мгновенной выгрузки подписанного пакета работы.
   - В `api.edu` добавлены методы `getClassroomInfo()` и `createSubmission(options?)`.

4. **Редактор (`apps/editor/src/ClassroomHubModal.tsx`)**
   - 4 вкладки: **Classrooms & Roster**, **Distribute Templates**, **Submissions & Grading** (включая массовый импорт `.mfsub.json`, проверку целостности, выставление итоговой оценки/комментария и кнопку **Open Student 3D Scene**), **Gradebook & Offline Sync**.
