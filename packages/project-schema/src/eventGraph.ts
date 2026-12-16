// Unreal Blueprint-style visual Event Graph schema & node catalog for Miniforge Engine v1.4

export type PinType = 'exec' | 'boolean' | 'number' | 'string' | 'vec3' | 'entity' | 'array' | 'enum' | 'map' | 'object' | 'any'

export interface GraphPinDef {
  id: string
  label: string
  type: PinType
  defaultValue?: any
  options?: string[]
}

export interface GraphVariable {
  id: string
  name: string
  type: Exclude<PinType, 'exec'>
  defaultValue: any
  exposed?: boolean
  scope?: 'local' | 'vars' | 'worldState'
  enumValues?: string[]
}

export interface GraphNode {
  id: string
  type: string
  x: number
  y: number
  config?: Record<string, any>
  inputs?: Record<string, any>
}

export interface GraphEdge {
  id: string
  fromNode: string
  fromPin: string
  toNode: string
  toPin: string
}

export interface GraphFunction {
  id: string
  name: string
  inputs: { id: string; name: string; type: Exclude<PinType, 'exec'> }[]
  outputs: { id: string; name: string; type: Exclude<PinType, 'exec'> }[]
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export interface EventGraphData {
  version: 1
  variables: GraphVariable[]
  functions: GraphFunction[]
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export interface GraphNodeSpec {
  type: string
  title: string
  category:
    | 'Events'
    | 'Flow'
    | 'Variables'
    | 'Functions'
    | 'Math & Logic'
    | 'Entity'
    | 'Player & Input'
    | 'Physics'
    | 'Animation & AI'
    | 'World & FX'
    | 'Audio & UI'
    | 'Collections'
    | 'Database'
    | 'Compute'
    | 'XR / VR'
    | 'Virtual Lab'
    | 'Education'
  pure?: boolean
  color?: string
  inputs: GraphPinDef[]
  outputs: GraphPinDef[]
  keywords?: string
}

export const PIN_COLORS: Record<PinType, string> = {
  exec: '#ffffff',
  boolean: '#e5534b',
  number: '#57d163',
  string: '#e066d0',
  vec3: '#f5b82e',
  entity: '#38bdf8',
  array: '#f97316',
  enum: '#a78bfa',
  map: '#14b8a6',
  object: '#eab308',
  any: '#9aa7b8',
}

export const CATEGORY_COLORS: Record<GraphNodeSpec['category'], string> = {
  Events: '#8f2424',
  Flow: '#3b4d63',
  Variables: '#5c3b85',
  Functions: '#1f6e6e',
  'Math & Logic': '#246b3b',
  Entity: '#1e548a',
  'Player & Input': '#1f617a',
  Physics: '#3e428c',
  Collections: '#7c4a15',
  Database: '#286776',
  Compute: '#0f766e',
  'XR / VR': '#7c3aed',
  'Virtual Lab': '#0284c7',
  Education: '#059669',
  'Animation & AI': '#9a5418',
  'World & FX': '#1b6b66',
  'Audio & UI': '#7a2e5c',
}

export const UI_WIDGET_ACTIONS = [
  {
    type: 'ui.setPosition', title: 'Set UI Position',
    fields: [
      { id: 'x', label: 'X (%)', type: 'number', defaultValue: 20 },
      { id: 'y', label: 'Y (%)', type: 'number', defaultValue: 20 },
    ],
  },
  {
    type: 'ui.setSize', title: 'Set UI Size',
    fields: [
      { id: 'width', label: 'Width (%)', type: 'number', defaultValue: 30 },
      { id: 'height', label: 'Height (%)', type: 'number', defaultValue: 10 },
    ],
  },
  {
    type: 'ui.setValue', title: 'Set UI Value',
    fields: [{ id: 'value', label: 'Value', type: 'number', defaultValue: 0 }],
  },
  {
    type: 'ui.setProgressMax', title: 'Set UI Progress Maximum',
    fields: [{ id: 'max', label: 'Maximum', type: 'number', defaultValue: 100 }],
  },
  {
    type: 'ui.setOpacity', title: 'Set UI Opacity',
    fields: [{ id: 'opacity', label: 'Opacity (0–1)', type: 'number', defaultValue: 1 }],
  },
] as const

export const GRAPH_RUNTIME_EVENTS = [
  { type: 'event.animationFinished', title: 'On Animation Finished', name: 'animation.finished', fields: [
    { id: 'source', label: 'Entity', type: 'entity' },
    { id: 'clip', label: 'Clip', type: 'string' },
  ] },
  { type: 'event.navArrived', title: 'On Navigation Arrival', name: 'nav.arrived', fields: [
    { id: 'id', label: 'Agent', type: 'entity' },
  ] },
  { type: 'event.sequenceFinished', title: 'On Sequence Finished', name: 'sequence.finished', fields: [
    { id: 'assetId', label: 'Sequence', type: 'string' },
  ] },
  { type: 'event.sceneLoaded', title: 'On Scene Loaded', name: 'scene.loaded', fields: [
    { id: 'id', label: 'Scene ID', type: 'string' },
  ] },
  { type: 'event.steamLobbyInvite', title: 'On Steam Lobby Invite', name: 'steam.lobbyInvite', fields: [
    { id: 'lobbyId', label: 'Lobby ID', type: 'string' },
    { id: 'friendId', label: 'Friend ID', type: 'string' },
  ] },
  { type: 'event.onVRSessionStart', title: 'On VR Session Start', name: 'xr.sessionStart', fields: [
    { id: 'mode', label: 'Mode', type: 'string' },
  ] },
  { type: 'event.onVRSessionEnd', title: 'On VR Session End', name: 'xr.sessionEnd', fields: [
    { id: 'previousMode', label: 'Previous Mode', type: 'string' },
  ] },
  { type: 'event.onXRGrab', title: 'On XR Grab', name: 'xr.grab', fields: [
    { id: 'hand', label: 'Hand', type: 'string' },
    { id: 'entityId', label: 'Entity', type: 'entity' },
  ] },
  { type: 'event.onUI3DClick', title: 'On 3D UI Click', name: 'ui3d.click', fields: [
    { id: 'entityId', label: 'Screen Entity', type: 'entity' },
    { id: 'widgetId', label: 'Widget ID', type: 'string' },
    { id: 'action', label: 'Action', type: 'string' },
    { id: 'eventName', label: 'Event Name', type: 'string' },
  ] },
  { type: 'event.onEduTaskCompleted', title: 'On Edu Task Completed', name: 'edu.taskCompleted', fields: [
    { id: 'taskId', label: 'Task ID', type: 'string' },
    { id: 'title', label: 'Title', type: 'string' },
    { id: 'points', label: 'Points', type: 'number' },
  ] },
  { type: 'event.onEduPassed', title: 'On Edu Assignment Passed', name: 'edu.assignmentPassed', fields: [
    { id: 'assignmentId', label: 'Assignment ID', type: 'string' },
    { id: 'scorePercent', label: 'Score (%)', type: 'number' },
    { id: 'grade', label: 'Grade', type: 'string' },
  ] },
] satisfies { type: string; title: string; name: string; fields: GraphPinDef[] }[]

const dbNamePin: GraphPinDef = { id: 'db', label: 'Database name', type: 'string', defaultValue: '' }
const dbRowPin: GraphPinDef = { id: 'row', label: 'Row ID', type: 'string', defaultValue: '' }
const dbPathPin: GraphPinDef = { id: 'path', label: 'Field path', type: 'any', defaultValue: '' }
const dbValuePin: GraphPinDef = { id: 'value', label: 'Value (JSON or wire)', type: 'any', defaultValue: 'null' }

export const DB_GRAPH_NODES: GraphNodeSpec[] = [
  ...([
    ['db.list', 'List Databases', [], { id: 'names', label: 'Names', type: 'array' }],
    ['db.rows', 'List DB Rows', [dbNamePin], { id: 'rows', label: 'Rows', type: 'array' }],
    ['db.get', 'Get DB Value', [dbNamePin, dbRowPin, dbPathPin], { id: 'value', label: 'Value', type: 'any' }],
    ['db.has', 'Has DB Value', [dbNamePin, dbRowPin, dbPathPin], { id: 'found', label: 'Found', type: 'boolean' }],
  ] satisfies [string, string, GraphPinDef[], GraphPinDef][]).map(([type, title, inputs, output]): GraphNodeSpec => ({
    type, title, category: 'Database', pure: true, inputs, outputs: [output],
  })),
  ...([
    ['db.set', 'Set DB Value', [dbNamePin, dbRowPin, dbPathPin, dbValuePin]],
    ['db.delete', 'Delete DB Value', [dbNamePin, dbRowPin, dbPathPin]],
    ['db.upsertRow', 'Insert or Replace DB Row', [dbNamePin, dbRowPin, { ...dbValuePin, label: 'Row (JSON or wire)', defaultValue: '{}' }]],
    ['db.removeRow', 'Remove DB Row', [dbNamePin, dbRowPin]],
    ['db.reset', 'Reset Database', [dbNamePin]],
  ] satisfies [string, string, GraphPinDef[]][]).map(([type, title, inputs]): GraphNodeSpec => ({
    type, title, category: 'Database',
    inputs: [{ id: 'exec', label: '', type: 'exec' }, ...inputs],
    outputs: [{ id: 'exec', label: '', type: 'exec' }, { id: 'ok', label: 'Success', type: 'boolean' }],
  })),
]

export const GRAPH_NODE_CATALOG: GraphNodeSpec[] = [
  ...DB_GRAPH_NODES,
  ...GRAPH_RUNTIME_EVENTS.map(({ type, title, fields }): GraphNodeSpec => ({
    type, title, category: 'Events', inputs: [],
    outputs: [{ id: 'exec', label: '', type: 'exec' }, ...fields],
  })),
  // === EVENTS ===
  {
    type: 'event.start',
    title: 'Event On Start',
    category: 'Events',
    inputs: [],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: 'begin play init start',
  },
  {
    type: 'event.onLabThreshold',
    title: 'On Lab Sensor Threshold',
    category: 'Events',
    inputs: [
      { id: 'channel', label: 'Channel', type: 'string', defaultValue: 'sensor_1' },
      { id: 'operator', label: 'Operator', type: 'enum', defaultValue: '>=', options: ['>=', '>', '<=', '<', '=='] },
      { id: 'threshold', label: 'Threshold', type: 'number', defaultValue: 1 },
      { id: 'once', label: 'Trigger Once', type: 'boolean', defaultValue: false },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'channel', label: 'Channel', type: 'string' },
      { id: 'value', label: 'Value', type: 'number' },
      { id: 'time', label: 'Time (s)', type: 'number' },
    ],
    keywords: 'lab sensor threshold trigger oscilloscope condition chemistry physics',
  },
  {
    type: 'event.update',
    title: 'Event On Update (Tick)',
    category: 'Events',
    inputs: [],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'dt', label: 'Delta Time', type: 'number' },
    ],
    keywords: 'tick frame loop update',
  },
  {
    type: 'event.fixedUpdate',
    title: 'Event On Fixed Update',
    category: 'Events',
    inputs: [],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'dt', label: 'Delta Time', type: 'number' },
    ],
    keywords: 'physics 60hz fixed',
  },
  {
    type: 'event.triggerEnter',
    title: 'Event On Trigger Enter',
    category: 'Events',
    inputs: [],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'other', label: 'Other Entity', type: 'entity' },
    ],
    keywords: 'overlap zone enter collider',
  },
  {
    type: 'event.triggerExit',
    title: 'Event On Trigger Exit',
    category: 'Events',
    inputs: [],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'other', label: 'Other Entity', type: 'entity' },
    ],
    keywords: 'overlap zone leave exit',
  },
  {
    type: 'event.collision',
    title: 'Event On Collision Enter',
    category: 'Events',
    inputs: [],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'other', label: 'Other Entity', type: 'entity' },
    ],
    keywords: 'hit bump impact collider',
  },
  {
    type: 'event.click',
    title: 'Event On Pointer Click',
    category: 'Events',
    inputs: [],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: 'interact click mouse tap',
  },
  {
    type: 'event.custom',
    title: 'On Custom Event',
    category: 'Events',
    inputs: [{ id: 'eventName', label: 'Event Name', type: 'string', defaultValue: 'my.event' }],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'payload', label: 'Payload', type: 'any' },
    ],
    keywords: 'listen bus message',
  },
  {
    type: 'event.inputAction',
    title: 'On Input Action',
    category: 'Events',
    inputs: [{ id: 'action', label: 'Action', type: 'string', defaultValue: 'Interact' }],
    outputs: [
      { id: 'pressed', label: 'Pressed', type: 'exec' },
      { id: 'released', label: 'Released', type: 'exec' },
    ],
    keywords: 'key button keyboard press',
  },
  {
    type: 'event.enable',
    title: 'Event On Enable',
    category: 'Events',
    inputs: [],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'event.disable',
    title: 'Event On Disable',
    category: 'Events',
    inputs: [],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'event.destroy',
    title: 'Event On Destroy',
    category: 'Events',
    inputs: [],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },

  // === FLOW CONTROL ===
  {
    type: 'flow.branch',
    title: 'Branch (If)',
    category: 'Flow',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'condition', label: 'Condition', type: 'boolean', defaultValue: true },
    ],
    outputs: [
      { id: 'true', label: 'True', type: 'exec' },
      { id: 'false', label: 'False', type: 'exec' },
    ],
    keywords: 'if else condition',
  },
  {
    type: 'flow.sequence',
    title: 'Sequence',
    category: 'Flow',
    inputs: [{ id: 'exec', label: '', type: 'exec' }],
    outputs: [
      { id: 'then0', label: 'Then 0', type: 'exec' },
      { id: 'then1', label: 'Then 1', type: 'exec' },
      { id: 'then2', label: 'Then 2', type: 'exec' },
    ],
    keywords: 'order chain multi',
  },
  {
    type: 'flow.forLoop',
    title: 'For Loop',
    category: 'Flow',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'first', label: 'First Index', type: 'number', defaultValue: 0 },
      { id: 'last', label: 'Last Index', type: 'number', defaultValue: 5 },
    ],
    outputs: [
      { id: 'body', label: 'Loop Body', type: 'exec' },
      { id: 'index', label: 'Index', type: 'number' },
      { id: 'completed', label: 'Completed', type: 'exec' },
    ],
    keywords: 'repeat iterate count',
  },
  {
    type: 'flow.delay',
    title: 'Delay',
    category: 'Flow',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'duration', label: 'Seconds', type: 'number', defaultValue: 1 },
    ],
    outputs: [{ id: 'completed', label: 'Completed', type: 'exec' }],
    keywords: 'wait timer sleep timeout',
  },
  {
    type: 'flow.doOnce',
    title: 'Do Once',
    category: 'Flow',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'reset', label: 'Reset', type: 'exec' },
    ],
    outputs: [{ id: 'completed', label: 'Completed', type: 'exec' }],
    keywords: 'once single trigger',
  },
  {
    type: 'flow.flipFlop',
    title: 'Flip Flop',
    category: 'Flow',
    inputs: [{ id: 'exec', label: '', type: 'exec' }],
    outputs: [
      { id: 'a', label: 'A', type: 'exec' },
      { id: 'b', label: 'B', type: 'exec' },
      { id: 'isA', label: 'Is A', type: 'boolean' },
    ],
    keywords: 'toggle switch alternate',
  },
  {
    type: 'flow.gate',
    title: 'Gate',
    category: 'Flow',
    inputs: [
      { id: 'enter', label: 'Enter', type: 'exec' },
      { id: 'open', label: 'Open', type: 'exec' },
      { id: 'close', label: 'Close', type: 'exec' },
      { id: 'toggle', label: 'Toggle', type: 'exec' },
      { id: 'startClosed', label: 'Start Closed', type: 'boolean', defaultValue: false },
    ],
    outputs: [{ id: 'exit', label: 'Exit', type: 'exec' }],
  },
  {
    type: 'flow.emitEvent',
    title: 'Emit Event',
    category: 'Flow',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'eventName', label: 'Event Name', type: 'string', defaultValue: 'my.event' },
      { id: 'payload', label: 'Payload', type: 'any', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: 'broadcast dispatch message',
  },
  {
    type: 'flow.print',
    title: 'Print / Log',
    category: 'Flow',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'value', label: 'Message', type: 'any', defaultValue: 'Hello from Event Graph' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: 'debug console log',
  },

  // === VARIABLES & FUNCTIONS ===
  {
    type: 'var.get',
    title: 'Get Variable',
    category: 'Variables',
    pure: true,
    inputs: [],
    outputs: [{ id: 'value', label: 'Value', type: 'any' }],
    keywords: 'read variable',
  },
  {
    type: 'var.set',
    title: 'Set Variable',
    category: 'Variables',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'value', label: 'Value', type: 'any', defaultValue: 0 },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'value', label: 'Value', type: 'any' },
    ],
    keywords: 'write assign variable',
  },
  {
    type: 'vars.get',
    title: 'Get HUD Var (api.vars)',
    category: 'Variables',
    pure: true,
    inputs: [
      { id: 'key', label: 'Key', type: 'string', defaultValue: 'score' },
      { id: 'fallback', label: 'Fallback', type: 'any', defaultValue: 0 },
    ],
    outputs: [{ id: 'value', label: 'Value', type: 'any' }],
  },
  {
    type: 'vars.set',
    title: 'Set HUD Var (api.vars)',
    category: 'Variables',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'key', label: 'Key', type: 'string', defaultValue: 'score' },
      { id: 'value', label: 'Value', type: 'any', defaultValue: 0 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'worldState.get',
    title: 'Get WorldState',
    category: 'Variables',
    pure: true,
    inputs: [
      { id: 'key', label: 'Key', type: 'string', defaultValue: 'day' },
      { id: 'fallback', label: 'Fallback', type: 'any', defaultValue: 1 },
    ],
    outputs: [{ id: 'value', label: 'Value', type: 'any' }],
  },
  {
    type: 'worldState.set',
    title: 'Set WorldState',
    category: 'Variables',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'key', label: 'Key', type: 'string', defaultValue: 'day' },
      { id: 'value', label: 'Value', type: 'any', defaultValue: 1 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'func.entry',
    title: 'Function Entry',
    category: 'Functions',
    inputs: [],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'func.return',
    title: 'Return Node',
    category: 'Functions',
    inputs: [{ id: 'exec', label: '', type: 'exec' }],
    outputs: [],
  },
  {
    type: 'func.call',
    title: 'Call Function',
    category: 'Functions',
    inputs: [{ id: 'exec', label: '', type: 'exec' }],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },

  // === MATH, LOGIC & STRINGS ===
  {
    type: 'math.op',
    title: 'Math Operation',
    category: 'Math & Logic',
    pure: true,
    inputs: [
      { id: 'a', label: 'A', type: 'number', defaultValue: 0 },
      { id: 'b', label: 'B', type: 'number', defaultValue: 1 },
    ],
    outputs: [{ id: 'result', label: 'Result', type: 'number' }],
    keywords: 'add subtract multiply divide modulo power min max + - * /',
  },
  {
    type: 'math.clamp',
    title: 'Clamp',
    category: 'Math & Logic',
    pure: true,
    inputs: [
      { id: 'value', label: 'Value', type: 'number', defaultValue: 0.5 },
      { id: 'min', label: 'Min', type: 'number', defaultValue: 0 },
      { id: 'max', label: 'Max', type: 'number', defaultValue: 1 },
    ],
    outputs: [{ id: 'result', label: 'Result', type: 'number' }],
  },
  {
    type: 'math.lerp',
    title: 'Lerp',
    category: 'Math & Logic',
    pure: true,
    inputs: [
      { id: 'a', label: 'A', type: 'number', defaultValue: 0 },
      { id: 'b', label: 'B', type: 'number', defaultValue: 1 },
      { id: 'alpha', label: 'Alpha', type: 'number', defaultValue: 0.5 },
    ],
    outputs: [{ id: 'result', label: 'Result', type: 'number' }],
  },
  {
    type: 'math.random',
    title: 'Random Range',
    category: 'Math & Logic',
    pure: true,
    inputs: [
      { id: 'min', label: 'Min', type: 'number', defaultValue: 0 },
      { id: 'max', label: 'Max', type: 'number', defaultValue: 1 },
    ],
    outputs: [{ id: 'result', label: 'Value', type: 'number' }],
  },
  {
    type: 'logic.compare',
    title: 'Compare',
    category: 'Math & Logic',
    pure: true,
    inputs: [
      { id: 'a', label: 'A', type: 'any', defaultValue: 0 },
      { id: 'b', label: 'B', type: 'any', defaultValue: 0 },
    ],
    outputs: [{ id: 'result', label: 'Result', type: 'boolean' }],
    keywords: 'equals greater less == != > < >= <=',
  },
  {
    type: 'logic.bool',
    title: 'Boolean Logic',
    category: 'Math & Logic',
    pure: true,
    inputs: [
      { id: 'a', label: 'A', type: 'boolean', defaultValue: false },
      { id: 'b', label: 'B', type: 'boolean', defaultValue: false },
    ],
    outputs: [{ id: 'result', label: 'Result', type: 'boolean' }],
    keywords: 'and or not xor',
  },
  {
    type: 'logic.select',
    title: 'Select (Ternary)',
    category: 'Math & Logic',
    pure: true,
    inputs: [
      { id: 'cond', label: 'Pick A', type: 'boolean', defaultValue: true },
      { id: 'a', label: 'A', type: 'any', defaultValue: 1 },
      { id: 'b', label: 'B', type: 'any', defaultValue: 0 },
    ],
    outputs: [{ id: 'result', label: 'Result', type: 'any' }],
  },
  {
    type: 'str.concat',
    title: 'Append String',
    category: 'Math & Logic',
    pure: true,
    inputs: [
      { id: 'a', label: 'A', type: 'string', defaultValue: '' },
      { id: 'b', label: 'B', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'result', label: 'Result', type: 'string' }],
  },
  {
    type: 'vec3.make',
    title: 'Make Vec3',
    category: 'Math & Logic',
    pure: true,
    inputs: [
      { id: 'x', label: 'X', type: 'number', defaultValue: 0 },
      { id: 'y', label: 'Y', type: 'number', defaultValue: 0 },
      { id: 'z', label: 'Z', type: 'number', defaultValue: 0 },
    ],
    outputs: [{ id: 'vec', label: 'Vec3', type: 'vec3' }],
  },
  {
    type: 'vec3.break',
    title: 'Break Vec3',
    category: 'Math & Logic',
    pure: true,
    inputs: [{ id: 'vec', label: 'Vec3', type: 'vec3', defaultValue: [0, 0, 0] }],
    outputs: [
      { id: 'x', label: 'X', type: 'number' },
      { id: 'y', label: 'Y', type: 'number' },
      { id: 'z', label: 'Z', type: 'number' },
    ],
  },
  {
    type: 'vec3.math',
    title: 'Vec3 Math',
    category: 'Math & Logic',
    pure: true,
    inputs: [
      { id: 'a', label: 'A', type: 'vec3', defaultValue: [0, 0, 0] },
      { id: 'b', label: 'B', type: 'vec3', defaultValue: [0, 0, 0] },
      { id: 'scalar', label: 'Scalar', type: 'number', defaultValue: 1 },
    ],
    outputs: [
      { id: 'vec', label: 'Vec3', type: 'vec3' },
      { id: 'distance', label: 'Distance', type: 'number' },
    ],
    keywords: 'vector add sub scale distance normalize',
  },

  // === ENTITY & TRANSFORM ===
  {
    type: 'entity.self',
    title: 'Get Self Entity',
    category: 'Entity',
    pure: true,
    inputs: [],
    outputs: [
      { id: 'id', label: 'Self ID', type: 'entity' },
      { id: 'position', label: 'Position', type: 'vec3' },
      { id: 'time', label: 'Game Time', type: 'number' },
    ],
  },
  {
    type: 'entity.findByTag',
    title: 'Find Entities By Tag',
    category: 'Entity',
    pure: true,
    inputs: [{ id: 'tag', label: 'Tag', type: 'string', defaultValue: 'player' }],
    outputs: [
      { id: 'id', label: 'First Entity', type: 'entity' },
      { id: 'entities', label: 'All Entities', type: 'array' },
      { id: 'count', label: 'Count', type: 'number' },
    ],
  },
  {
    type: 'entity.getPos',
    title: 'Get Entity Position',
    category: 'Entity',
    pure: true,
    inputs: [{ id: 'id', label: 'Entity ID', type: 'entity', defaultValue: '' }],
    outputs: [{ id: 'position', label: 'Position', type: 'vec3' }],
  },
  {
    type: 'entity.setPos',
    title: 'Set Entity Position',
    category: 'Entity',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity ID', type: 'entity', defaultValue: '' },
      { id: 'position', label: 'Position', type: 'vec3', defaultValue: [0, 0, 0] },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'entity.setRot',
    title: 'Set Entity Rotation',
    category: 'Entity',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity ID', type: 'entity', defaultValue: '' },
      { id: 'rotation', label: 'Euler (rad)', type: 'vec3', defaultValue: [0, 0, 0] },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'entity.setActive',
    title: 'Set Entity Active',
    category: 'Entity',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity ID', type: 'entity', defaultValue: '' },
      { id: 'active', label: 'Active', type: 'boolean', defaultValue: true },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'entity.spawnPrefab',
    title: 'Spawn Prefab',
    category: 'Entity',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'assetId', label: 'Prefab ID', type: 'string', defaultValue: '' },
      { id: 'position', label: 'Position', type: 'vec3', defaultValue: [0, 0, 0] },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'spawnedId', label: 'Spawned ID', type: 'entity' },
    ],
  },
  {
    type: 'entity.destroy',
    title: 'Destroy Entity',
    category: 'Entity',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity ID', type: 'entity', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'scene.load',
    title: 'Load Scene',
    category: 'Entity',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'sceneId', label: 'Scene ID', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },

  // === PLAYER, INPUT & CAMERA ===
  {
    type: 'input.pressed',
    title: 'Is Input Pressed',
    category: 'Player & Input',
    pure: true,
    inputs: [{ id: 'action', label: 'Action', type: 'string', defaultValue: 'Jump' }],
    outputs: [{ id: 'pressed', label: 'Pressed', type: 'boolean' }],
  },
  {
    type: 'input.move',
    title: 'Get Move Input',
    category: 'Player & Input',
    pure: true,
    inputs: [],
    outputs: [
      { id: 'x', label: 'Move X', type: 'number' },
      { id: 'z', label: 'Move Z', type: 'number' },
    ],
  },
  {
    type: 'player.info',
    title: 'Get Player Info',
    category: 'Player & Input',
    pure: true,
    inputs: [],
    outputs: [
      { id: 'id', label: 'Player ID', type: 'entity' },
      { id: 'position', label: 'Position', type: 'vec3' },
      { id: 'grounded', label: 'Is Grounded', type: 'boolean' },
      { id: 'sprinting', label: 'Is Sprinting', type: 'boolean' },
    ],
  },
  {
    type: 'player.teleport',
    title: 'Teleport Player',
    category: 'Player & Input',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'position', label: 'Position', type: 'vec3', defaultValue: [0, 2, 0] },
      { id: 'yawDelta', label: 'Yaw Delta', type: 'number', defaultValue: 0 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'player.setSpeed',
    title: 'Set Player Speed',
    category: 'Player & Input',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'speed', label: 'Speed', type: 'number', defaultValue: 5 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'camera.info',
    title: 'Get Camera Info',
    category: 'Player & Input',
    pure: true,
    inputs: [],
    outputs: [
      { id: 'position', label: 'Position', type: 'vec3' },
      { id: 'forward', label: 'Forward', type: 'vec3' },
      { id: 'fov', label: 'FOV', type: 'number' },
    ],
  },
  {
    type: 'camera.shake',
    title: 'Camera Shake',
    category: 'Player & Input',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'intensity', label: 'Intensity', type: 'number', defaultValue: 0.35 },
      { id: 'duration', label: 'Duration', type: 'number', defaultValue: 0.4 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'camera.lookAt',
    title: 'Camera Look At',
    category: 'Player & Input',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'target', label: 'Target', type: 'vec3', defaultValue: [0, 0, 0] },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },

  // === PHYSICS ===
  {
    type: 'physics.raycast',
    title: 'Physics Raycast',
    category: 'Physics',
    pure: true,
    inputs: [
      { id: 'origin', label: 'Origin', type: 'vec3', defaultValue: [0, 1, 0] },
      { id: 'direction', label: 'Direction', type: 'vec3', defaultValue: [0, -1, 0] },
      { id: 'exclude', label: 'Excluded Entities', type: 'array' },
      { id: 'length', label: 'Length', type: 'number', defaultValue: 10 },
    ],
    outputs: [
      { id: 'hit', label: 'Hit', type: 'boolean' },
      { id: 'id', label: 'Entity ID', type: 'entity' },
      { id: 'distance', label: 'Distance', type: 'number' },
      { id: 'point', label: 'Point', type: 'vec3' },
      { id: 'normal', label: 'Normal', type: 'vec3' },
      { id: 'normalAvailable', label: 'Normal Available', type: 'boolean' },
    ],
  },
  {
    type: 'physics.impulse',
    title: 'Apply Impulse',
    category: 'Physics',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity ID', type: 'entity', defaultValue: '' },
      { id: 'impulse', label: 'Impulse', type: 'vec3', defaultValue: [0, 5, 0] },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'physics.setVelocity',
    title: 'Set Velocity',
    category: 'Physics',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity ID', type: 'entity', defaultValue: '' },
      { id: 'velocity', label: 'Velocity', type: 'vec3', defaultValue: [0, 0, 0] },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },

  // === ANIMATION & NAV AI ===
  {
    type: 'anim.play',
    title: 'Play Animation',
    category: 'Animation & AI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity ID', type: 'entity', defaultValue: '' },
      { id: 'clip', label: 'Clip Name', type: 'string', defaultValue: 'Idle' },
      { id: 'loop', label: 'Loop', type: 'boolean', defaultValue: true },
      { id: 'speed', label: 'Speed', type: 'number', defaultValue: 1 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'anim.crossfade',
    title: 'Crossfade Animation',
    category: 'Animation & AI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity ID', type: 'entity', defaultValue: '' },
      { id: 'clip', label: 'Clip Name', type: 'string', defaultValue: 'Walk' },
      { id: 'duration', label: 'Blend (s)', type: 'number', defaultValue: 0.25 },
      { id: 'loop', label: 'Loop', type: 'boolean', defaultValue: true },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'anim.getBonePos',
    title: 'Get Bone Position',
    category: 'Animation & AI',
    pure: true,
    inputs: [
      { id: 'id', label: 'Entity ID', type: 'entity', defaultValue: '' },
      { id: 'bone', label: 'Bone Name', type: 'string', defaultValue: 'RightHand' },
    ],
    outputs: [{ id: 'position', label: 'Position', type: 'vec3' }],
  },
  {
    type: 'nav.moveAgent',
    title: 'Move NavAgent',
    category: 'Animation & AI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity ID', type: 'entity', defaultValue: '' },
      { id: 'goal', label: 'Goal', type: 'vec3', defaultValue: [0, 0, 0] },
      { id: 'speed', label: 'Speed', type: 'number', defaultValue: 2.8 },
      { id: 'walkClip', label: 'Walk Clip', type: 'string', defaultValue: 'Walk' },
      { id: 'idleClip', label: 'Idle Clip', type: 'string', defaultValue: 'Idle' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'nav.stopAgent',
    title: 'Stop NavAgent',
    category: 'Animation & AI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity ID', type: 'entity', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'nav.isMoving',
    title: 'Is NavAgent Moving',
    category: 'Animation & AI',
    pure: true,
    inputs: [{ id: 'id', label: 'Entity ID', type: 'entity', defaultValue: '' }],
    outputs: [{ id: 'moving', label: 'Moving', type: 'boolean' }],
  },

  // === WORLD, MATERIALS, LIGHTS & FX ===
  {
    type: 'mat.getSurfaceAt',
    title: 'Get Surface Material At',
    category: 'World & FX',
    pure: true,
    inputs: [
      { id: 'position', label: 'Position', type: 'vec3', defaultValue: [0, 1, 0] },
      { id: 'maxDist', label: 'Max Dist', type: 'number', defaultValue: 3 },
    ],
    outputs: [
      { id: 'materialName', label: 'Material Name', type: 'string' },
      { id: 'entityId', label: 'Entity ID', type: 'entity' },
      { id: 'isTerrain', label: 'Is Terrain', type: 'boolean' },
      { id: 'layerIndex', label: 'Layer Index', type: 'number' },
    ],
  },
  {
    type: 'mat.setColor',
    title: 'Set Material Color',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity ID', type: 'entity', defaultValue: '' },
      { id: 'color', label: 'Hex Color', type: 'string', defaultValue: '#ffaa33' },
      { id: 'opacity', label: 'Opacity', type: 'number', defaultValue: 1 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'mat.setEmissive',
    title: 'Set Material Emissive',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity ID', type: 'entity', defaultValue: '' },
      { id: 'color', label: 'Hex Color', type: 'string', defaultValue: '#ffdd66' },
      { id: 'intensity', label: 'Intensity', type: 'number', defaultValue: 1.5 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'light.setIntensity',
    title: 'Set Light Intensity',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Light ID', type: 'entity', defaultValue: '' },
      { id: 'intensity', label: 'Intensity', type: 'number', defaultValue: 2 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'light.setFlashlight',
    title: 'Set Flashlight',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'enabled', label: 'Enabled', type: 'boolean', defaultValue: true },
      { id: 'intensity', label: 'Intensity', type: 'number', defaultValue: 3 },
      { id: 'range', label: 'Range', type: 'number', defaultValue: 20 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'env.setFog',
    title: 'Set Environment Fog',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'density', label: 'Density', type: 'number', defaultValue: 0.02 },
      { id: 'color', label: 'Color', type: 'string', defaultValue: '#9ab2c4' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'fx.particleBurst',
    title: 'Burst 3D Particles',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Emitter ID', type: 'entity', defaultValue: '' },
      { id: 'count', label: 'Count', type: 'number', defaultValue: 24 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'fx.decalSpawn',
    title: 'Spawn 3D Decal',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'position', label: 'Position', type: 'vec3', defaultValue: [0, 0.02, 0] },
      { id: 'color', label: 'Color', type: 'string', defaultValue: '#222222' },
      { id: 'lifetime', label: 'Lifetime (s)', type: 'number', defaultValue: 15 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'tween.moveTo',
    title: 'Tween Move To',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity ID', type: 'entity', defaultValue: '' },
      { id: 'target', label: 'Target Pos', type: 'vec3', defaultValue: [0, 2, 0] },
      { id: 'duration', label: 'Duration (s)', type: 'number', defaultValue: 0.6 },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'finished', label: 'Finished', type: 'exec' },
    ],
  },

  // === AUDIO, UI, SAVE & PLATFORM ===
  {
    type: 'audio.play',
    title: 'Play Audio',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'assetId', label: 'Audio ID', type: 'string', defaultValue: '' },
      { id: 'volume', label: 'Volume', type: 'number', defaultValue: 1 },
      { id: 'pitch', label: 'Pitch', type: 'number', defaultValue: 1 },
      { id: 'loop', label: 'Loop', type: 'boolean', defaultValue: false },
      { id: 'spatial', label: 'Spatial', type: 'boolean', defaultValue: false },
      { id: 'position', label: 'Position', type: 'vec3', defaultValue: [0, 0, 0] },
      { id: 'bus', label: 'Bus', type: 'string', defaultValue: 'sfx', options: ['sfx', 'ambient', 'ui'] },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'handle', label: 'Handle', type: 'string' },
    ],
  },
  ...[
    ['steam.listLobbies', 'Steam List Lobbies'],
    ['steam.inviteFriends', 'Steam Invite Friends'],
    ['steam.relayStatus', 'Steam Relay Status'],
  ].map(([type, title]): GraphNodeSpec => ({
    type, title, category: 'World & FX',
    inputs: [{ id: 'exec', label: '', type: 'exec' }],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Result', type: 'any' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  })),
  {
    type: 'net.status', title: 'Network Status', category: 'World & FX', pure: true,
    inputs: [],
    outputs: [
      { id: 'connected', label: 'Connected', type: 'boolean' },
      { id: 'peers', label: 'Peers', type: 'array' },
      { id: 'room', label: 'Room', type: 'string' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'steam.pendingInvite', title: 'Steam Pending Lobby Invite', category: 'World & FX', pure: true,
    inputs: [],
    outputs: [
      { id: 'pending', label: 'Pending', type: 'boolean' },
      { id: 'lobbyId', label: 'Lobby ID', type: 'string' },
      { id: 'friendId', label: 'Friend ID', type: 'string' },
    ],
  },
  {
    type: 'nav.findPath', title: 'Find Navigation Path', category: 'Animation & AI', pure: true,
    inputs: [
      { id: 'start', label: 'Start', type: 'vec3', defaultValue: [0, 0, 0] },
      { id: 'goal', label: 'Goal', type: 'vec3', defaultValue: [0, 0, 0] },
      { id: 'zone', label: 'Zone ID', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'path', label: 'Path', type: 'array' }],
  },
  ...[
    ['anim.pause', 'Pause Animation'],
    ['anim.resume', 'Resume Animation'],
    ['anim.stop', 'Stop Animation'],
  ].map(([type, title]): GraphNodeSpec => ({
    type, title, category: 'Animation & AI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity', type: 'entity', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  })),
  ...UI_WIDGET_ACTIONS.map(({ type, title, fields }): GraphNodeSpec => ({
    type,
    title,
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Widget ID', type: 'string', defaultValue: '' },
      ...fields,
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  })),
  {
    type: 'ui.bindValue', title: 'Bind UI Value', category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Widget ID', type: 'string', defaultValue: '' },
      { id: 'variable', label: 'Variable', type: 'string', defaultValue: 'health' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'ui.setColors', title: 'Set UI Colors', category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Widget ID', type: 'string', defaultValue: '' },
      { id: 'color', label: 'Text color', type: 'string', defaultValue: '#ffffff' },
      { id: 'background', label: 'Background', type: 'string', defaultValue: 'transparent' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'ui.getValue', title: 'Get UI Value', category: 'Audio & UI',
    pure: true,
    inputs: [
      { id: 'id', label: 'Widget ID', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'value', label: 'Value', type: 'number' }],
  },
  {
    type: 'ui.hasWidget', title: 'UI Widget Exists', category: 'Audio & UI',
    pure: true,
    inputs: [
      { id: 'id', label: 'Widget ID', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'value', label: 'Value', type: 'boolean' }],
  },
  {
    type: 'ui.isWidgetVisible', title: 'Is UI Widget Visible', category: 'Audio & UI',
    pure: true,
    inputs: [{ id: 'id', label: 'Widget ID', type: 'string', defaultValue: '' }],
    outputs: [{ id: 'visible', label: 'Visible', type: 'boolean' }],
  },
  {
    type: 'ui.current', title: 'Get Active UI Screen', category: 'Audio & UI',
    pure: true, inputs: [],
    outputs: [{ id: 'screenId', label: 'Screen ID', type: 'string' }],
  },
  {
    type: 'ui.open',
    title: 'Open UI Screen',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'screenId', label: 'Screen ID', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'ui.close',
    title: 'Close UI Screen',
    category: 'Audio & UI',
    inputs: [{ id: 'exec', label: '', type: 'exec' }],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'ui.back',
    title: 'UI Back',
    category: 'Audio & UI',
    inputs: [{ id: 'exec', label: '', type: 'exec' }],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'ui.mount',
    title: 'Mount HTML UI',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Mount ID', type: 'string', defaultValue: 'hud_custom' },
      { id: 'html', label: 'HTML', type: 'string', defaultValue: '<div class="mf-box">Hello HUD</div>' },
      { id: 'css', label: 'CSS', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'ui.unmount',
    title: 'Unmount HTML UI',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Mount ID', type: 'string', defaultValue: 'hud_custom' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'ui.setHtml',
    title: 'Set UI HTML',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Widget / Mount ID', type: 'string', defaultValue: 'hud_custom' },
      { id: 'html', label: 'HTML', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'ui.setBlur',
    title: 'Set UI Backdrop Blur',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Element ID', type: 'string', defaultValue: 'hud_custom' },
      { id: 'blurPx', label: 'Blur (px)', type: 'number', defaultValue: 8 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'ui.createScreen',
    title: 'Create UI Screen',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Screen ID', type: 'string', defaultValue: 'win_custom' },
      { id: 'name', label: 'Name', type: 'string', defaultValue: 'Custom Screen' },
      { id: 'background', label: 'Background', type: 'string', defaultValue: 'rgba(10,14,20,0.72)' },
      { id: 'modal', label: 'Modal', type: 'boolean', defaultValue: false },
      { id: 'openNow', label: 'Open Now', type: 'boolean', defaultValue: true },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'screenId', label: 'Screen ID', type: 'string' },
    ],
  },
  {
    type: 'ui.removeScreen',
    title: 'Remove UI Screen',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'screenId', label: 'Screen ID', type: 'string', defaultValue: 'win_custom' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'ui.createWidget',
    title: 'Create UI Widget',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Widget ID', type: 'string', defaultValue: 'lbl_info' },
      { id: 'screenId', label: 'Screen ID', type: 'string', defaultValue: '' },
      { id: 'parentId', label: 'Parent Widget', type: 'string', defaultValue: '' },
      { id: 'asset', label: 'Image / HTML Asset', type: 'string', defaultValue: '' },
      { id: 'event', label: 'Click Event', type: 'string', defaultValue: '' },
      { id: 'widgetType', label: 'Widget Type', type: 'string', defaultValue: 'label', options: ['label', 'counter', 'button', 'progress', 'panel', 'blur', 'container', 'image', 'html'] },
      { id: 'text', label: 'Text', type: 'string', defaultValue: 'Hello!' },
      { id: 'x', label: 'X', type: 'number', defaultValue: 24 },
      { id: 'y', label: 'Y', type: 'number', defaultValue: 24 },
      { id: 'anchor', label: 'Anchor', type: 'string', defaultValue: 'top-left', options: ['top-left', 'top-center', 'top-right', 'center-left', 'center', 'center-right', 'bottom-left', 'bottom-center', 'bottom-right'] },
      { id: 'action', label: 'Button Action', type: 'string', defaultValue: 'event', options: ['event', 'open', 'back', 'close', 'play', 'pause', 'retry', 'reward', 'language', 'input'] },
      { id: 'target', label: 'Action Target', type: 'string', defaultValue: '' },
      { id: 'color', label: 'Color', type: 'string', defaultValue: '#ffffff' },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'widgetId', label: 'Widget ID', type: 'string' },
    ],
  },
  {
    type: 'ui.updateWidget',
    title: 'Update UI Widget',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Widget ID', type: 'string', defaultValue: 'lbl_info' },
      { id: 'text', label: 'Text', type: 'string', defaultValue: '' },
      { id: 'value', label: 'Bar Value', type: 'number', defaultValue: 100 },
      { id: 'color', label: 'Color', type: 'string', defaultValue: '' },
      { id: 'visible', label: 'Visible', type: 'boolean', defaultValue: true },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'ui.removeWidget',
    title: 'Remove UI Widget',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Widget ID', type: 'string', defaultValue: 'lbl_info' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'ui.setText',
    title: 'Set UI Text',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Widget ID', type: 'string', defaultValue: 'lbl_info' },
      { id: 'text', label: 'Text', type: 'string', defaultValue: 'Updated' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'ui.setVisible',
    title: 'Set UI Visible',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Widget ID', type: 'string', defaultValue: 'lbl_info' },
      { id: 'visible', label: 'Visible', type: 'boolean', defaultValue: true },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'audio.stop',
    title: 'Stop Sound',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'handle', label: 'Handle', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'audio.stopAll',
    title: 'Stop All Sounds',
    category: 'Audio & UI',
    inputs: [{ id: 'exec', label: '', type: 'exec' }],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'audio.setVolume',
    title: 'Set Sound Volume',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'handle', label: 'Handle', type: 'string', defaultValue: '' },
      { id: 'volume', label: 'Volume', type: 'number', defaultValue: 1 },
      { id: 'fade', label: 'Fade (s)', type: 'number', defaultValue: 0 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'audio.setBusVolume',
    title: 'Set Audio Bus Volume',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'bus', label: 'Audio Bus', type: 'string', defaultValue: 'master', options: ['master', 'music', 'sfx', 'ambience', 'ui'] },
      { id: 'volume', label: 'Volume', type: 'number', defaultValue: 1 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'dialogue.start',
    title: 'Start Dialogue',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'assetId', label: 'Dialogue Asset ID', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'dialogue.stop',
    title: 'Stop Dialogue',
    category: 'Audio & UI',
    inputs: [{ id: 'exec', label: '', type: 'exec' }],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'quest.getStatus',
    title: 'Get Quest Status',
    category: 'Audio & UI',
    pure: true,
    inputs: [{ id: 'questId', label: 'Quest ID', type: 'string', defaultValue: '' }],
    outputs: [{ id: 'status', label: 'Status', type: 'string' }],
  },
  {
    type: 'quest.setStatus',
    title: 'Set Quest Status',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'questId', label: 'Quest ID', type: 'string', defaultValue: '' },
      { id: 'status', label: 'Quest Status', type: 'string', defaultValue: 'active', options: ['inactive', 'active', 'completed', 'failed'] },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'sequencer.play',
    title: 'Play Cutscene Sequence',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'assetId', label: 'Sequence Asset ID', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'sequencer.stop',
    title: 'Stop Cutscene Sequence',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'assetId', label: 'Sequence Asset ID', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'fx.particlePlay',
    title: 'Play Particle Emitter',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity', type: 'entity', defaultValue: 'self' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'fx.particleStop',
    title: 'Stop Particle Emitter',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity', type: 'entity', defaultValue: 'self' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'light.setGlow',
    title: 'Set Light Fog Glow',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Light Entity', type: 'entity', defaultValue: 'self' },
      { id: 'glow', label: 'Glow', type: 'number', defaultValue: 1.5 },
      { id: 'falloff', label: 'Falloff', type: 'number', defaultValue: 1.2 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'nav.setObstacle',
    title: 'Set NavGrid Obstacle',
    category: 'Animation & AI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'center', label: 'Center', type: 'vec3', defaultValue: [0, 0, 0] },
      { id: 'radius', label: 'Radius', type: 'number', defaultValue: 1.5 },
      { id: 'blocked', label: 'Blocked', type: 'boolean', defaultValue: true },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'touch.setVisible',
    title: 'Set Touch Controls Visible',
    category: 'Player & Input',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'visible', label: 'Visible', type: 'boolean', defaultValue: true },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'input.pointer', title: 'Pointer Position', category: 'Player & Input', pure: true, inputs: [],
    outputs: [
      { id: 'x', label: 'X (px)', type: 'number' },
      { id: 'y', label: 'Y (px)', type: 'number' },
      { id: 'xPercent', label: 'X (%)', type: 'number' },
      { id: 'yPercent', label: 'Y (%)', type: 'number' },
      { id: 'inside', label: 'Inside Viewport', type: 'boolean' },
    ],
  },
  {
    type: 'entity.getWorldTransform', title: 'Get Entity World Transform', category: 'Entity', pure: true,
    inputs: [{ id: 'id', label: 'Entity', type: 'entity', defaultValue: '' }],
    outputs: [
      { id: 'position', label: 'World Position', type: 'vec3' },
      { id: 'rotation', label: 'World Rotation (quaternion)', type: 'array' },
      { id: 'scale', label: 'World Scale', type: 'vec3' },
      { id: 'found', label: 'Found', type: 'boolean' },
    ],
  },
  {
    type: 'entity.setParent', title: 'Set Entity Parent', category: 'Entity',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity', type: 'entity', defaultValue: '' },
      { id: 'parent', label: 'Parent (empty to detach)', type: 'entity', defaultValue: '' },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'updated', label: 'Updated', type: 'boolean' },
    ],
  },
  {
    type: 'entity.setScale', title: 'Set Entity Local Scale', category: 'Entity',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity', type: 'entity', defaultValue: '' },
      { id: 'scale', label: 'Local Scale', type: 'vec3', defaultValue: [1, 1, 1] },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'net.getSyncedField', title: 'Read Network Sync Field', category: 'World & FX', pure: true,
    inputs: [
      { id: 'id', label: 'Entity', type: 'entity', defaultValue: '' },
      { id: 'path', label: 'Sync Path', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'value', label: 'Value', type: 'any' }],
  },
  {
    type: 'net.setSyncedField', title: 'Write Network Sync Field', category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity', type: 'entity', defaultValue: '' },
      { id: 'path', label: 'Sync Path', type: 'string', defaultValue: '' },
      { id: 'value', label: 'Value', type: 'any' },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'updated', label: 'Updated', type: 'boolean' },
    ],
  },
  {
    type: 'net.discoverLan', title: 'Discover LAN Games', category: 'World & FX',
    inputs: [{ id: 'exec', label: '', type: 'exec' }],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Games', type: 'array' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'mat.set', title: 'Set Entity Material', category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity', type: 'entity', defaultValue: '' },
      { id: 'materialId', label: 'Material ID', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'graphics.setPostProcess', title: 'Set Post Processing Options', category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'options', label: 'Options', type: 'object' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'audio.setPosition', title: 'Set Spatial Audio Position', category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'handle', label: 'Handle', type: 'string', defaultValue: '' },
      { id: 'position', label: 'Position', type: 'vec3', defaultValue: [0, 0, 0] },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  ...[
    ['audio.setSpeed', 'Set Audio Speed', 'Speed', 1],
    ['audio.setLowpass', 'Set Audio Lowpass', 'Frequency (Hz)', 20000],
  ].map(([type, title, label, value]): GraphNodeSpec => ({
    type: String(type), title: String(title), category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'handle', label: 'Handle', type: 'string', defaultValue: '' },
      { id: 'value', label: String(label), type: 'number', defaultValue: value },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  })),
  {
    type: 'camera.screenToRay',
    title: 'Screen To Ray',
    category: 'Player & Input',
    pure: true,
    inputs: [
      { id: 'x', label: 'X (px)', type: 'number', defaultValue: 0 },
      { id: 'y', label: 'Y (px)', type: 'number', defaultValue: 0 },
    ],
    outputs: [
      { id: 'origin', label: 'Origin', type: 'vec3' },
      { id: 'direction', label: 'Direction', type: 'vec3' },
    ],
  },
  {
    type: 'scene.current',
    title: 'Get Active Scene',
    category: 'Entity',
    pure: true,
    inputs: [],
    outputs: [{ id: 'id', label: 'Scene ID', type: 'string' }],
  },
  {
    type: 'ui.sendEvent',
    title: 'Send Event to HTML Widget',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Widget ID', type: 'string', defaultValue: '' },
      { id: 'name', label: 'Event Name', type: 'string', defaultValue: '' },
      { id: 'payload', label: 'Payload', type: 'any' },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'sent', label: 'Sent', type: 'boolean' },
    ],
  },
  {
    type: 'ui.patchWidget',
    title: 'Patch UI Widget',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Widget ID', type: 'string', defaultValue: '' },
      { id: 'patch', label: 'Properties', type: 'any' },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'updated', label: 'Updated', type: 'boolean' },
    ],
  },
  {
    type: 'terrain.layerAt',
    title: 'Terrain Layer at Point',
    category: 'World & FX',
    pure: true,
    inputs: [{ id: 'position', label: 'Position', type: 'vec3', defaultValue: [0, 0, 0] }],
    outputs: [
      { id: 'found', label: 'Found', type: 'boolean' },
      { id: 'height', label: 'Height', type: 'number' },
      { id: 'layerIndex', label: 'Layer Index', type: 'number' },
      { id: 'materialId', label: 'Material ID', type: 'string' },
      { id: 'weights', label: 'Layer Weights', type: 'array' },
    ],
  },
  {
    type: 'camera.worldToScreen',
    title: 'World To Screen 2D',
    category: 'Player & Input',
    pure: true,
    inputs: [{ id: 'position', label: 'World Pos', type: 'vec3', defaultValue: [0, 0, 0] }],
    outputs: [
      { id: 'x', label: 'Screen X (px)', type: 'number' },
      { id: 'y', label: 'Screen Y (px)', type: 'number' },
      { id: 'xPercent', label: 'Screen X (%)', type: 'number' },
      { id: 'yPercent', label: 'Screen Y (%)', type: 'number' },
      { id: 'depth', label: 'Depth', type: 'number' },
      { id: 'visible', label: 'Visible', type: 'boolean' },
    ],
  },
  {
    type: 'tween.scaleTo',
    title: 'Tween Scale To',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity', type: 'entity', defaultValue: 'self' },
      { id: 'target', label: 'Target Scale', type: 'vec3', defaultValue: [1.5, 1.5, 1.5] },
      { id: 'duration', label: 'Duration (s)', type: 'number', defaultValue: 0.4 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'fx.setShader',
    title: 'Set Entity Shader',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity', type: 'entity', defaultValue: 'self' },
      { id: 'shader', label: 'Shader ID / Name', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'fx.setShaderUniform',
    title: 'Set Shader Uniform',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'target', label: 'Entity or Shader', type: 'string', defaultValue: 'self' },
      { id: 'name', label: 'Uniform Name', type: 'string', defaultValue: 'u_speed' },
      { id: 'value', label: 'Value', type: 'any', defaultValue: 1.0 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'event.netRpc',
    title: 'On Net RPC',
    category: 'Events',
    inputs: [{ id: 'name', label: 'RPC Name', type: 'string', defaultValue: 'damage' }],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'sender', label: 'Sender Peer', type: 'string' },
      { id: 'payload', label: 'Payload', type: 'any' },
    ],
  },
  {
    type: 'event.peerJoin',
    title: 'On Player Joined',
    category: 'Events',
    inputs: [],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'peerId', label: 'Peer ID', type: 'string' },
    ],
  },
  {
    type: 'event.peerLeave',
    title: 'On Player Left',
    category: 'Events',
    inputs: [],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'peerId', label: 'Peer ID', type: 'string' },
    ],
  },
  {
    type: 'steam.unlockAchievement',
    title: 'Steam Unlock Achievement',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Achievement ID', type: 'string', defaultValue: 'ACH_FIRST_WIN' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'steam.setRichPresence',
    title: 'Steam Set Rich Presence',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'key', label: 'Key', type: 'string', defaultValue: 'status' },
      { id: 'value', label: 'Value', type: 'string', defaultValue: 'In Lobby' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'steam.createLobby',
    title: 'Steam Create Lobby',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'name', label: 'Lobby Name', type: 'string', defaultValue: 'My Lobby' },
      { id: 'maxMembers', label: 'Max Players', type: 'number', defaultValue: 4 },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Result', type: 'any' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'steam.joinLobby',
    title: 'Steam Join Lobby',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'lobbyId', label: 'Lobby ID / Name', type: 'string', defaultValue: '' },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Result', type: 'any' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'steam.leaveLobby',
    title: 'Steam Leave Lobby',
    category: 'World & FX',
    inputs: [{ id: 'exec', label: '', type: 'exec' }],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Result', type: 'any' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'steam.cloudSave',
    title: 'Steam Cloud Save',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'filename', label: 'Filename', type: 'string', defaultValue: 'save.json' },
      { id: 'data', label: 'Data', type: 'string', defaultValue: '{}' },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Result', type: 'any' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'steam.cloudRead',
    title: 'Steam Cloud Read',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'filename', label: 'Filename', type: 'string', defaultValue: 'save.json' },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Data', type: 'string' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'steam.cloudDelete',
    title: 'Steam Cloud Delete',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'filename', label: 'Filename', type: 'string', defaultValue: 'save.json' },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Result', type: 'any' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'compute.run',
    title: 'Run Compute Shader',
    category: 'Compute',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'asset', label: 'Compute Asset', type: 'string', defaultValue: '' },
      { id: 'passes', label: 'Passes', type: 'number', defaultValue: 1 },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Duration (ms)', type: 'number' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
    keywords: 'compute webgpu wgsl shader dispatch run 3d simulation',
  },
  {
    type: 'compute.setUniform',
    title: 'Set Compute Uniform',
    category: 'Compute',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'asset', label: 'Compute Asset', type: 'string', defaultValue: '' },
      { id: 'name', label: 'Uniform Name', type: 'string', defaultValue: 'dt' },
      { id: 'value', label: 'Value', type: 'number', defaultValue: 0.016 },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'OK', type: 'boolean' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
    keywords: 'compute uniform param shader',
  },
  {
    type: 'compute.reset',
    title: 'Reset Compute Asset',
    category: 'Compute',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'asset', label: 'Compute Asset', type: 'string', defaultValue: '' },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'OK', type: 'boolean' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
    keywords: 'compute reset buffer clear',
  },
  {
    type: 'compute.applyToScene',
    title: 'Apply Compute 3D to Scene',
    category: 'Compute',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'asset', label: 'Compute Asset', type: 'string', defaultValue: '' },
      { id: 'tag', label: 'Entity Tag', type: 'string', defaultValue: 'compute_particle' },
      { id: 'binding', label: 'Binding', type: 'number', defaultValue: 1 },
      { id: 'scale', label: 'Scale', type: 'number', defaultValue: 4 },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Updated', type: 'number' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
    keywords: 'compute 3d particles entities scene position apply',
  },
  {
    type: 'compute.getBackend',
    title: 'Get Compute Backend',
    category: 'Compute',
    pure: true,
    inputs: [],
    outputs: [{ id: 'backend', label: 'Backend', type: 'string' }],
    keywords: 'compute webgpu cpu backend capability',
  },
  {
    type: 'xr.enterVR',
    title: 'Enter VR / XR Session',
    category: 'XR / VR',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'emulator', label: 'Use Desktop Emulator', type: 'boolean', defaultValue: true },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'XR Mode', type: 'string' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
    keywords: 'vr xr webxr enter session headset emulator',
  },
  {
    type: 'xr.exitVR',
    title: 'Exit VR / XR Session',
    category: 'XR / VR',
    inputs: [{ id: 'exec', label: '', type: 'exec' }],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'OK', type: 'boolean' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
    keywords: 'vr xr webxr exit leave session',
  },
  {
    type: 'xr.teleport',
    title: 'XR Teleport Rig',
    category: 'XR / VR',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'target', label: 'Target Position', type: 'vec3', defaultValue: [0, 0, 0] },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: 'vr xr teleport rig locomotion move',
  },
  {
    type: 'xr.setPanelText',
    title: 'XR Set 3D Panel Text',
    category: 'XR / VR',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'entity', label: 'Panel Entity', type: 'entity', defaultValue: '' },
      { id: 'text', label: 'Text', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: 'vr xr panel ui 3d text label',
  },
  {
    type: 'xr.isActive',
    title: 'Is VR / XR Active',
    category: 'XR / VR',
    pure: true,
    inputs: [],
    outputs: [
      { id: 'active', label: 'Active', type: 'boolean' },
      { id: 'mode', label: 'Mode', type: 'string' },
    ],
    keywords: 'vr xr active session mode status',
  },
  {
    type: 'xr.getControllerPose',
    title: 'Get XR Controller Pose',
    category: 'XR / VR',
    pure: true,
    inputs: [
      { id: 'hand', label: 'Hand', type: 'enum', defaultValue: 'right', options: ['left', 'right'] },
    ],
    outputs: [
      { id: 'position', label: 'Position', type: 'vec3' },
      { id: 'trigger', label: 'Trigger', type: 'number' },
      { id: 'grip', label: 'Grip', type: 'number' },
      { id: 'grabbed', label: 'Grabbed ID', type: 'string' },
    ],
    keywords: 'vr xr controller hand pose trigger grip grab',
  },
  {
    type: 'lab.recordSample',
    title: 'Lab Record Sample',
    category: 'Virtual Lab',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'channel', label: 'Channel', type: 'string', defaultValue: 'sensor_1' },
      { id: 'value', label: 'Value', type: 'number', defaultValue: 0 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: 'lab sensor record sample oscilloscope data telemetry',
  },
  {
    type: 'lab.startRecording',
    title: 'Lab Start Recording',
    category: 'Virtual Lab',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'resetTime', label: 'Reset Time', type: 'boolean', defaultValue: false },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: 'lab start recording experiment logger',
  },
  {
    type: 'lab.stopRecording',
    title: 'Lab Stop Recording',
    category: 'Virtual Lab',
    inputs: [{ id: 'exec', label: '', type: 'exec' }],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: 'lab stop pause recording experiment logger',
  },
  {
    type: 'lab.addAnnotation',
    title: 'Lab Add Marker',
    category: 'Virtual Lab',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'label', label: 'Label', type: 'string', defaultValue: 'Event' },
      { id: 'channel', label: 'Channel', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: 'lab marker annotation note timestamp event',
  },
  {
    type: 'lab.getLatest',
    title: 'Lab Get Latest Value',
    category: 'Virtual Lab',
    pure: true,
    inputs: [
      { id: 'channel', label: 'Channel', type: 'string', defaultValue: 'sensor_1' },
    ],
    outputs: [
      { id: 'value', label: 'Value', type: 'number' },
      { id: 'mean', label: 'Mean', type: 'number' },
      { id: 'count', label: 'Samples', type: 'number' },
    ],
    keywords: 'lab sensor latest value mean stats oscilloscope',
  },
  {
    type: 'lab.isRecording',
    title: 'Lab Is Recording',
    category: 'Virtual Lab',
    pure: true,
    inputs: [],
    outputs: [
      { id: 'recording', label: 'Recording', type: 'boolean' },
      { id: 'time', label: 'Elapsed (s)', type: 'number' },
    ],
    keywords: 'lab recording status elapsed time',
  },
  {
    type: 'lab.setParameter',
    title: 'Lab Set Parameter',
    category: 'Virtual Lab',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'key', label: 'Parameter Key', type: 'string', defaultValue: 'length' },
      { id: 'value', label: 'Value', type: 'number', defaultValue: 1 },
      { id: 'entity', label: 'Apparatus Entity', type: 'entity', defaultValue: '' },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'ok', label: 'Updated', type: 'boolean' },
    ],
    keywords: 'lab apparatus parameter preset chemistry physics configure',
  },
  {
    type: 'lab.resetExperiment',
    title: 'Lab Reset Experiment',
    category: 'Virtual Lab',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'entity', label: 'Apparatus Entity', type: 'entity', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: 'lab reset experiment clear data restart apparatus',
  },
  {
    type: 'lab.loadPreset',
    title: 'Lab Load Preset',
    category: 'Virtual Lab',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      {
        id: 'preset',
        label: 'Preset',
        type: 'enum',
        defaultValue: 'pendulum',
        options: [
          'pendulum',
          'spring-mass',
          'rc-circuit',
          'projectile',
          'archimedes',
          'diffraction',
          'solution-evaporation',
          'acid-base-titration',
          'chemical-kinetics',
          'galvanic-cell',
        ],
      },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'ok', label: 'Loaded', type: 'boolean' },
    ],
    keywords: 'lab preset load solver pendulum chemistry physics',
  },
  {
    type: 'edu.completeTask',
    title: 'Edu Complete Task',
    category: 'Education',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'taskId', label: 'Task ID', type: 'string', defaultValue: 'task-1' },
      { id: 'note', label: 'Note', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: 'education assignment task complete step lesson grade',
  },
  {
    type: 'edu.reportMetric',
    title: 'Edu Report Metric',
    category: 'Education',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'key', label: 'Metric Key', type: 'string', defaultValue: 'lab_verified' },
      { id: 'value', label: 'Value', type: 'number', defaultValue: 1 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: 'education metric score report variable grade assignment',
  },
  {
    type: 'edu.getProgress',
    title: 'Edu Get Progress',
    category: 'Education',
    pure: true,
    inputs: [],
    outputs: [
      { id: 'percent', label: 'Percent', type: 'number' },
      { id: 'score', label: 'Points', type: 'number' },
      { id: 'passed', label: 'Passed', type: 'boolean' },
    ],
    keywords: 'education progress percent score passed assignment status',
  },
  {
    type: 'edu.isPassed',
    title: 'Edu Is Passed',
    category: 'Education',
    pure: true,
    inputs: [],
    outputs: [{ id: 'passed', label: 'Passed', type: 'boolean' }],
    keywords: 'education passed grade check assignment complete',
  },
  {
    type: 'edu.getScore',
    title: 'Edu Get Score',
    category: 'Education',
    pure: true,
    inputs: [],
    outputs: [{ id: 'score', label: 'Points', type: 'number' }],
    keywords: 'education score points grade assignment',
  },
  {
    type: 'ui3d.setText',
    title: '3D UI Set Text',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'entity', label: 'Screen Entity', type: 'entity', defaultValue: '' },
      { id: 'widgetId', label: 'Widget ID', type: 'string', defaultValue: 'status' },
      { id: 'text', label: 'Text', type: 'string', defaultValue: 'Ready' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: '3d ui world screen text label update diegetic',
  },
  {
    type: 'ui3d.setValue',
    title: '3D UI Set Value',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'entity', label: 'Screen Entity', type: 'entity', defaultValue: '' },
      { id: 'widgetId', label: 'Widget ID', type: 'string', defaultValue: 'slider_1' },
      { id: 'value', label: 'Value', type: 'any', defaultValue: 0 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: '3d ui world screen slider toggle input value',
  },
  {
    type: 'ui3d.appendLog',
    title: '3D UI Append Log',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'entity', label: 'Screen Entity', type: 'entity', defaultValue: '' },
      { id: 'line', label: 'Line', type: 'string', defaultValue: 'Measurement logged' },
      { id: 'widgetId', label: 'Log Widget ID', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: '3d ui world terminal console log append scroll',
  },
  {
    type: 'ui3d.getValue',
    title: '3D UI Get Value',
    category: 'Audio & UI',
    pure: true,
    inputs: [
      { id: 'entity', label: 'Screen Entity', type: 'entity', defaultValue: '' },
      { id: 'widgetId', label: 'Widget ID', type: 'string', defaultValue: 'slider_1' },
    ],
    outputs: [
      { id: 'value', label: 'Value', type: 'any' },
    ],
    keywords: '3d ui world screen read value slider input toggle',
  },
  {
    type: 'ui3d.setVisible',
    title: '3D UI Set Visible',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'entity', label: 'Screen Entity', type: 'entity', defaultValue: '' },
      { id: 'visible', label: 'Visible', type: 'boolean', defaultValue: true },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'ok', label: 'Updated', type: 'boolean' },
    ],
    keywords: '3d ui world screen show hide visible toggle panel',
  },
  {
    type: 'ui3d.setSourceScreen',
    title: '3D UI Set Source Screen',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'entity', label: 'Screen Entity', type: 'entity', defaultValue: '' },
      { id: 'screenId', label: 'UI Screen ID', type: 'string', defaultValue: 'playing' },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'ok', label: 'Updated', type: 'boolean' },
    ],
    keywords: '3d ui world screen switch source uiScreen panel page',
  },
  {
    type: 'engine.setTimeScale',
    title: 'Engine Set Time Scale',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'scale', label: 'Time Scale', type: 'number', defaultValue: 1 },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'scale', label: 'Active Scale', type: 'number' },
    ],
    keywords: 'engine time scale slow motion fast forward speed pause clock',
  },
  {
    type: 'steam.listCloudFiles',
    title: 'Steam List Cloud Files',
    category: 'World & FX',
    inputs: [{ id: 'exec', label: '', type: 'exec' }],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Files', type: 'any' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'steam.readStat',
    title: 'Steam Read Stat',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'name', label: 'Stat Name', type: 'string', defaultValue: 'kills' },
      { id: 'floatingPoint', label: 'Float', type: 'boolean', defaultValue: false },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Value', type: 'number' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'steam.writeStat',
    title: 'Steam Write Stat',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'name', label: 'Stat Name', type: 'string', defaultValue: 'kills' },
      { id: 'value', label: 'Value', type: 'number', defaultValue: 0 },
      { id: 'floatingPoint', label: 'Float', type: 'boolean', defaultValue: false },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Result', type: 'boolean' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'steam.clearAchievement',
    title: 'Steam Clear Achievement',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Achievement ID', type: 'string', defaultValue: 'ACH_FIRST_WIN' },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Result', type: 'boolean' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'steam.queryAchievement',
    title: 'Steam Query Achievement',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Achievement ID', type: 'string', defaultValue: 'ACH_FIRST_WIN' },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Unlocked', type: 'boolean' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'steam.isDlcInstalled',
    title: 'Steam Is DLC Installed',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'appId', label: 'DLC AppID', type: 'number', defaultValue: 0 },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Installed', type: 'boolean' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'steam.clearRichPresence',
    title: 'Steam Clear Rich Presence',
    category: 'World & FX',
    inputs: [{ id: 'exec', label: '', type: 'exec' }],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'steam.setLobbyData',
    title: 'Steam Set Lobby Data',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'key', label: 'Key', type: 'string', defaultValue: 'map' },
      { id: 'value', label: 'Value', type: 'string', defaultValue: '' },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Result', type: 'boolean' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'steam.getUserName',
    pure: true,
    title: 'Steam User Name',
    category: 'World & FX',
    inputs: [],
    outputs: [{ id: 'name', label: 'Name', type: 'string' }],
  },
  {
    type: 'event.netChat',
    title: 'On Net Chat',
    category: 'Events',
    inputs: [],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'sender', label: 'Sender', type: 'string' },
      { id: 'text', label: 'Message', type: 'string' },
    ],
  },
  {
    type: 'net.hostLan',
    title: 'Net Host LAN Server',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'room', label: 'Room Name', type: 'string', defaultValue: 'lobby-1' },
      { id: 'port', label: 'Port', type: 'number', defaultValue: 8765 },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Result', type: 'any' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'net.sendChat',
    title: 'Net Send Chat',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'text', label: 'Message', type: 'string', defaultValue: 'Hello!' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'net.setEntityVar',
    title: 'Net Set Entity Var',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity', type: 'entity', defaultValue: 'self' },
      { id: 'key', label: 'Property Key', type: 'string', defaultValue: 'hp' },
      { id: 'value', label: 'Value', type: 'any', defaultValue: 100 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'net.getEntityVar',
    pure: true,
    title: 'Net Get Entity Var',
    category: 'World & FX',
    inputs: [
      { id: 'id', label: 'Entity', type: 'entity', defaultValue: 'self' },
      { id: 'key', label: 'Property Key', type: 'string', defaultValue: 'hp' },
      { id: 'fallback', label: 'Default', type: 'any', defaultValue: 0 },
    ],
    outputs: [{ id: 'value', label: 'Value', type: 'any' }],
  },
  {
    type: 'net.sendRpc',
    title: 'Send Net RPC',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'name', label: 'RPC Name', type: 'string', defaultValue: 'damage' },
      { id: 'payload', label: 'Payload', type: 'any', defaultValue: '' },
      { id: 'target', label: 'Target', type: 'string', defaultValue: 'all', options: ['all', 'others', 'host'] },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'net.connect',
    title: 'Net Join Room',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'mode', label: 'Transport', type: 'string', defaultValue: '', options: ['', 'client-server-ws', 'p2p-webrtc', 'steam-p2p', 'singleplayer', 'local-splitscreen'] },
      { id: 'room', label: 'Room Code', type: 'string', defaultValue: 'lobby-1' },
      { id: 'url', label: 'Server URL', type: 'string', defaultValue: 'ws://localhost:8765' },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Result', type: 'any' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'net.disconnect',
    title: 'Net Disconnect',
    category: 'World & FX',
    inputs: [{ id: 'exec', label: '', type: 'exec' }],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'net.isHost',
    pure: true,
    title: 'Net Is Host',
    category: 'World & FX',
    inputs: [],
    outputs: [{ id: 'isHost', label: 'Is Host', type: 'boolean' }],
  },
  {
    type: 'net.peerId',
    pure: true,
    title: 'Net Peer ID',
    category: 'World & FX',
    inputs: [],
    outputs: [{ id: 'peerId', label: 'Peer ID', type: 'string' }],
  },
  {
    type: 'net.playerCount',
    pure: true,
    title: 'Net Player Count',
    category: 'World & FX',
    inputs: [],
    outputs: [{ id: 'count', label: 'Players', type: 'number' }],
  },
  {
    type: 'input.gamepadAxis',
    pure: true,
    title: 'Gamepad Axis',
    category: 'Player & Input',
    inputs: [
      { id: 'axis', label: 'Axis (0:LX 1:LY 2:RX 3:RY)', type: 'number', defaultValue: 0 },
      { id: 'pad', label: 'Gamepad Index', type: 'number', defaultValue: 0 },
    ],
    outputs: [{ id: 'value', label: 'Value', type: 'number' }],
  },
  {
    type: 'input.gamepadButton',
    pure: true,
    title: 'Gamepad Button',
    category: 'Player & Input',
    inputs: [
      { id: 'button', label: 'Button (0..15)', type: 'number', defaultValue: 0 },
      { id: 'pad', label: 'Gamepad Index', type: 'number', defaultValue: 0 },
    ],
    outputs: [{ id: 'pressed', label: 'Pressed', type: 'boolean' }],
  },
  {
    type: 'input.gamepadConnected',
    pure: true,
    title: 'Gamepad Connected',
    category: 'Player & Input',
    inputs: [{ id: 'pad', label: 'Gamepad Index', type: 'number', defaultValue: 0 }],
    outputs: [{ id: 'connected', label: 'Connected', type: 'boolean' }],
  },
  {
    type: 'anim.setParam',
    title: 'Anim Set Parameter',
    category: 'Animation & AI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity', type: 'entity', defaultValue: 'self' },
      { id: 'name', label: 'Param Name', type: 'string', defaultValue: 'speed' },
      { id: 'value', label: 'Value', type: 'any', defaultValue: 0 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'anim.setTrigger',
    title: 'Anim Set Trigger',
    category: 'Animation & AI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity', type: 'entity', defaultValue: 'self' },
      { id: 'name', label: 'Trigger Name', type: 'string', defaultValue: 'jump' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'anim.playState',
    title: 'Anim Play State',
    category: 'Animation & AI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'id', label: 'Entity', type: 'entity', defaultValue: 'self' },
      { id: 'state', label: 'State Name', type: 'string', defaultValue: 'Idle' },
      { id: 'blendTime', label: 'Blend (s)', type: 'number', defaultValue: 0.2 },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'anim.getState',
    pure: true,
    title: 'Anim Get State',
    category: 'Animation & AI',
    inputs: [{ id: 'id', label: 'Entity', type: 'entity', defaultValue: 'self' }],
    outputs: [{ id: 'state', label: 'State', type: 'string' }],
  },
  {
    type: 'fx.setShaderColor',
    title: 'Set Shader Color Uniform',
    category: 'World & FX',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'target', label: 'Entity or Shader', type: 'string', defaultValue: 'self' },
      { id: 'name', label: 'Uniform Name', type: 'string', defaultValue: 'u_color' },
      { id: 'color', label: 'Hex Color', type: 'string', defaultValue: '#38bdf8' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
  },
  {
    type: 'save.saveSlot',
    title: 'Save Game Slot',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'slot', label: 'Slot Name', type: 'string', defaultValue: 'autosave' },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Result', type: 'any' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'save.loadSlot',
    title: 'Load Game Slot',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'slot', label: 'Slot Name', type: 'string', defaultValue: 'autosave' },
    ],
    outputs: [
      { id: 'exec', label: 'Started', type: 'exec' },
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'failed', label: 'Failed', type: 'exec' },
      { id: 'result', label: 'Result', type: 'any' },
      { id: 'error', label: 'Error', type: 'string' },
    ],
  },
  {
    type: 'platform.ad',
    title: 'Show Rewarded / Interstitial Ad',
    category: 'Audio & UI',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'rewarded', label: 'Rewarded', type: 'boolean', defaultValue: false },
    ],
    outputs: [
      { id: 'completed', label: 'Completed', type: 'exec' },
      { id: 'success', label: 'Success', type: 'boolean' },
    ],
  },
  // === Hierarchy & Component Nodes (v2.5) ===
  {
    type: 'entity.findByName',
    title: 'Find Entity By Name',
    category: 'Entity',
    pure: true,
    inputs: [{ id: 'name', label: 'Name', type: 'string', defaultValue: '' }],
    outputs: [
      { id: 'entity', label: 'Entity', type: 'entity' },
      { id: 'found', label: 'Found', type: 'boolean' },
    ],
    keywords: 'find entity name search lookup reference',
  },
  {
    type: 'entity.findByComponent',
    title: 'Find Entity By Component',
    category: 'Entity',
    pure: true,
    inputs: [{ id: 'componentType', label: 'Component Type', type: 'string', defaultValue: 'light' }],
    outputs: [
      { id: 'entity', label: 'First Entity', type: 'entity' },
      { id: 'entities', label: 'All Entities', type: 'array' },
      { id: 'count', label: 'Count', type: 'number' },
    ],
    keywords: 'find entity type component light collider audio behavior',
  },
  {
    type: 'entity.getParent',
    title: 'Get Parent Entity',
    category: 'Entity',
    pure: true,
    inputs: [{ id: 'entity', label: 'Entity', type: 'entity', defaultValue: '' }],
    outputs: [
      { id: 'parent', label: 'Parent', type: 'entity' },
      { id: 'hasParent', label: 'Has Parent', type: 'boolean' },
    ],
    keywords: 'parent hierarchy transform root',
  },
  {
    type: 'entity.getChildByName',
    title: 'Get Child By Name',
    category: 'Entity',
    pure: true,
    inputs: [
      { id: 'entity', label: 'Parent Entity', type: 'entity', defaultValue: '' },
      { id: 'name', label: 'Child Name', type: 'string', defaultValue: '' },
    ],
    outputs: [
      { id: 'child', label: 'Child', type: 'entity' },
      { id: 'found', label: 'Found', type: 'boolean' },
    ],
    keywords: 'child hierarchy find nested subentity',
  },
  {
    type: 'entity.getChildren',
    title: 'Get Children',
    category: 'Entity',
    pure: true,
    inputs: [{ id: 'entity', label: 'Parent Entity', type: 'entity', defaultValue: '' }],
    outputs: [
      { id: 'children', label: 'Children', type: 'array' },
      { id: 'count', label: 'Count', type: 'number' },
    ],
    keywords: 'children hierarchy array list subentities',
  },
  {
    type: 'entity.hasComponent',
    title: 'Has Component',
    category: 'Entity',
    pure: true,
    inputs: [
      { id: 'entity', label: 'Entity', type: 'entity', defaultValue: '' },
      { id: 'componentType', label: 'Component Type', type: 'string', defaultValue: 'light' },
    ],
    outputs: [{ id: 'result', label: 'Has Component', type: 'boolean' }],
    keywords: 'has component check type',
  },
  {
    type: 'entity.getComponentProp',
    title: 'Get Component Property',
    category: 'Entity',
    pure: true,
    inputs: [
      { id: 'entity', label: 'Entity', type: 'entity', defaultValue: '' },
      { id: 'componentType', label: 'Component Type', type: 'string', defaultValue: 'light' },
      { id: 'property', label: 'Property', type: 'string', defaultValue: 'intensity' },
      { id: 'fallback', label: 'Fallback', type: 'any', defaultValue: '' },
    ],
    outputs: [
      { id: 'value', label: 'Value', type: 'any' },
      { id: 'found', label: 'Found', type: 'boolean' },
    ],
    keywords: 'get component property field read',
  },
  {
    type: 'entity.setComponentProp',
    title: 'Set Component Property',
    category: 'Entity',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'entity', label: 'Entity', type: 'entity', defaultValue: '' },
      { id: 'componentType', label: 'Component Type', type: 'string', defaultValue: 'light' },
      { id: 'property', label: 'Property', type: 'string', defaultValue: 'intensity' },
      { id: 'value', label: 'Value', type: 'any', defaultValue: '' },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'updated', label: 'Updated', type: 'boolean' },
    ],
    keywords: 'set component property field write modify',
  },

  // === Collections: Array, Map, Object, Enum (v2.5) ===
  {
    type: 'array.make',
    title: 'Make Array',
    category: 'Collections',
    pure: true,
    inputs: [{ id: 'itemsJson', label: 'JSON / CSV', type: 'string', defaultValue: '[]' }],
    outputs: [{ id: 'array', label: 'Array', type: 'array' }],
    keywords: 'array list create make',
  },
  {
    type: 'array.get',
    title: 'Array Get',
    category: 'Collections',
    pure: true,
    inputs: [
      { id: 'array', label: 'Array', type: 'array' },
      { id: 'index', label: 'Index', type: 'number', defaultValue: 0 },
    ],
    outputs: [{ id: 'value', label: 'Item', type: 'any' }],
    keywords: 'array get index element',
  },
  {
    type: 'array.set',
    title: 'Array Set',
    category: 'Collections',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'array', label: 'Array', type: 'array' },
      { id: 'index', label: 'Index', type: 'number', defaultValue: 0 },
      { id: 'value', label: 'Value', type: 'any', defaultValue: '' },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'array', label: 'Array', type: 'array' },
    ],
    keywords: 'array set replace index',
  },
  {
    type: 'array.push',
    title: 'Array Push',
    category: 'Collections',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'array', label: 'Array', type: 'array' },
      { id: 'value', label: 'Item', type: 'any', defaultValue: '' },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'array', label: 'Array', type: 'array' },
      { id: 'length', label: 'Length', type: 'number' },
    ],
    keywords: 'array push append add item',
  },
  {
    type: 'array.removeAt',
    title: 'Array Remove At',
    category: 'Collections',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'array', label: 'Array', type: 'array' },
      { id: 'index', label: 'Index', type: 'number', defaultValue: 0 },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'array', label: 'Array', type: 'array' },
      { id: 'removed', label: 'Removed', type: 'any' },
    ],
    keywords: 'array remove delete splice index',
  },
  {
    type: 'array.length',
    title: 'Array Length',
    category: 'Collections',
    pure: true,
    inputs: [{ id: 'array', label: 'Array', type: 'array' }],
    outputs: [{ id: 'length', label: 'Length', type: 'number' }],
    keywords: 'array length count size',
  },
  {
    type: 'array.contains',
    title: 'Array Contains',
    category: 'Collections',
    pure: true,
    inputs: [
      { id: 'array', label: 'Array', type: 'array' },
      { id: 'value', label: 'Item', type: 'any', defaultValue: '' },
    ],
    outputs: [
      { id: 'result', label: 'Contains', type: 'boolean' },
      { id: 'index', label: 'Index', type: 'number' },
    ],
    keywords: 'array contains includes find index',
  },
  {
    type: 'array.forEach',
    title: 'For Each (Array)',
    category: 'Collections',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'array', label: 'Array', type: 'array' },
    ],
    outputs: [
      { id: 'loopBody', label: 'Loop Body', type: 'exec' },
      { id: 'element', label: 'Element', type: 'any' },
      { id: 'index', label: 'Index', type: 'number' },
      { id: 'completed', label: 'Completed', type: 'exec' },
    ],
    keywords: 'array foreach loop iterate elements',
  },
  {
    type: 'map.make',
    title: 'Make Map',
    category: 'Collections',
    pure: true,
    inputs: [{ id: 'json', label: 'Initial JSON', type: 'string', defaultValue: '{}' }],
    outputs: [{ id: 'map', label: 'Map', type: 'map' }],
    keywords: 'map dictionary create make',
  },
  {
    type: 'map.get',
    title: 'Map Get',
    category: 'Collections',
    pure: true,
    inputs: [
      { id: 'map', label: 'Map', type: 'map' },
      { id: 'key', label: 'Key', type: 'string', defaultValue: '' },
      { id: 'fallback', label: 'Fallback', type: 'any', defaultValue: '' },
    ],
    outputs: [
      { id: 'value', label: 'Value', type: 'any' },
      { id: 'hasKey', label: 'Has Key', type: 'boolean' },
    ],
    keywords: 'map dictionary get lookup key',
  },
  {
    type: 'map.set',
    title: 'Map Set',
    category: 'Collections',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'map', label: 'Map', type: 'map' },
      { id: 'key', label: 'Key', type: 'string', defaultValue: '' },
      { id: 'value', label: 'Value', type: 'any', defaultValue: '' },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'map', label: 'Map', type: 'map' },
    ],
    keywords: 'map dictionary set put key value',
  },
  {
    type: 'map.delete',
    title: 'Map Delete',
    category: 'Collections',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'map', label: 'Map', type: 'map' },
      { id: 'key', label: 'Key', type: 'string', defaultValue: '' },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'map', label: 'Map', type: 'map' },
    ],
    keywords: 'map dictionary delete remove key',
  },
  {
    type: 'map.keys',
    title: 'Map Keys',
    category: 'Collections',
    pure: true,
    inputs: [{ id: 'map', label: 'Map', type: 'map' }],
    outputs: [
      { id: 'keys', label: 'Keys', type: 'array' },
      { id: 'size', label: 'Size', type: 'number' },
    ],
    keywords: 'map keys size count',
  },
  {
    type: 'object.make',
    title: 'Make Object',
    category: 'Collections',
    pure: true,
    inputs: [{ id: 'json', label: 'JSON', type: 'string', defaultValue: '{}' }],
    outputs: [{ id: 'object', label: 'Object', type: 'object' }],
    keywords: 'object struct json create',
  },
  {
    type: 'object.getField',
    title: 'Get Object Field',
    category: 'Collections',
    pure: true,
    inputs: [
      { id: 'object', label: 'Object', type: 'object' },
      { id: 'field', label: 'Field', type: 'string', defaultValue: '' },
      { id: 'fallback', label: 'Fallback', type: 'any', defaultValue: '' },
    ],
    outputs: [{ id: 'value', label: 'Value', type: 'any' }],
    keywords: 'object struct property get field',
  },
  {
    type: 'object.setField',
    title: 'Set Object Field',
    category: 'Collections',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'object', label: 'Object', type: 'object' },
      { id: 'field', label: 'Field', type: 'string', defaultValue: '' },
      { id: 'value', label: 'Value', type: 'any', defaultValue: '' },
    ],
    outputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'object', label: 'Object', type: 'object' },
    ],
    keywords: 'object struct property set field',
  },
  {
    type: 'object.toJson',
    title: 'To JSON String',
    category: 'Collections',
    pure: true,
    inputs: [{ id: 'value', label: 'Value', type: 'any' }],
    outputs: [{ id: 'json', label: 'JSON', type: 'string' }],
    keywords: 'json stringify serialize object array map',
  },
  {
    type: 'object.fromJson',
    title: 'Parse JSON',
    category: 'Collections',
    pure: true,
    inputs: [{ id: 'json', label: 'JSON', type: 'string', defaultValue: '{}' }],
    outputs: [
      { id: 'value', label: 'Value', type: 'any' },
      { id: 'ok', label: 'Valid', type: 'boolean' },
    ],
    keywords: 'json parse deserialize object array map',
  },
  {
    type: 'enum.switch',
    title: 'Switch on Enum / String',
    category: 'Collections',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'value', label: 'Enum', type: 'enum', defaultValue: '' },
      { id: 'case0', label: 'Case 0', type: 'string', defaultValue: 'Idle' },
      { id: 'case1', label: 'Case 1', type: 'string', defaultValue: 'Patrol' },
      { id: 'case2', label: 'Case 2', type: 'string', defaultValue: 'Chase' },
      { id: 'case3', label: 'Case 3', type: 'string', defaultValue: 'Attack' },
    ],
    outputs: [
      { id: 'out0', label: 'Case 0', type: 'exec' },
      { id: 'out1', label: 'Case 1', type: 'exec' },
      { id: 'out2', label: 'Case 2', type: 'exec' },
      { id: 'out3', label: 'Case 3', type: 'exec' },
      { id: 'default', label: 'Default', type: 'exec' },
    ],
    keywords: 'enum switch branch state machine match',
  },
  {
    type: 'enum.equals',
    title: 'Enum Equals',
    category: 'Collections',
    pure: true,
    inputs: [
      { id: 'a', label: 'Enum A', type: 'enum', defaultValue: '' },
      { id: 'b', label: 'Value B', type: 'string', defaultValue: '' },
    ],
    outputs: [{ id: 'result', label: 'Equal', type: 'boolean' }],
    keywords: 'enum equals compare state',
  },

  {
    type: 'entity.hasTag',
    title: 'Has Tag',
    category: 'Entity',
    pure: true,
    inputs: [
      { id: 'entity', label: 'Entity', type: 'entity', defaultValue: '' },
      { id: 'tag', label: 'Tag', type: 'string', defaultValue: 'enemy' },
    ],
    outputs: [{ id: 'result', label: 'Has Tag', type: 'boolean' }],
    keywords: 'tag check has entity label',
  },
  {
    type: 'entity.getTags',
    title: 'Get Entity Tags',
    category: 'Entity',
    pure: true,
    inputs: [{ id: 'entity', label: 'Entity', type: 'entity', defaultValue: '' }],
    outputs: [
      { id: 'tags', label: 'Tags', type: 'array' },
      { id: 'count', label: 'Count', type: 'number' },
    ],
    keywords: 'tags list array get entity',
  },
  {
    type: 'entity.addTag',
    title: 'Add Tag',
    category: 'Entity',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'entity', label: 'Entity', type: 'entity', defaultValue: '' },
      { id: 'tag', label: 'Tag', type: 'string', defaultValue: 'enemy' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: 'add tag entity label',
  },
  {
    type: 'entity.removeTag',
    title: 'Remove Tag',
    category: 'Entity',
    inputs: [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'entity', label: 'Entity', type: 'entity', defaultValue: '' },
      { id: 'tag', label: 'Tag', type: 'string', defaultValue: 'enemy' },
    ],
    outputs: [{ id: 'exec', label: '', type: 'exec' }],
    keywords: 'remove delete tag entity label',
  },

]

