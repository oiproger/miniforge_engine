import type { EduAssignment } from '../../../project-schema/src'

export const EDU_ASSIGNMENT_TEMPLATES: EduAssignment[] = [
  {
    id: 'tpl-pendulum-lab',
    title: 'Pendulum Period & Energy Virtual Lab',
    subject: 'Physics',
    difficulty: 'beginner',
    description:
      'Set up a pendulum apparatus in the scene, record at least 30 oscillation samples, place an experiment marker, and verify energy conservation.',
    author: 'Miniforge EduTech',
    passingScorePercent: 75,
    timeLimitSec: 900,
    showOverlayInPlay: true,
    tasks: [
      {
        id: 'task-apparatus',
        title: 'Place a Lab Apparatus or Sensor in the scene',
        description: 'Add a labApparatus or labSensor component to an entity in your 3D scene.',
        points: 25,
        required: true,
        hint: 'Open the Lab Kit panel or Add Entity -> Lab Sensor / Pendulum Rig.',
        criterion: {
          type: 'component',
          componentType: 'labSensor',
          minEntities: 1,
        },
      },
      {
        id: 'task-record-samples',
        title: 'Record at least 30 sensor samples',
        description: 'Start Play mode and let the Virtual Lab Scope record at least 30 samples on any channel (default: angle).',
        points: 35,
        required: true,
        hint: 'Click Play and verify the Virtual Lab Scope is recording.',
        criterion: {
          type: 'sensor',
          channelId: 'angle',
          sensorMetric: 'samples',
          operator: '>=',
          target: 30,
        },
      },
      {
        id: 'task-annotation',
        title: 'Add an experiment checkpoint marker',
        description: 'Click "Mark" in the Virtual Lab Scope overlay or trigger lab.annotation during the experiment.',
        points: 20,
        required: false,
        hint: 'Press the Mark button in the bottom-left Virtual Lab Scope overlay.',
        criterion: {
          type: 'event',
          eventName: 'lab.annotation',
          minCount: 1,
        },
      },
      {
        id: 'task-score-var',
        title: 'Record conclusion metric',
        description: 'Set the variable "lab_verified" to 1 (or emit via Event Graph / script) once measurements are reviewed.',
        points: 20,
        required: false,
        hint: 'Use Event Graph "Set Variable" or api.edu.reportMetric("lab_verified", 1).',
        criterion: {
          type: 'variable',
          key: 'lab_verified',
          operator: '>=',
          target: 1,
        },
      },
    ],
  },
  {
    id: 'tpl-3d-scene-basics',
    title: 'Interactive 3D Scene & Event Graph Basics',
    subject: 'Game Development / CS',
    difficulty: 'beginner',
    description:
      'Build an interactive 3D scene with lighting, a 3D UI display, an Event Graph, and reach the target score in Play mode.',
    author: 'Miniforge EduTech',
    passingScorePercent: 70,
    timeLimitSec: 1200,
    showOverlayInPlay: true,
    tasks: [
      {
        id: 'task-has-light',
        title: 'Configure Scene Lighting',
        description: 'Ensure the scene contains at least one Light component.',
        points: 20,
        required: true,
        hint: 'Use Add Entity -> Light to illuminate your scene.',
        criterion: {
          type: 'component',
          componentType: 'light',
          minEntities: 1,
        },
      },
      {
        id: 'task-has-worldui',
        title: 'Add an Interactive 3D UI Panel',
        description: 'Add a 3D UI component bound to an HTML UI asset or UI Editor Screen.',
        points: 30,
        required: true,
        hint: 'Use Add -> 3D UI and pick an HTML UI asset or UI Screen in Inspector.',
        criterion: {
          type: 'component',
          componentType: 'worldUI',
          minEntities: 1,
        },
      },
      {
        id: 'task-ui-click',
        title: 'Interact with the 3D UI in Play mode',
        description: 'Click a button or trigger an event from your 3D UI during Play mode.',
        points: 25,
        required: false,
        hint: 'Press Play and click directly on the 3D UI panel.',
        criterion: {
          type: 'event',
          eventName: 'ui3d.click',
          minCount: 1,
        },
      },
      {
        id: 'task-reach-score',
        title: 'Reach Score >= 10',
        description: 'Collect items or increment the game variable "score" to at least 10.',
        points: 25,
        required: false,
        hint: 'Collect coins or update vars.score via Event Graph.',
        criterion: {
          type: 'variable',
          key: 'score',
          operator: '>=',
          target: 10,
        },
      },
    ],
  },
  {
    id: 'tpl-vr-spatial-lab',
    title: 'VR Spatial Interaction & Teleportation',
    subject: 'XR / Spatial Computing',
    difficulty: 'intermediate',
    description:
      'Practice WebXR / Desktop VR Emulator navigation: enter VR mode, teleport inside the scene, and grab an interactive object.',
    author: 'Miniforge EduTech',
    passingScorePercent: 75,
    timeLimitSec: 600,
    showOverlayInPlay: true,
    tasks: [
      {
        id: 'task-vr-grabbable',
        title: 'Add a VR Grabbable object',
        description: 'Attach the xrGrabbable component to at least one entity in the scene.',
        points: 25,
        required: true,
        hint: 'Select an entity in Scene Hierarchy and click Add Component -> XR Grabbable.',
        criterion: {
          type: 'component',
          componentType: 'xrGrabbable',
          minEntities: 1,
        },
      },
      {
        id: 'task-vr-start',
        title: 'Launch a VR / Desktop XR Session',
        description: 'Start Play mode and enter VR mode (or Desktop VR Emulator).',
        points: 25,
        required: true,
        hint: 'Enable XR in VR Studio or click Enter VR in Play mode.',
        criterion: {
          type: 'event',
          eventName: 'xr.sessionStart',
          minCount: 1,
        },
      },
      {
        id: 'task-vr-teleport',
        title: 'Perform a VR Teleport',
        description: 'Use the teleport action (T key in Desktop VR Emulator or controller trigger) at least once.',
        points: 25,
        required: false,
        hint: 'Press T in Desktop VR Emulator to teleport forward.',
        criterion: {
          type: 'event',
          eventName: 'xr.teleport',
          minCount: 1,
        },
      },
      {
        id: 'task-vr-complete',
        title: 'Complete VR Inspection',
        description: 'Trigger the final step via Event Graph (edu.completeTask) or api.edu.completeTask("task-vr-complete").',
        points: 25,
        required: false,
        hint: 'Connect an Event Graph trigger to the edu.completeTask node.',
        criterion: {
          type: 'manual',
        },
      },
    ],
  },
]

export function cloneEduTemplate(templateId: string): EduAssignment | null {
  const tpl = EDU_ASSIGNMENT_TEMPLATES.find((t) => t.id === templateId)
  if (!tpl) return null
  return JSON.parse(JSON.stringify(tpl)) as EduAssignment
}
