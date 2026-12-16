// Miniforge Engine v3.3 — Interactive Onboarding
// Contextual first-run tips for the Project Hub plus a commented starter
// mini-project ("Coin Runner 101") that teaches the core loop. Pure helpers +
// data; the React tip panel lives in apps/editor/src/OnboardingTips.tsx.

export interface OnboardingTip {
  id: string
  title: string
  detail: string
  /** Where the action happens: hub | scene | inspector | play | export */
  area: 'hub' | 'scene' | 'inspector' | 'play' | 'export'
  /** Keyboard shortcut or menu path hint shown as a chip. */
  hint?: string
}

/** Ordered first-hour checklist. Completion is stored per-project in localStorage. */
export const ONBOARDING_TIPS: OnboardingTip[] = [
  {
    id: 'open-scene',
    title: 'Walk the starter scene',
    detail: 'Press Play to run the active scene with WASD. Everything you see is plain entities with components.',
    area: 'play',
    hint: 'Play button / Ctrl+Enter',
  },
  {
    id: 'first-entity',
    title: 'Add your first entity',
    detail: 'In the Scene Tree, use + New Entity and give it a Mesh Renderer. Drag it in the viewport to place it.',
    area: 'scene',
    hint: 'Scene Tree → + New Entity',
  },
  {
    id: 'first-component',
    title: 'Make it spin with a Behavior',
    detail: 'With the entity selected, open Inspector → Add component → Behavior and pick Rotate. No code needed.',
    area: 'inspector',
    hint: 'Inspector → Add component',
  },
  {
    id: 'first-script',
    title: 'Edit a script with GameAPI',
    detail: 'Create a Script component and open the Code Editor. api.player, api.input and api.audio are already wired.',
    area: 'inspector',
    hint: 'Script component → Edit script',
  },
  {
    id: 'first-hud',
    title: 'Show score on the HUD',
    detail: 'Open the HUD Editor, drop a Counter widget and bind it to the score variable.',
    area: 'scene',
    hint: 'HUD Editor → Counter',
  },
  {
    id: 'first-export',
    title: 'Run the Pre-Export Audit',
    detail: 'Before building, Export Settings → Pre-Export Audit checks broken asset links, unused textures and icons.',
    area: 'export',
    hint: 'Export Settings → Pre-Export Audit',
  },
]

export const ONBOARDING_STORAGE_KEY = 'miniforge.onboarding.v1'

export interface OnboardingState {
  done: string[]
  dismissed: boolean
}

export function readOnboardingState(storage: {
  getItem(key: string): string | null
}): OnboardingState {
  try {
    const raw = storage.getItem(ONBOARDING_STORAGE_KEY)
    if (!raw) return { done: [], dismissed: false }
    const parsed = JSON.parse(raw) as Partial<OnboardingState>
    return {
      done: Array.isArray(parsed.done) ? parsed.done.filter((id) => typeof id === 'string') : [],
      dismissed: parsed.dismissed === true,
    }
  } catch {
    return { done: [], dismissed: false }
  }
}

export function writeOnboardingState(
  storage: { setItem(key: string, value: string): void },
  state: OnboardingState,
): void {
  try {
    storage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(state))
  } catch {
    /* private mode — onboarding simply never persists */
  }
}

export function markTipDone(state: OnboardingState, tipId: string): OnboardingState {
  if (state.done.includes(tipId)) return state
  return { ...state, done: [...state.done, tipId] }
}

export function onboardingComplete(state: OnboardingState): boolean {
  return ONBOARDING_TIPS.every((tip) => state.done.includes(tip.id))
}

/** Commented starter script asset data for the "Coin Runner 101" mini-project. */
export const STARTER_SCRIPT_CODE = `// Coin Runner 101 — your first Miniforge script.
// Every script exports a default factory that receives the GameAPI.
// Return the lifecycle object: onStart / onUpdate / onDestroy.

export default function (api: GameAPI) {
  // Runs once when the entity enters the scene.
  return {
    onStart() {
      api.ui.setText('welcome', 'Collect every coin!')
    },
    // Runs every frame. deltaTime keeps movement frame-rate independent.
    onUpdate(deltaTime: number) {
      // Read the shared round variables synced to the HUD.
      const score = Number(api.vars.score || 0)
      if (score >= 5 && api.vars.won !== true) {
        api.vars.won = true
        api.ui.setText('welcome', 'You win! Score: ' + score)
      }
    },
  }
}
`