export const GRAPH_NODE_MAP: Record<string, GraphNodeSpec> = Object.fromEntries(
  GRAPH_NODE_CATALOG.map((s) => [s.type, s]),
)

export function getNodePins(
  node: GraphNode,
  graph: EventGraphData,
  currentFn?: GraphFunction,
): { title: string; category: GraphNodeSpec['category']; inputs: GraphPinDef[]; outputs: GraphPinDef[] } {
  if (node.type === 'enum.switch') {
    const count = Math.max(1, Math.min(16, Number(node.config?.caseCount ?? 4)))
    const defaults = ['Idle', 'Patrol', 'Chase', 'Attack']
    const inputs: GraphPinDef[] = [
      { id: 'exec', label: '', type: 'exec' },
      { id: 'value', label: 'Enum', type: 'enum', defaultValue: '' },
    ]
    const outputs: GraphPinDef[] = []
    for (let i = 0; i < count; i++) {
      inputs.push({ id: 'case' + i, label: 'Case ' + i, type: 'string', defaultValue: defaults[i] ?? 'State_' + i })
      outputs.push({ id: 'out' + i, label: 'Case ' + i, type: 'exec' })
    }
    outputs.push({ id: 'default', label: 'Default', type: 'exec' })
    return { title: 'Switch on Enum / String', category: 'Collections' as const, inputs, outputs }
  }

  const spec = GRAPH_NODE_MAP[node.type]
  if (node.type === 'var.get') {
    const v = graph.variables.find((x) => x.id === node.config?.varId)
    return {
      title: v ? `Get ${v.name}` : 'Get Variable',
      category: 'Variables',
      inputs: [],
      outputs: [{ id: 'value', label: v?.name ?? 'Value', type: v?.type ?? 'any' }],
    }
  }
  if (node.type === 'var.set') {
    const v = graph.variables.find((x) => x.id === node.config?.varId)
    return {
      title: v ? `Set ${v.name}` : 'Set Variable',
      category: 'Variables',
      inputs: [
        { id: 'exec', label: '', type: 'exec' },
        { id: 'value', label: v?.name ?? 'Value', type: v?.type ?? 'any', defaultValue: v?.defaultValue ?? 0 },
      ],
      outputs: [
        { id: 'exec', label: '', type: 'exec' },
        { id: 'value', label: 'Value', type: v?.type ?? 'any' },
      ],
    }
  }
  if (node.type === 'func.entry') {
    const fn = currentFn ?? graph.functions.find((f) => f.id === node.config?.fnId)
    return {
      title: fn ? `Function: ${fn.name}` : 'Function Entry',
      category: 'Functions',
      inputs: [],
      outputs: [
        { id: 'exec', label: '', type: 'exec' },
        ...(fn?.inputs ?? []).map((p) => ({ id: p.id, label: p.name, type: p.type as PinType })),
      ],
    }
  }
  if (node.type === 'func.return') {
    const fn = currentFn ?? graph.functions.find((f) => f.id === node.config?.fnId)
    return {
      title: 'Return',
      category: 'Functions',
      inputs: [
        { id: 'exec', label: '', type: 'exec' },
        ...(fn?.outputs ?? []).map((p) => ({ id: p.id, label: p.name, type: p.type as PinType })),
      ],
      outputs: [],
    }
  }
  if (node.type === 'func.call') {
    const fn = graph.functions.find((f) => f.id === node.config?.fnId)
    return {
      title: fn ? `Call ${fn.name}()` : 'Call Function',
      category: 'Functions',
      inputs: [
        { id: 'exec', label: '', type: 'exec' },
        ...(fn?.inputs ?? []).map((p) => ({ id: p.id, label: p.name, type: p.type as PinType })),
      ],
      outputs: [
        { id: 'exec', label: '', type: 'exec' },
        ...(fn?.outputs ?? []).map((p) => ({ id: p.id, label: p.name, type: p.type as PinType })),
      ],
    }
  }
  if (!spec) {
    return { title: node.type, category: 'Flow', inputs: [], outputs: [] }
  }
  let title = spec.title
  if (node.type === 'math.op' && node.config?.op) title = `Math (${node.config.op})`
  if (node.type === 'logic.compare' && node.config?.op) title = `Compare (${node.config.op})`
  if (node.type === 'logic.bool' && node.config?.op) title = `Logic (${node.config.op})`
  if (node.type === 'vec3.math' && node.config?.op) title = `Vec3 (${node.config.op})`
  return {
    title,
    category: spec.category,
    inputs: spec.inputs,
    outputs: spec.outputs,
  }
}

export function makeDefaultEventGraph(): EventGraphData {
  return {
    version: 1,
    variables: [
      { id: 'var-count', name: 'Count', type: 'number', defaultValue: 0, exposed: true, scope: 'local' },
    ],
    functions: [],
    nodes: [
      { id: 'n-start', type: 'event.start', x: 80, y: 120 },
      {
        id: 'n-print',
        type: 'flow.print',
        x: 360,
        y: 120,
        inputs: { value: 'Event Graph ready!' },
      },
    ],
    edges: [
      { id: 'e-1', fromNode: 'n-start', fromPin: 'exec', toNode: 'n-print', toPin: 'exec' },
    ],
  }
}

export function parseEventGraph(raw?: string): EventGraphData {
  try {
    const parsed = JSON.parse(raw || '')
    if (parsed && Array.isArray(parsed.nodes) && Array.isArray(parsed.edges)) {
      return {
        version: 1,
        variables: Array.isArray(parsed.variables) ? parsed.variables : [],
        functions: Array.isArray(parsed.functions) ? parsed.functions : [],
        nodes: parsed.nodes,
        edges: parsed.edges,
      }
    }
  } catch {
    /* fallback to default */
  }
  return makeDefaultEventGraph()
}
