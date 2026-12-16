import type { LabPresetId, LabPresetMeta } from './types'

export interface LabPresetSimulator {
  readonly id: LabPresetId
  getMeta(): LabPresetMeta
  getParams(): Record<string, number>
  setParam(key: string, value: number): void
  getTime(): number
  step(dt: number): Record<string, number>
  readChannels(): Record<string, number>
  reset(): void
}

export const LAB_PRESETS: LabPresetMeta[] = [
  {
    id: 'pendulum',
    title: 'Damped Nonlinear Pendulum',
    category: 'Mechanics',
    description: 'Exact nonlinear pendulum integrated with 4th-order Runge-Kutta (RK4) with viscous damping.',
    formula: 'θ″ = -(g / L) · sin(θ) - b · θ′',
    params: [
      { key: 'length', label: 'Length (L)', unit: 'm', min: 0.2, max: 5, step: 0.1, defaultValue: 1.5 },
      { key: 'gravity', label: 'Gravity (g)', unit: 'm/s²', min: 1, max: 25, step: 0.1, defaultValue: 9.81 },
      { key: 'damping', label: 'Damping (b)', unit: '1/s', min: 0, max: 1.5, step: 0.02, defaultValue: 0.08 },
      { key: 'mass', label: 'Bob Mass (m)', unit: 'kg', min: 0.1, max: 10, step: 0.1, defaultValue: 1.0 },
      { key: 'initAngleDeg', label: 'Initial Angle', unit: 'deg', min: 5, max: 170, step: 1, defaultValue: 45 },
    ],
    channels: [
      { id: 'angle', label: 'Angle θ', unit: 'rad', color: '#38bdf8' },
      { id: 'omega', label: 'Angular Vel ω', unit: 'rad/s', color: '#a855f7' },
      { id: 'energy', label: 'Total Energy', unit: 'J', color: '#22c55e' },
    ],
  },
  {
    id: 'spring-mass',
    title: 'Driven Damped Harmonic Oscillator',
    category: 'Mechanics',
    description: 'Mass-spring-damper system with optional sinusoidal external driving force (RK4).',
    formula: 'm·x″ + c·x′ + k·x = F₀·cos(ω_d·t)',
    params: [
      { key: 'mass', label: 'Mass (m)', unit: 'kg', min: 0.2, max: 10, step: 0.1, defaultValue: 1.0 },
      { key: 'stiffness', label: 'Spring k', unit: 'N/m', min: 1, max: 100, step: 1, defaultValue: 16 },
      { key: 'damping', label: 'Damper c', unit: 'N·s/m', min: 0, max: 10, step: 0.1, defaultValue: 0.4 },
      { key: 'driveAmp', label: 'Drive Force F₀', unit: 'N', min: 0, max: 10, step: 0.2, defaultValue: 0 },
      { key: 'driveFreq', label: 'Drive ω_d', unit: 'rad/s', min: 0.5, max: 12, step: 0.1, defaultValue: 4.0 },
      { key: 'initX', label: 'Initial x₀', unit: 'm', min: -3, max: 3, step: 0.1, defaultValue: 1.2 },
    ],
    channels: [
      { id: 'displacement', label: 'Displacement x', unit: 'm', color: '#38bdf8' },
      { id: 'velocity', label: 'Velocity v', unit: 'm/s', color: '#f59e0b' },
      { id: 'energy', label: 'Mechanical Energy', unit: 'J', color: '#22c55e' },
    ],
  },
  {
    id: 'rc-circuit',
    title: 'RC Low-Pass / Step Circuit',
    category: 'Electromagnetism',
    description: 'First-order RC circuit driven by a square or sinusoidal voltage source with exact RK4 integration.',
    formula: 'R·C · dV_c/dt + V_c = V_in(t)',
    params: [
      { key: 'resistance', label: 'Resistance (R)', unit: 'kΩ', min: 0.5, max: 50, step: 0.5, defaultValue: 10 },
      { key: 'capacitance', label: 'Capacitance (C)', unit: 'µF', min: 1, max: 500, step: 1, defaultValue: 100 },
      { key: 'voltage', label: 'Source Amp (V₀)', unit: 'V', min: 1, max: 24, step: 0.5, defaultValue: 5 },
      { key: 'freqHz', label: 'Frequency', unit: 'Hz', min: 0.05, max: 5, step: 0.05, defaultValue: 0.25 },
      { key: 'waveType', label: 'Wave (0=Sq, 1=Sin)', unit: '', min: 0, max: 1, step: 1, defaultValue: 0 },
    ],
    channels: [
      { id: 'v_in', label: 'Source V_in', unit: 'V', color: '#f59e0b' },
      { id: 'v_cap', label: 'Capacitor V_c', unit: 'V', color: '#38bdf8' },
      { id: 'current', label: 'Current I', unit: 'mA', color: '#ef4444' },
    ],
  },
  {
    id: 'projectile',
    title: 'Ballistic Projectile with Air Drag',
    category: 'Kinematics',
    description: '2D projectile trajectory with quadratic aerodynamic drag, auto-relaunching on ground impact.',
    formula: 'a = g - (c_d / m) · |v| · v',
    params: [
      { key: 'speed', label: 'Launch Speed v₀', unit: 'm/s', min: 2, max: 50, step: 1, defaultValue: 18 },
      { key: 'angleDeg', label: 'Launch Angle', unit: 'deg', min: 5, max: 85, step: 1, defaultValue: 45 },
      { key: 'drag', label: 'Drag Coeff c_d', unit: 'kg/m', min: 0, max: 0.2, step: 0.005, defaultValue: 0.015 },
      { key: 'mass', label: 'Mass (m)', unit: 'kg', min: 0.1, max: 10, step: 0.1, defaultValue: 1.0 },
      { key: 'gravity', label: 'Gravity (g)', unit: 'm/s²', min: 1, max: 25, step: 0.1, defaultValue: 9.81 },
    ],
    channels: [
      { id: 'x', label: 'Range x', unit: 'm', color: '#38bdf8' },
      { id: 'y', label: 'Altitude y', unit: 'm', color: '#22c55e' },
      { id: 'speed', label: 'Speed |v|', unit: 'm/s', color: '#f97316' },
    ],
  },
  {
    id: 'archimedes',
    title: 'Archimedes Buoyancy & Hydrostatics',
    category: 'Hydrostatics',
    description: 'Immersion of a solid cylinder in a fluid column on a spring dynamometer (RK4), measuring buoyant force and apparent weight.',
    formula: 'F_A = ρ_f · g · V_sub,  P_app = m·g - F_A',
    params: [
      { key: 'fluidDensity', label: 'Fluid Density ρ_f', unit: 'kg/m³', min: 500, max: 2000, step: 50, defaultValue: 1000 },
      { key: 'bodyDensity', label: 'Body Density ρ_b', unit: 'kg/m³', min: 300, max: 8000, step: 100, defaultValue: 2700 },
      { key: 'volumeL', label: 'Volume (V)', unit: 'L', min: 0.1, max: 5.0, step: 0.1, defaultValue: 0.5 },
      { key: 'damping', label: 'Fluid Drag', unit: 'N·s/m', min: 0.5, max: 15, step: 0.5, defaultValue: 4.0 },
      { key: 'gravity', label: 'Gravity (g)', unit: 'm/s²', min: 1, max: 25, step: 0.1, defaultValue: 9.81 },
    ],
    channels: [
      { id: 'buoyancy', label: 'Buoyancy F_A', unit: 'N', color: '#38bdf8' },
      { id: 'apparentWeight', label: 'Apparent Weight P', unit: 'N', color: '#f59e0b' },
      { id: 'depth', label: 'Immersion Depth', unit: 'm', color: '#22c55e' },
    ],
  },
  {
    id: 'diffraction',
    title: 'Optical Diffraction Grating',
    category: 'Optics',
    description: 'Multi-slit Fraunhofer diffraction grating angular scan computing intensity maxima I(φ) and diffraction order k.',
    formula: 'd · sin(φ) = k · λ,  I(φ) = I₀ · (sin(Nβ)/(N sin β))² · sinc²(α)',
    params: [
      { key: 'wavelengthNm', label: 'Wavelength λ', unit: 'nm', min: 380, max: 750, step: 10, defaultValue: 650 },
      { key: 'gratingUm', label: 'Grating Period d', unit: 'µm', min: 2, max: 20, step: 0.5, defaultValue: 10 },
      { key: 'slits', label: 'Slit Count N', unit: '', min: 2, max: 12, step: 1, defaultValue: 6 },
      { key: 'scanSpeedDeg', label: 'Scan Speed', unit: 'deg/s', min: 1, max: 15, step: 0.5, defaultValue: 5 },
      { key: 'maxAngleDeg', label: 'Max Angle ±φ', unit: 'deg', min: 5, max: 30, step: 1, defaultValue: 15 },
    ],
    channels: [
      { id: 'intensity', label: 'Intensity I/I₀', unit: 'a.u.', color: '#ef4444' },
      { id: 'angleDeg', label: 'Scan Angle φ', unit: 'deg', color: '#38bdf8' },
      { id: 'order', label: 'Order k', unit: '', color: '#22c55e' },
    ],
  },
  {
    id: 'solution-evaporation',
    title: 'Solution Concentration & Evaporation',
    category: 'Chemistry',
    description: 'Isothermal evaporation of an aqueous salt solution tracking mass fraction ω(%), remaining water, and crystallization.',
    formula: 'ω = (m_solute / (m_solute + m_water)) · 100%',
    params: [
      { key: 'soluteMassG', label: 'Solute Mass', unit: 'g', min: 5, max: 60, step: 1, defaultValue: 20 },
      { key: 'initWaterG', label: 'Initial Water', unit: 'g', min: 50, max: 300, step: 10, defaultValue: 180 },
      { key: 'evapRateGs', label: 'Evap. Rate', unit: 'g/s', min: 0.5, max: 15, step: 0.5, defaultValue: 5.0 },
      { key: 'solubility', label: 'Solubility', unit: 'g/100g', min: 10, max: 60, step: 1, defaultValue: 36 },
    ],
    channels: [
      { id: 'omega', label: 'Mass Fraction ω', unit: '%', color: '#22d3ee' },
      { id: 'waterMass', label: 'Water Mass', unit: 'g', color: '#38bdf8' },
      { id: 'precipitate', label: 'Precipitate', unit: 'g', color: '#f59e0b' },
    ],
  },
  {
    id: 'acid-base-titration',
    title: 'Acid–Base Titration (pH Curve)',
    category: 'Chemistry',
    description: 'Strong acid (HCl) titrated with strong base (NaOH) using exact charge-balance equilibrium with Kw = 10⁻¹⁴.',
    formula: 'HCl + NaOH → NaCl + H₂O,  pH = -lg[H⁺]',
    params: [
      { key: 'acidConc', label: 'Acid [HCl]', unit: 'mol/L', min: 0.02, max: 0.5, step: 0.02, defaultValue: 0.1 },
      { key: 'acidVolMl', label: 'Acid Volume', unit: 'mL', min: 10, max: 100, step: 5, defaultValue: 25 },
      { key: 'baseConc', label: 'Base [NaOH]', unit: 'mol/L', min: 0.02, max: 0.5, step: 0.02, defaultValue: 0.1 },
      { key: 'dripRateMlS', label: 'Burette Flow', unit: 'mL/s', min: 0.5, max: 10, step: 0.5, defaultValue: 3.0 },
    ],
    channels: [
      { id: 'ph', label: 'Solution pH', unit: 'pH', color: '#ec4899' },
      { id: 'volumeAdded', label: 'NaOH Added', unit: 'mL', color: '#38bdf8' },
      { id: 'indicator', label: 'Phenolphthalein', unit: '', color: '#a855f7' },
    ],
  },
  {
    id: 'chemical-kinetics',
    title: 'Chemical Kinetics & Equilibrium',
    category: 'Chemistry',
    description: 'Reversible reaction A + B ⇌ C (RK4) with Van’t Hoff temperature scaling and catalyst acceleration.',
    formula: 'd[C]/dt = f(T)·(k_f[A][B] - k_r[C])',
    params: [
      { key: 'initA', label: 'Initial [A]₀', unit: 'mol/L', min: 0.2, max: 3.0, step: 0.1, defaultValue: 1.0 },
      { key: 'initB', label: 'Initial [B]₀', unit: 'mol/L', min: 0.2, max: 3.0, step: 0.1, defaultValue: 1.0 },
      { key: 'tempC', label: 'Temperature T', unit: '°C', min: 10, max: 90, step: 5, defaultValue: 40 },
      { key: 'gamma', label: 'Van’t Hoff γ', unit: '', min: 1.5, max: 4.0, step: 0.1, defaultValue: 2.0 },
      { key: 'catalyst', label: 'Catalyst (0/1)', unit: '', min: 0, max: 1, step: 1, defaultValue: 0 },
    ],
    channels: [
      { id: 'productC', label: 'Product [C]', unit: 'mol/L', color: '#10b981' },
      { id: 'reactantA', label: 'Reactant [A]', unit: 'mol/L', color: '#38bdf8' },
      { id: 'rate', label: 'Net Rate v', unit: 'mol/(L·s)', color: '#f59e0b' },
    ],
  },
  {
    id: 'galvanic-cell',
    title: 'Daniell–Jacobi Galvanic Cell',
    category: 'Electrochemistry',
    description: 'Zn | ZnSO₄ || CuSO₄ | Cu electrochemical cell governed by the Nernst equation under resistive load (RK4).',
    formula: 'E = E⁰ - (RT / nF) · ln([Zn²⁺] / [Cu²⁺]),  E⁰ = 1.10 V',
    params: [
      { key: 'cuConcInit', label: 'Initial [Cu²⁺]', unit: 'mol/L', min: 0.05, max: 2.0, step: 0.05, defaultValue: 1.0 },
      { key: 'znConcInit', label: 'Initial [Zn²⁺]', unit: 'mol/L', min: 0.05, max: 2.0, step: 0.05, defaultValue: 1.0 },
      { key: 'tempC', label: 'Temperature T', unit: '°C', min: 5, max: 80, step: 5, defaultValue: 25 },
      { key: 'loadOhm', label: 'Load Resistance', unit: 'Ω', min: 5, max: 500, step: 5, defaultValue: 50 },
    ],
    channels: [
      { id: 'emf', label: 'Cell EMF E', unit: 'V', color: '#f59e0b' },
      { id: 'current', label: 'Load Current I', unit: 'mA', color: '#38bdf8' },
      { id: 'cuConc', label: 'Cu²⁺ Conc', unit: 'mol/L', color: '#0284c7' },
    ],
  },
]

