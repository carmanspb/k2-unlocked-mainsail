export interface CfsSlot {
    index: number
    present: boolean
    loaded: boolean
    material: string
    color: string
    name: string
    external: boolean
    rfid_percent?: number | null
    rfid_identified?: boolean
    rfid_reading?: boolean
}

export interface CfsBox {
    address: number
    online: boolean
    slots: number[]
    temp_c: number | null
    humidity_pct: number | null
    fault: { title: string; message: string; category?: string } | null
}

export interface CfsPrinterStatus {
    driver_ready?: boolean
    runout_swap_enabled?: boolean
    rfid_insert_reading_enabled?: boolean
    rfid_startup_reading_enabled?: boolean
    data_ready: boolean
    print_mapping_version?: number
    print_locked_slots?: number[] | null
    filament_detected?: boolean | null
    loaded_slot: number | null
    boxes: CfsBox[]
    materials?: Record<string, { target_temp: number | null }>
    slots: CfsSlot[]
    recovery: {
        blocked: boolean
        reason: string | null
        automatic?: boolean
        target?: number | null
        step?: string | null
    }
    filament_prompt?: { kind: string; start: boolean; title?: string; ready?: boolean } | null
    operation: (CfsProgress & { state: string; target_tool?: number | null }) | null
}

// Klipper uses the recovery gate for both faults and planned manual attendance.
function isPlannedExternalToolChange(box: CfsPrinterStatus): boolean {
    const { recovery, filament_prompt: prompt, operation } = box
    const target = recovery.target
    const tool = operation?.target_tool
    return (
        box.data_ready === true &&
        recovery.blocked === true &&
        recovery.automatic === true &&
        recovery.step === 'attendance' &&
        prompt?.kind === 'change' &&
        prompt.start === false &&
        operation?.state === 'waiting' &&
        typeof target === 'number' &&
        target === operation.target &&
        box.slots?.some((slot) => slot.index === target && slot.external === true) === true &&
        typeof tool === 'number' &&
        Number.isInteger(tool) &&
        tool >= 0 &&
        // An incomplete retry has the same structured state but a different reason.
        recovery.reason === `Change the spool for T${tool}`
    )
}

// Faults belong to the printer, even when their CFS unit is not selected.
export function cfsAlerts(box?: CfsPrinterStatus | null) {
    const alerts: { address: number | null; title: string; message: string; type: 'warning' | 'error' }[] = []
    if (box?.recovery?.blocked && !isPlannedExternalToolChange(box)) {
        alerts.push({ address: null, title: '', message: box.recovery.reason ?? '', type: 'error' })
    }
    for (const unit of box?.boxes ?? []) {
        const fault = unit.fault
        if (!fault) continue
        alerts.push({
            address: unit.address,
            title: fault.title,
            message: fault.message,
            type: fault.category === 'advisory' ? 'warning' : 'error',
        })
    }
    return alerts
}

export type CfsAction = 'load' | 'unload' | 'rfid_refresh'

type CfsFilamentStep = 'cut' | 'heat' | 'insert' | 'load' | 'pull' | 'purge' | 'return' | 'temperature' | 'unload'

interface CfsProgress {
    message: string | null
    state?: string
    source?: number | null
    target?: number | null
    steps?: { name: CfsFilamentStep; state: string }[]
}

export interface CfsOperation {
    request_id: string
    request: { operation: CfsAction; slot?: number | 'external' | 'loaded'; topology?: string }
    state: string
    terminal: boolean
    cancel_requested: boolean
    uncertain: boolean
    progress: CfsProgress | null
    error: { code: string; message: string } | null
}

export interface CfsApiStatus {
    api_version: number
    session_id: string
    next_request_id: string
    topology: string
    backend_ready: boolean
    active_request_id: string | null
    capabilities: { operations: CfsAction[]; profile_write?: string[] }
    results: CfsOperation[]
}

interface RequestIdentity {
    api_version: 1
    request_id: string
}

type CfsResponse =
    | { ok: true; api_version: 1; operation: CfsOperation }
    | { ok: false; api_version: 1; error: { code: string; message: string } }

export interface CfsMaterialPreset {
    name: string
    material: string
    brand?: string
    target_temp?: number | null
}

export interface CfsProfileValues {
    material: string
    color: string
    brand: string
    name: string
    target_temp?: number | null
}

export interface CfsProfile {
    slot: number | 'external'
    topology: string
    revision: string
    profile: CfsProfileValues & { target_temperature?: number | null }
}

export interface CfsRPC {
    'printer.box.api.profile': (params: {
        request: { api_version: 1; slot: number | 'external' } & (
            { changes?: never } | { topology: string; if_revision: string; changes: CfsProfileValues }
        )
    }) => Promise<({ ok: true } & CfsProfile) | Extract<CfsResponse, { ok: false }>>

    'printer.box.api.submit': (params: {
        request: RequestIdentity & { topology: string; operation: CfsAction; slot: number | 'external' }
    }) => Promise<CfsResponse>
    'printer.box.api.cancel': (params: { request: RequestIdentity }) => Promise<CfsResponse>
}

export function spoolColor(color?: string) {
    if (!color || !/^#?[a-f\d]{6}$/i.test(color)) return undefined

    return '#' + color.replace(/^#/, '')
}