export function isLabPresetId(value: unknown): value is LabPresetId {
  return typeof value === 'string' && LAB_PRESETS.some((p) => p.id === value)
}

export function getLabPresetMeta(id: LabPresetId): LabPresetMeta {
  return LAB_PRESETS.find((p) => p.id === id) ?? LAB_PRESETS[0]
}

function defaultParamsFor(meta: LabPresetMeta): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of meta.params) out[p.key] = p.defaultValue
  return out
}

function rk4Step(
  y: number[],
  t: number,
  dt: number,
  deriv: (state: number[], time: number) => number[],
): number[] {
  const n = y.length
  const k1 = deriv(y, t)
  const y2 = new Array<number>(n)
  for (let i = 0; i < n; i++) y2[i] = y[i] + 0.5 * dt * k1[i]
  const k2 = deriv(y2, t + 0.5 * dt)
  const y3 = new Array<number>(n)
  for (let i = 0; i < n; i++) y3[i] = y[i] + 0.5 * dt * k2[i]
  const k3 = deriv(y3, t + 0.5 * dt)
  const y4 = new Array<number>(n)
  for (let i = 0; i < n; i++) y4[i] = y[i] + dt * k3[i]
  const k4 = deriv(y4, t + dt)
  const out = new Array<number>(n)
  for (let i = 0; i < n; i++) out[i] = y[i] + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])
  return out
}

const BODY_HEIGHT_M = 0.25
const DYNAMOMETER_K = 80
const KW_WATER = 1e-14
const GAS_R = 8.314462618
const FARADAY_F = 96485.33212
const DANIELL_E0 = 1.1

export function createLabPresetSimulator(
  id: LabPresetId,
  initialParams?: Partial<Record<string, number>>,
): LabPresetSimulator {
  const meta = getLabPresetMeta(id)
  const params: Record<string, number> = { ...defaultParamsFor(meta) }
  if (initialParams) {
    for (const [k, v] of Object.entries(initialParams)) {
      if (typeof v === 'number' && Number.isFinite(v)) params[k] = v
    }
  }

  let t = 0
  let state: number[] = []

  const initState = () => {
    t = 0
    if (id === 'pendulum') {
      state = [((params.initAngleDeg ?? 45) * Math.PI) / 180, 0]
    } else if (id === 'spring-mass') {
      state = [params.initX ?? 1.2, 0]
    } else if (id === 'rc-circuit') {
      state = [0]
    } else if (id === 'projectile') {
      const rad = ((params.angleDeg ?? 45) * Math.PI) / 180
      const v0 = params.speed ?? 18
      state = [0, 0, v0 * Math.cos(rad), v0 * Math.sin(rad)]
    } else if (id === 'archimedes') {
      // [depth_m, velocity_m_s]
      state = [0, 0]
    } else if (id === 'diffraction') {
      // [angleDeg, direction(+1|-1)]
      state = [-(params.maxAngleDeg ?? 15), 1]
    } else if (id === 'solution-evaporation') {
      // [waterMassG]
      state = [Math.max(1, params.initWaterG ?? 180)]
    } else if (id === 'acid-base-titration') {
      // [addedBaseMl]
      state = [0]
    } else if (id === 'chemical-kinetics') {
      // [productC]
      state = [0]
    } else if (id === 'galvanic-cell') {
      // [reactionProgressMolL]
      state = [0]
    } else {
      state = [0]
    }
  }

  const rcSourceVoltage = (time: number): number => {
    const v0 = params.voltage ?? 5
    const f = Math.max(0.01, params.freqHz ?? 0.25)
    if ((params.waveType ?? 0) >= 0.5) {
      return v0 * Math.sin(2 * Math.PI * f * time)
    }
    return Math.sin(2 * Math.PI * f * time) >= 0 ? v0 : 0
  }

  const computeNernst = (q: number): { emf: number; currentMa: number; cuConc: number; znConc: number } => {
    const cu0 = Math.max(0.01, params.cuConcInit ?? 1.0)
    const zn0 = Math.max(0.01, params.znConcInit ?? 1.0)
    const cuConc = Math.max(1e-4, cu0 - q)
    const znConc = Math.max(1e-4, zn0 + q)
    const tempK = (params.tempC ?? 25) + 273.15
    const nernst = DANIELL_E0 - ((GAS_R * tempK) / (2 * FARADAY_F)) * Math.log(znConc / cuConc)
    const emf = Math.max(0, nernst)
    const rLoad = Math.max(1, params.loadOhm ?? 50)
    const rInt = 2.0
    const currentMa = (emf / (rLoad + rInt)) * 1000
    return { emf, currentMa, cuConc, znConc }
  }

  const deriv = (y: number[], time: number): number[] => {
    if (id === 'pendulum') {
      const g = params.gravity ?? 9.81
      const L = Math.max(0.05, params.length ?? 1.5)
      const b = Math.max(0, params.damping ?? 0.08)
      return [y[1], -(g / L) * Math.sin(y[0]) - b * y[1]]
    }
    if (id === 'spring-mass') {
      const m = Math.max(0.05, params.mass ?? 1)
      const k = Math.max(0, params.stiffness ?? 16)
      const c = Math.max(0, params.damping ?? 0.4)
      const f0 = params.driveAmp ?? 0
      const wd = params.driveFreq ?? 4
      const acc = (f0 * Math.cos(wd * time) - c * y[1] - k * y[0]) / m
      return [y[1], acc]
    }
    if (id === 'rc-circuit') {
      // R in kOhm, C in uF => tau = R*1e3 * C*1e-6 = R*C*1e-3 sec
      const tau = Math.max(1e-4, (params.resistance ?? 10) * (params.capacitance ?? 100) * 1e-3)
      const vin = rcSourceVoltage(time)
      return [(vin - y[0]) / tau]
    }
    if (id === 'projectile') {
      const m = Math.max(0.05, params.mass ?? 1)
      const cd = Math.max(0, params.drag ?? 0.015)
      const g = params.gravity ?? 9.81
      const speed = Math.hypot(y[2], y[3])
      const ax = -(cd / m) * speed * y[2]
      const ay = -g - (cd / m) * speed * y[3]
      return [y[2], y[3], ax, ay]
    }
    if (id === 'archimedes') {
      const rhoF = Math.max(100, params.fluidDensity ?? 1000)
      const rhoB = Math.max(100, params.bodyDensity ?? 2700)
      const volM3 = Math.max(1e-5, (params.volumeL ?? 0.5) * 1e-3)
      const g = params.gravity ?? 9.81
      const c = Math.max(0.1, params.damping ?? 4.0)
      const m = rhoB * volM3
      const subFrac = Math.max(0, Math.min(1, y[0] / BODY_HEIGHT_M))
      const fBuoy = rhoF * g * volM3 * subFrac
      // Lower smoothly to full immersion depth
      const yTarget = BODY_HEIGHT_M * (1 - Math.exp(-time / 0.55))
      const fSpring = DYNAMOMETER_K * (yTarget - y[0])
      // Net downward acceleration on depth axis
      const acc = (m * g - fBuoy + fSpring - c * y[1]) / Math.max(0.05, m)
      return [y[1], acc]
    }
    if (id === 'diffraction') {
      const speed = Math.max(0.5, params.scanSpeedDeg ?? 5)
      return [speed * (y[1] >= 0 ? 1 : -1), 0]
    }
    if (id === 'solution-evaporation') {
      const rate = Math.max(0, params.evapRateGs ?? 5.0)
      return [y[0] > 0 ? -rate : 0]
    }
    if (id === 'acid-base-titration') {
      const cA = Math.max(0.005, params.acidConc ?? 0.1)
      const vA = Math.max(1, params.acidVolMl ?? 25)
      const cB = Math.max(0.005, params.baseConc ?? 0.1)
      const vEq = (cA * vA) / cB
      const maxVol = vEq * 2.2
      const rate = Math.max(0.1, params.dripRateMlS ?? 3.0)
      return [y[0] < maxVol ? rate : 0]
    }
    if (id === 'chemical-kinetics') {
      const a0 = Math.max(0.05, params.initA ?? 1.0)
      const b0 = Math.max(0.05, params.initB ?? 1.0)
      const tempC = params.tempC ?? 40
      const gamma = Math.max(1.0, params.gamma ?? 2.0)
      const cat = (params.catalyst ?? 0) >= 0.5 ? 2.5 : 1.0
      const fT = Math.pow(gamma, (tempC - 20) / 10)
      const cVal = Math.max(0, y[0])
      const a = Math.max(0, a0 - cVal)
      const b = Math.max(0, b0 - cVal)
      const kf = 0.25 * fT * cat
      const kr = 0.05 * fT * cat
      return [kf * a * b - kr * cVal]
    }
    if (id === 'galvanic-cell') {
      const { currentMa, cuConc } = computeNernst(y[0])
      if (cuConc <= 1.1e-4) return [0]
      // Classroom-observable discharge rate proportional to current
      return [(currentMa / 1000) / 20]
    }
    return [0]
  }

  const readChannels = (): Record<string, number> => {
    if (id === 'pendulum') {
      const theta = state[0]
      const omega = state[1]
      const m = Math.max(0.05, params.mass ?? 1)
      const L = Math.max(0.05, params.length ?? 1.5)
      const g = params.gravity ?? 9.81
      const ke = 0.5 * m * L * L * omega * omega
      const pe = m * g * L * (1 - Math.cos(theta))
      return { angle: theta, omega, energy: ke + pe }
    }
    if (id === 'spring-mass') {
      const x = state[0]
      const v = state[1]
      const m = Math.max(0.05, params.mass ?? 1)
      const k = Math.max(0, params.stiffness ?? 16)
      return { displacement: x, velocity: v, energy: 0.5 * m * v * v + 0.5 * k * x * x }
    }
    if (id === 'rc-circuit') {
      const vin = rcSourceVoltage(t)
      const vc = state[0]
      const rKohm = Math.max(0.01, params.resistance ?? 10)
      // V / kOhm = mA
      const currentMa = (vin - vc) / rKohm
      return { v_in: vin, v_cap: vc, current: currentMa }
    }
    if (id === 'projectile') {
      const speed = Math.hypot(state[2], state[3])
      return { x: state[0], y: Math.max(0, state[1]), speed }
    }
    if (id === 'archimedes') {
      const rhoF = Math.max(100, params.fluidDensity ?? 1000)
      const rhoB = Math.max(100, params.bodyDensity ?? 2700)
      const volM3 = Math.max(1e-5, (params.volumeL ?? 0.5) * 1e-3)
      const g = params.gravity ?? 9.81
      const depth = Math.max(0, state[0])
      const subFrac = Math.max(0, Math.min(1, depth / BODY_HEIGHT_M))
      const buoyancy = rhoF * g * volM3 * subFrac
      const weightAir = rhoB * volM3 * g
      const apparentWeight = Math.max(0, weightAir - buoyancy)
      return { buoyancy, apparentWeight, depth }
    }
    if (id === 'diffraction') {
      const angleDeg = state[0]
      const phi = (angleDeg * Math.PI) / 180
      const lambdaNm = Math.max(100, params.wavelengthNm ?? 650)
      const dNm = Math.max(500, (params.gratingUm ?? 10) * 1000)
      const nSlits = Math.max(2, Math.round(params.slits ?? 6))
      const sinPhi = Math.sin(phi)
      const beta = (Math.PI * dNm * sinPhi) / lambdaNm
      const alpha = beta / 3
      const env = Math.abs(alpha) < 1e-6 ? 1 : Math.pow(Math.sin(alpha) / alpha, 2)
      const sinBeta = Math.sin(beta)
      const interf =
        Math.abs(sinBeta) < 1e-6
          ? 1
          : Math.pow(Math.sin(nSlits * beta) / (nSlits * sinBeta), 2)
      const intensity = env * interf
      const order = (dNm * sinPhi) / lambdaNm
      return { intensity, angleDeg, order }
    }
    if (id === 'solution-evaporation') {
      const waterMass = Math.max(0, state[0])
      const solute = Math.max(0, params.soluteMassG ?? 20)
      const sol = Math.max(1, params.solubility ?? 36)
      const maxDissolved = (waterMass * sol) / 100
      const dissolved = Math.min(solute, maxDissolved)
      const precipitate = Math.max(0, solute - dissolved)
      const omega =
        waterMass > 1e-6 ? (dissolved / (dissolved + waterMass)) * 100 : 100
      return { omega, waterMass, precipitate }
    }
    if (id === 'acid-base-titration') {
      const cA = Math.max(0.005, params.acidConc ?? 0.1)
      const vA = Math.max(1, params.acidVolMl ?? 25)
      const cB = Math.max(0.005, params.baseConc ?? 0.1)
      const vB = Math.max(0, state[0])
      const vTot = vA + vB
      const delta = (cA * vA - cB * vB) / vTot
      const hPlus = 0.5 * (delta + Math.sqrt(delta * delta + 4 * KW_WATER))
      const ph = -Math.log10(Math.max(1e-14, hPlus))
      const indicator = 1 / (1 + Math.pow(10, 9.3 - ph))
      return { ph, volumeAdded: vB, indicator }
    }
    if (id === 'chemical-kinetics') {
      const a0 = Math.max(0.05, params.initA ?? 1.0)
      const b0 = Math.max(0.05, params.initB ?? 1.0)
      const tempC = params.tempC ?? 40
      const gamma = Math.max(1.0, params.gamma ?? 2.0)
      const cat = (params.catalyst ?? 0) >= 0.5 ? 2.5 : 1.0
      const fT = Math.pow(gamma, (tempC - 20) / 10)
      const productC = Math.max(0, Math.min(Math.min(a0, b0), state[0]))
      const reactantA = Math.max(0, a0 - productC)
      const reactantB = Math.max(0, b0 - productC)
      const rate = (0.25 * reactantA * reactantB - 0.05 * productC) * fT * cat
      return { productC, reactantA, rate }
    }
    if (id === 'galvanic-cell') {
      const { emf, currentMa, cuConc } = computeNernst(state[0])
      return { emf, current: currentMa, cuConc }
    }
    return {}
  }

  initState()

  return {
    id,
    getMeta: () => meta,
    getParams: () => ({ ...params }),
    setParam: (key, value) => {
      if (Number.isFinite(value)) params[key] = value
    },
    getTime: () => t,
    step: (dt: number) => {
      const clamped = Math.max(0, Math.min(0.1, dt))
      if (clamped > 0) {
        // Sub-step for numerical stability on stiff systems
        const subSteps = Math.max(1, Math.ceil(clamped / 0.005))
        const h = clamped / subSteps
        for (let i = 0; i < subSteps; i++) {
          state = rk4Step(state, t, h, deriv)
          t += h
          if (id === 'projectile' && state[1] < 0 && state[3] < 0) {
            // Relaunch on ground impact so continuous oscilloscope runs smoothly
            const rad = ((params.angleDeg ?? 45) * Math.PI) / 180
            const v0 = params.speed ?? 18
            state = [0, 0, v0 * Math.cos(rad), v0 * Math.sin(rad)]
          } else if (id === 'diffraction') {
            const limit = Math.max(2, params.maxAngleDeg ?? 15)
            if (state[0] >= limit) {
              state[0] = limit
              state[1] = -1
            } else if (state[0] <= -limit) {
              state[0] = -limit
              state[1] = 1
            }
          } else if (id === 'solution-evaporation' && state[0] < 0) {
            state[0] = 0
          } else if (id === 'chemical-kinetics' && state[0] < 0) {
            state[0] = 0
          } else if (id === 'galvanic-cell' && state[0] < 0) {
            state[0] = 0
          }
        }
      }
      return readChannels()
    },
    readChannels,
    reset: () => initState(),
  }
}
