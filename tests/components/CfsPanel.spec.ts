// @vitest-environment jsdom
import { cfsAlerts } from '@/components/panels/cfs/protocol'
import { mdiPencil } from '@mdi/js'
import Vue, { type VNode } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import CfsPanel from '@/components/panels/cfs/CfsPanel.vue'
import type {
    CfsAction,
    CfsApiStatus,
    CfsBox,
    CfsMaterialPreset,
    CfsOperation,
    CfsPrinterStatus,
} from '@/components/panels/cfs/protocol'

interface CfsPanelInstance extends Vue {
    _render(): VNode
    filteredMaterials: CfsMaterialPreset[]
    chooseMaterial(preset: CfsMaterialPreset): void
    resetProfile(): void
    profileTemperature: number | null | undefined
    profilePage: 'details' | 'material' | 'color'
    profile: { readOnly: boolean } | null
    profileReadOnly: boolean
    selectedIndex: number | null
    operation: CfsOperation | null
    readingRfid: boolean
    operationSlotIndex: number | null
    operationSlotLabel: string
    spoolActivity(index: number): string | undefined
    error: string
    visibleUnit: CfsBox | undefined
    slotFill(index: number, online: boolean): string
    slotColor(index: number, online: boolean): string | undefined
    selectUnit(address: number): void
    select(index: number): void
    submit(action: CfsAction, index?: number): Promise<void>
    isRfid(index: number): boolean
    openProfile(index: number): Promise<void>
    saveProfile(): Promise<void>
    availableSettings: { field: keyof CfsPrinterStatus }[]
    canSubmit(action: 'rfid_refresh', slot: CfsPrinterStatus['slots'][number]): boolean
    canChangeSetting(setting: { field: keyof CfsPrinterStatus }): boolean
    canOpenSettings: boolean
    settingsError: string
    refillGroups: { material: string; color: string; slots: string[] }[]
    setCfsSetting(setting: { field: keyof CfsPrinterStatus }, enabled: boolean): Promise<void>
    isLoaded(index: number): boolean
}

function descendants(node: VNode): VNode[] {
    return [node, ...(node.componentOptions?.children ?? node.children ?? []).flatMap(descendants)]
}

function fixture() {
    const api = Vue.observable<CfsApiStatus>({
        api_version: 1,
        session_id: 'test',
        next_request_id: 'test:1',
        topology: 'connected-boxes',
        backend_ready: true,
        active_request_id: null,
        capabilities: { operations: ['load', 'unload', 'rfid_refresh'] },
        results: [],
    })
    const box: CfsPrinterStatus = {
        data_ready: true,
        driver_ready: true,
        runout_swap_enabled: false,
        rfid_insert_reading_enabled: true,
        loaded_slot: null,
        boxes: Array.from({ length: 4 }, (_, unit) => ({
            address: unit + 1,
            online: true,
            slots: Array.from({ length: 4 }, (_, slot) => unit * 4 + slot),
            temp_c: null,
            humidity_pct: null,
            fault: null,
        })),
        slots: Array.from({ length: 17 }, (_, index) => ({
            index,
            present: true,
            loaded: false,
            material: 'PETG',
            color: '#12ABEF',
            name: '',
            external: index === 16,
        })),
        recovery: { blocked: false, reason: null },
        operation: null,
    }

    const printer = Vue.observable({
        box,
        box_api: api,
        filament_catalog: undefined as { presets: Record<string, CfsMaterialPreset> } | undefined,
        configfile: { settings: { extruder: { min_extrude_temp: 170, max_temp: 300 } } },
    })
    const server = Vue.observable({ klippy_connected: true, klippy_state: 'ready' })
    const socket = Vue.observable({ isConnected: true })
    const request = vi.fn().mockResolvedValue({ ok: false, error: { message: 'Test response' } })
    const panel = new CfsPanel({
        beforeCreate() {
            Object.assign(this, {
                $store: {
                    state: {
                        printer,
                        server,
                        socket,
                    },
                },
                $socket: { request },
                $t: (key: string, values?: { slot: string }) => values?.slot ?? key,
            })
        },
    })
    return { panel: panel as unknown as CfsPanelInstance, api, box, request, server, socket, printer }
}

describe('K2 CFS dashboard', () => {
    it('disables RFID refresh across all boxes until filament is unloaded', () => {
        const { panel, box } = fixture()
        for (const loaded of [0, 15, 16]) {
            box.loaded_slot = loaded
            for (const slot of box.slots.slice(0, 16)) {
                expect(panel.canSubmit('rfid_refresh', slot)).toBe(false)
            }
        }
        box.loaded_slot = null
        expect(panel.canSubmit('rfid_refresh', box.slots[0])).toBe(true)
        panel.$destroy()
    })

    it('shrinks the colored winding with remaining filament and handles unknown or stale readings', () => {
        const { panel, box } = fixture()
        const slot = box.slots[15]
        for (const [percent, fill] of [
            [0, '35%'],
            [50, '50%'],
            [100, '65%'],
            [-10, '35%'],
            [150, '65%'],
            [null, '65%'],
            [undefined, '65%'],
            [NaN, '65%'],
        ] as const) {
            slot.rfid_percent = percent
            expect(panel.slotFill(15, true)).toBe(fill)
        }
        slot.rfid_percent = 0
        expect(panel.slotFill(15, false)).toBe('65%')
        box.data_ready = false
        expect(panel.slotFill(15, true)).toBe('65%')
        box.data_ready = true
        slot.present = false
        expect(panel.slotFill(15, true)).toBe('65%')
        panel.$destroy()
    })

    it('renders RFID beside the material type and keeps pencil buttons below all spools', () => {
        const { panel, box } = fixture()
        panel.selectUnit(4)
        Object.assign(box.slots[15], { material: 'PLA', name: 'Hyper PLA', rfid_percent: 0 })
        Object.assign(box.slots[16], { material: 'PLA', name: 'Hyper PLA', rfid_identified: true })
        const nodes = descendants(panel._render())
        const materials = nodes.filter((node) => node.data?.staticClass === 'cfs-material')
        expect(materials).toHaveLength(5)
        const identified = materials.filter((node) =>
            descendants(node).some((child) => /cfs-?rfid-?icon/i.test(child.componentOptions?.tag ?? child.tag ?? ''))
        )
        expect(identified).toHaveLength(2)
        for (const node of identified) {
            expect(
                descendants(node)
                    .map((child) => child.text ?? '')
                    .join('')
                    .trim()
            ).toBe('PLA')
        }
        expect(nodes.filter((node) => node.text?.trim() === mdiPencil)).toHaveLength(5)
        panel.$destroy()
    })

    it('shows refills in slot order for matching material and color on online CFS units', () => {
        const { panel, box } = fixture()
        for (const slot of box.slots) slot.present = false
        box.boxes[2].online = false

        const spools: [number, string, string][] = [
            [0, 'PETG', '#AABBCC'],
            [1, 'PETG', 'invalid'],
            [2, 'PLA', 'AABBCC'],
            [3, 'PETG', '112233'],
            [4, 'petg', 'aabbcc'],
            [6, 'PETG', '112233'],
            [8, 'PETG', 'AABBCC'],
            [16, 'PETG', 'AABBCC'],
        ]
        for (const [index, material, color] of spools) {
            Object.assign(box.slots[index], { present: true, material, color })
        }
        box.boxes.reverse()

        expect(panel.refillGroups).toEqual([
            { material: 'PETG', color: '#AABBCC', slots: ['1A', '2A'] },
            { material: 'PETG', color: '#112233', slots: ['1D', '2C'] },
        ])
        panel.$destroy()
    })

    it('disables the CFS settings gear during printing and pauses', () => {
        for (const state of ['printing', 'paused']) {
            const { panel } = fixture()
            Object.defineProperty(panel, 'printer_state', { value: state })
            expect(panel.canOpenSettings).toBe(false)
            panel.$destroy()
        }
    })

    it('locks RFID controls across units until the last automatic read ends', async () => {
        const { panel, box, request } = fixture()
        box.rfid_startup_reading_enabled = true
        const [refill, insertion, startup] = panel.availableSettings
        const setReading = (index: number, reading: boolean) => {
            box.slots.splice(index, 1, { ...box.slots[index], rfid_reading: reading })
        }
        setReading(0, true)
        setReading(15, true)
        expect(panel.canOpenSettings).toBe(false)
        expect(panel.canChangeSetting(refill)).toBe(true)
        for (const setting of [insertion, startup]) {
            expect(panel.canChangeSetting(setting)).toBe(false)
            await panel.setCfsSetting(setting, false)
        }
        expect(request).not.toHaveBeenCalled()
        for (const slot of box.slots.slice(0, 16)) {
            expect(panel.canSubmit('rfid_refresh', slot)).toBe(false)
        }
        setReading(0, false)
        expect(panel.canOpenSettings).toBe(false)
        expect(panel.canSubmit('rfid_refresh', box.slots[0])).toBe(false)
        expect(panel.canChangeSetting(startup)).toBe(false)
        setReading(15, false)
        expect(panel.canOpenSettings).toBe(true)
        expect(panel.canSubmit('rfid_refresh', box.slots[0])).toBe(true)
        expect(panel.canChangeSetting(insertion)).toBe(true)
        expect(panel.canChangeSetting(startup)).toBe(true)
        panel.$destroy()
    })

    it('changes supported CFS settings using printer status and reports rejected writes', async () => {
        const { panel, api, box, request } = fixture()
        const [refill, insertion] = panel.availableSettings
        expect(panel.availableSettings.map((setting) => setting.field)).toEqual([
            'runout_swap_enabled',
            'rfid_insert_reading_enabled',
        ])

        api.active_request_id = 'test:1'
        await panel.setCfsSetting(refill, true)
        expect(request).not.toHaveBeenCalled()

        api.active_request_id = null
        await panel.setCfsSetting(refill, true)
        expect(request).toHaveBeenLastCalledWith('printer.gcode.script', { script: '_BOX_SET_RUNOUT_SWAP ENABLE=1' })
        expect(box.runout_swap_enabled).toBe(false)

        request.mockRejectedValueOnce(new Error('Printer rejected the change'))
        await panel.setCfsSetting(insertion, false)
        expect(request).toHaveBeenLastCalledWith('printer.gcode.script', {
            script: '_BOX_SET_RFID_INSERT_READING ENABLE=0',
        })
        expect(panel.settingsError).toContain('Settings.SaveFailed')
        expect(box.rfid_insert_reading_enabled).toBe(true)
        panel.$destroy()
    })

    it('falls back to generic materials and saves supported presets on the external spool', async () => {
        const { panel, printer, api, request } = fixture()
        expect(panel.filteredMaterials.map((preset) => preset.name)).toEqual(['ABS', 'ASA', 'PETG', 'PLA'])
        api.capabilities.profile_write = ['target_temp']
        printer.filament_catalog = {
            presets: {
                'rfid-01001': { name: 'Hyper PLA', material: 'PLA', brand: 'Creality', target_temp: 215 },
                'rfid-00017': { name: 'Generic PPS', material: 'PPS', target_temp: 335 },
            },
        }
        request.mockResolvedValue({
            ok: true,
            slot: 'external',
            topology: api.topology,
            revision: 'revision',
            profile: { material: 'PLA', color: '#12ABEF', brand: '', name: '', target_temperature: 220 },
        })
        await panel.openProfile(16)
        expect(panel.filteredMaterials.map((preset) => preset.name)).toEqual(['Hyper PLA'])
        expect(panel.profileTemperature).toBe(220)
        panel.chooseMaterial(panel.filteredMaterials[0])
        expect(panel.profileTemperature).toBe(215)
        await panel.saveProfile()
        expect(request.mock.calls.at(-1)?.slice(0, 2)).toEqual([
            'printer.box.api.profile',
            {
                request: {
                    api_version: 1,
                    slot: 'external',
                    topology: api.topology,
                    if_revision: 'revision',
                    changes: {
                        material: 'PLA',
                        brand: 'Creality',
                        name: 'Hyper PLA',
                        color: '#12ABEF',
                        target_temp: 215,
                    },
                },
            },
        ])
        await panel.openProfile(16)
        panel.resetProfile()
        panel.chooseMaterial(panel.filteredMaterials[0])
        expect(panel.profileTemperature).toBe(215)
        panel.chooseMaterial({ name: 'Other PLA', material: 'PLA', target_temp: 225 })
        expect(panel.profileTemperature).toBe(225)
    })

    it('hides the entire panel when Klipper is unavailable and restores it on recovery', () => {
        const { panel, server, socket } = fixture()
        const render = () => panel._render()

        expect(render().isComment).toBe(false)
        for (const state of ['startup', 'shutdown', 'error']) {
            server.klippy_state = state
            expect(render().isComment).toBe(true)
        }
        server.klippy_state = 'ready'
        server.klippy_connected = false
        expect(render().isComment).toBe(true)
        server.klippy_connected = true
        socket.isConnected = false
        expect(render().isComment).toBe(true)
        socket.isConnected = true
        expect(render().isComment).toBe(false)
        panel.$destroy()
    })

    it('tracks the RFID request slot independently of the selection and scan phase', () => {
        const { panel, api } = fixture()
        panel.selectUnit(1)
        panel.select(0)
        api.active_request_id = 'test:1'
        api.results.push({
            request_id: 'test:1',
            request: { operation: 'rfid_refresh', slot: 15, topology: api.topology },
            state: 'accepted',
            terminal: false,
            cancel_requested: false,
            uncertain: false,
            progress: null,
            error: null,
        })
        const operation = api.results[0]
        expect(panel.operationSlotLabel).toBe('4D')
        expect(panel.readingRfid).toBe(false)
        operation.state = 'running'
        expect(panel.canOpenSettings).toBe(false)
        expect(panel.readingRfid).toBe(true)
        expect(panel.operationSlotIndex).toBe(15)
        expect(panel.selectedIndex).toBe(0)
        operation.cancel_requested = true
        expect(panel.readingRfid).toBe(true)
        operation.state = 'resolving_metadata'
        expect(panel.readingRfid).toBe(false)
        expect(panel.operationSlotLabel).toBe('4D')
        api.topology = 'updated'
        expect(panel.operationSlotIndex).toBeNull()
        panel.$destroy()
    })

    it('animates simultaneous startup reads and a later insertion without a request', () => {
        const { panel, box } = fixture()
        box.data_ready = false
        box.slots[0].rfid_reading = true
        box.slots[1].rfid_reading = true
        expect(panel.spoolActivity(0)).toBe('cfs-spool-feeding')
        expect(panel.spoolActivity(1)).toBe('cfs-spool-feeding')
        expect(panel.spoolActivity(2)).toBeUndefined()
        box.data_ready = true
        box.slots[0].rfid_reading = false
        box.slots[1].rfid_reading = false
        box.slots[15].rfid_reading = true
        expect(panel.spoolActivity(0)).toBeUndefined()
        expect(panel.spoolActivity(15)).toBe('cfs-spool-feeding')
        box.slots[15].rfid_reading = false
        expect(panel.spoolActivity(15)).toBeUndefined()
        panel.$destroy()
    })

    it('follows the driver during a tool change without an API request', () => {
        const { panel, box } = fixture()
        box.operation = {
            state: 'running',
            message: null,
            source: 0,
            target: 15,
            steps: [{ name: 'unload', state: 'active' }],
        }
        expect(panel.spoolActivity(0)).toBe('cfs-spool-retracting')
        expect(panel.spoolActivity(15)).toBeUndefined()
        box.operation.steps = [{ name: 'load', state: 'active' }]
        expect(panel.spoolActivity(0)).toBeUndefined()
        expect(panel.spoolActivity(15)).toBe('cfs-spool-feeding')
        box.operation.steps = [{ name: 'purge', state: 'active' }]
        expect(panel.spoolActivity(15)).toBe('cfs-spool-feeding')
        box.operation.state = 'failed'
        expect(panel.spoolActivity(15)).toBeUndefined()
        box.operation.state = 'running'
        box.operation.target = null
        expect(panel.spoolActivity(15)).toBeUndefined()
        panel.$destroy()
    })

    it('floats temporary CFS messages together and keeps persistent faults inline', () => {
        const { panel, box, api } = fixture()
        Object.assign(panel, { $vuetify: { breakpoint: { xsOnly: false } } })
        const count = (tag: string) =>
            descendants(panel._render()).filter((node) =>
                (node.componentOptions?.tag ?? node.tag ?? '').toLowerCase().replace(/-/g, '').endsWith(tag)
            ).length
        box.data_ready = false
        expect(count('vsnackbar')).toBe(1)
        expect(count('valert')).toBe(0)
        box.data_ready = true
        box.operation = { state: 'running', message: 'Loading filament' }
        panel.error = 'Temporary failure'
        expect(count('vsnackbar')).toBe(1)
        expect(count('valert')).toBe(0)
        panel.error = ''
        box.operation = null
        api.results.push({
            request_id: 'test:1',
            request: { operation: 'load', slot: 0, topology: api.topology },
            state: 'running',
            terminal: false,
            cancel_requested: false,
            uncertain: false,
            progress: null,
            error: null,
        })
        expect(count('vsnackbar')).toBe(1)
        expect(count('valert')).toBe(0)
        box.recovery.blocked = true
        box.boxes.forEach((unit) => {
            unit.fault = { title: 'Jam', message: 'Check path' }
        })
        expect(count('valert')).toBe(0)
        box.boxes[1].fault = { title: 'Check feed', message: 'Check spool', category: 'advisory' }
        const notices = cfsAlerts(box)
        expect(notices.map((item) => item.address)).toEqual([null, 1, 2, 3, 4])
        expect(notices.map((item) => item.type)).toEqual(['error', 'error', 'warning', 'error', 'error'])
        box.recovery.blocked = false
        box.boxes.forEach((unit) => {
            unit.fault = null
        })
        expect(cfsAlerts(box)).toEqual([])
        expect(cfsAlerts(undefined)).toEqual([])
        panel.$destroy()
    })

    it.each([0, 4, 8, 12, 16])(
        'does not report planned external tool-change attendance as a fault (slot %i)',
        (target) => {
            const { box, panel } = fixture()
            box.boxes = box.boxes.slice(0, target / 4)
            box.slots = box.slots.slice(0, target + 1)
            box.slots[target].external = true
            box.recovery = {
                blocked: true,
                automatic: true,
                target,
                step: 'attendance',
                reason: 'Change the spool for T1',
            }
            box.filament_prompt = { kind: 'change', start: false, title: 'Change filament', ready: false }
            box.operation = {
                state: 'waiting',
                source: null,
                target,
                target_tool: 1,
                message: 'Change the spool for T1',
                steps: [
                    { name: 'cut', state: 'done' },
                    { name: 'insert', state: 'active' },
                ],
            }
            expect(cfsAlerts(box)).toEqual([])
            box.filament_prompt.ready = true
            expect(cfsAlerts(box)).toEqual([])
            if (target > 0) {
                box.boxes[0].fault = { title: 'Jam', message: 'Check path' }
                expect(cfsAlerts(box)).toEqual([{ address: 1, title: 'Jam', message: 'Check path', type: 'error' }])
                box.boxes[box.boxes.length - 1].fault = {
                    title: 'Check feed',
                    message: 'Check spool',
                    category: 'advisory',
                }
                const alerts = cfsAlerts(box)
                expect(alerts.map(({ address, type }) => ({ address, type }))).toEqual(
                    target === 4
                        ? [{ address: 1, type: 'warning' }]
                        : [
                              { address: 1, type: 'error' },
                              { address: target / 4, type: 'warning' },
                          ]
                )
            }
            panel.$destroy()
        }
    )

    it('keeps actual and unrecognized recovery errors visible', () => {
        const { box, panel } = fixture()
        const recovery = {
            blocked: true,
            automatic: true,
            target: 16,
            step: 'attendance',
            reason: 'Change the spool for T1',
        }
        const prompt = { kind: 'change', start: false, title: 'Change filament', ready: false }
        const operation = { state: 'waiting', target: 16, target_tool: 1, message: recovery.reason }
        const cases: [Partial<CfsPrinterStatus>, string][] = [
            [{ recovery: { ...recovery, reason: 'The external spool change is incomplete' } }, 'incomplete'],
            [{ recovery: { ...recovery, reason: 'External spool ran out' } }, 'runout'],
            [{ data_ready: false }, 'stale status'],
            [{ recovery: { ...recovery, automatic: false } }, 'nonautomatic'],
            [{ recovery: { ...recovery, step: 'load' } }, 'nonattendance'],
            [{ recovery: { ...recovery, target: 0 } }, 'mismatched target'],
            [{ recovery: { ...recovery, target: 0 }, operation: { ...operation, target: 0 } }, 'physical slot'],
            [{ recovery: { blocked: true, reason: recovery.reason } }, 'legacy status'],
            [{ filament_prompt: { ...prompt, start: true } }, 'startup'],
            [{ filament_prompt: { ...prompt, kind: 'insert' } }, 'insert'],
            [{ filament_prompt: { ...prompt, kind: 'pull' } }, 'pull'],
            [{ filament_prompt: null }, 'no prompt'],
            [{ operation: null }, 'no operation'],
            [{ operation: { ...operation, state: 'failed' } }, 'failed operation'],
            [{ operation: { ...operation, target_tool: undefined } }, 'no logical tool'],
            [{ operation: { ...operation, target_tool: 2 } }, 'mismatched tool'],
            [{ operation: { ...operation, target_tool: 1.5 } }, 'invalid tool'],
        ]
        for (const [overrides, label] of cases) {
            Object.assign(box, { data_ready: true, recovery, filament_prompt: prompt, operation }, overrides)
            expect(cfsAlerts(box), label).toEqual([
                { address: null, title: '', message: box.recovery.reason, type: 'error' },
            ])
        }
        panel.$destroy()
    })

    it('animates the spool that is feeding or retracting during a filament change', () => {
        const { panel, api } = fixture()
        api.active_request_id = 'test:1'
        api.results.push({
            request_id: 'test:1',
            request: { operation: 'load', slot: 15, topology: api.topology },
            state: 'running',
            terminal: false,
            cancel_requested: false,
            uncertain: false,
            progress: { message: null, state: 'running', source: 0, steps: [{ name: 'heat', state: 'active' }] },
            error: null,
        })
        const operation = api.results[0]
        expect(panel.spoolActivity(15)).toBe('cfs-spool-active')
        expect(panel.spoolActivity(0)).toBeUndefined()

        operation.progress!.steps = [{ name: 'unload', state: 'active' }]
        expect(panel.spoolActivity(0)).toBe('cfs-spool-retracting')
        expect(panel.spoolActivity(15)).toBeUndefined()
        expect(panel.operationSlotLabel).toBe('1A')

        operation.progress!.steps = [{ name: 'load', state: 'active' }]
        expect(panel.spoolActivity(15)).toBe('cfs-spool-feeding')
        expect(panel.spoolActivity(0)).toBeUndefined()
        expect(panel.operationSlotLabel).toBe('4D')

        operation.request = { operation: 'unload', slot: 'external', topology: api.topology }
        operation.progress = { message: null, state: 'running', source: 16, steps: [{ name: 'pull', state: 'active' }] }
        expect(panel.spoolActivity(16)).toBe('cfs-spool-active')

        operation.state = 'waiting_for_user'
        operation.terminal = true
        expect(panel.spoolActivity(16)).toBeUndefined()
        panel.$destroy()
    })

    it('expires completed notices after five seconds and errors after thirty', async () => {
        vi.useFakeTimers()
        const { panel, api } = fixture()
        try {
            const operation: CfsOperation = {
                request_id: 'test:1',
                request: { operation: 'unload' },
                state: 'succeeded',
                terminal: true,
                cancel_requested: false,
                uncertain: false,
                progress: null,
                error: null,
            }
            api.results.push(operation)
            await Vue.nextTick()
            expect(panel.operation?.state).toBe('succeeded')
            vi.advanceTimersByTime(4_999)
            expect(panel.operation).not.toBeNull()
            vi.advanceTimersByTime(1)
            expect(panel.operation).toBeNull()

            api.results.push({
                ...operation,
                request_id: 'test:2',
                state: 'failed',
                error: { code: 'test', message: 'Failed' },
            })
            await Vue.nextTick()
            expect(panel.operation?.state).toBe('failed')
            vi.advanceTimersByTime(29_999)
            expect(panel.operation).not.toBeNull()
            vi.advanceTimersByTime(1)
            expect(panel.operation).toBeNull()

            panel.error = 'Local error'
            await Vue.nextTick()
            vi.advanceTimersByTime(30_000)
            expect(panel.error).toBe('')
        } finally {
            panel.$destroy()
            vi.useRealTimers()
        }
    })

    it('refreshes the chosen slot without changing the selected spool', async () => {
        const { panel, request } = fixture()
        panel.select(16)
        await panel.submit('rfid_refresh', 15)
        expect(request).toHaveBeenCalledWith('printer.box.api.submit', {
            request: expect.objectContaining({ operation: 'rfid_refresh', slot: 15 }),
        })
        expect(panel.selectedIndex).toBe(16)
        panel.$destroy()
    })

    it('marks only the loaded slot, including after switching boxes', () => {
        const { panel, box } = fixture()
        box.loaded_slot = 15
        panel.selectUnit(2)
        expect(panel.isLoaded(7)).toBe(false)
        panel.selectUnit(4)
        expect(panel.isLoaded(15)).toBe(true)
        panel.$destroy()
    })

    it('treats live RFID metadata as read only and saves manual profiles with their revision', async () => {
        const { panel, box, request } = fixture()
        const profile = { material: 'PETG', color: '#12ABEF', brand: '', name: '' }
        request.mockResolvedValue({
            ok: true,
            slot: 15,
            topology: 'connected-boxes',
            revision: 'profile-1',
            profile,
        })
        box.slots[15].rfid_percent = 0
        expect(panel.isRfid(15)).toBe(true)
        await panel.openProfile(15)
        await panel.saveProfile()
        expect(request).toHaveBeenCalledTimes(1)

        box.slots[15].rfid_percent = null
        await panel.openProfile(15)
        await panel.saveProfile()
        expect(request).toHaveBeenLastCalledWith('printer.box.api.profile', {
            request: {
                api_version: 1,
                slot: 15,
                topology: 'connected-boxes',
                if_revision: 'profile-1',
                changes: { ...profile, target_temp: undefined },
            },
        })
        panel.$destroy()
    })

    it('keeps an RFID-identified external profile editable unless the current print uses it', async () => {
        const { panel, box, request } = fixture()
        box.slots[16].rfid_identified = true
        request.mockResolvedValue({
            ok: true,
            slot: 'external',
            topology: 'connected-boxes',
            revision: 'profile-1',
            profile: { material: 'PLA', color: '#9E007E', brand: 'Creality', name: 'Hyper PLA' },
        })
        Vue.set(box, 'print_locked_slots', [16])
        await panel.openProfile(16)
        expect(panel.profileReadOnly).toBe(true)
        await panel.saveProfile()
        expect(request).toHaveBeenCalledTimes(1)
        Vue.set(box, 'print_locked_slots', [15])
        expect(panel.profileReadOnly).toBe(false)
        await panel.saveProfile()
        expect(request).toHaveBeenCalledTimes(2)
        panel.$destroy()
    })

    it('opens each newly loaded spool on the details page after dismissing a picker', async () => {
        const { panel, box, request } = fixture()
        request.mockResolvedValue({
            ok: true,
            slot: 16,
            topology: 'connected-boxes',
            revision: 'profile-1',
            profile: { material: 'PETG', color: '#12ABEF', brand: '', name: '' },
        })
        await panel.openProfile(16)
        for (const page of ['material', 'color'] as const) {
            panel.profilePage = page
            panel.profile = null
            box.slots[15].rfid_percent = 0
            request.mockResolvedValue({
                ok: true,
                slot: 15,
                topology: 'connected-boxes',
                revision: 'profile-2',
                profile: { material: 'PETG', color: '#12ABEF', brand: '', name: '' },
            })
            await panel.openProfile(15)
            expect(panel.profile).toMatchObject({ readOnly: true })
            expect(panel.profilePage).toBe('details')
        }
        panel.$destroy()
    })

    it('uses each box slot’s reported color and suppresses unavailable colors', () => {
        const { panel, box } = fixture()
        box.slots[0].color = '#30b7aa'
        box.slots[15].color = '8070da'
        expect(panel.slotColor(0, true)).toBe('#30b7aa')
        expect(panel.slotColor(15, true)).toBe('#8070da')
        expect(panel.slotColor(15, false)).toBeUndefined()

        box.slots[15].present = false
        expect(panel.slotColor(15, true)).toBeUndefined()
        panel.$destroy()
    })

    it('starts without a selected spool even when a CFS is feeding', () => {
        const { panel, box } = fixture()
        box.loaded_slot = 15
        expect(panel.selectedIndex).toBeNull()
        expect(panel.visibleUnit?.address).toBe(4)
        panel.$destroy()
    })

    it('clears the chosen spool when switching between CFS units', async () => {
        const { panel, request } = fixture()
        panel.select(15)
        panel.selectUnit(2)
        expect(panel.visibleUnit?.slots).toEqual([4, 5, 6, 7])
        expect(panel.selectedIndex).toBeNull()
        await panel.submit('load')
        expect(request).not.toHaveBeenCalled()

        panel.select(16)
        expect(panel.selectedIndex).toBe(16)
        panel.$destroy()
    })

    it('routes Load and Unload to the selected physical slot across CFS units', async () => {
        const { panel, box, request } = fixture()
        box.loaded_slot = 15
        panel.select(15)
        panel.selectUnit(2)
        await panel.submit('unload')
        expect(request).not.toHaveBeenCalled()

        panel.select(5)
        await panel.submit('load')
        expect(request).toHaveBeenLastCalledWith('printer.box.api.submit', {
            request: expect.objectContaining({ operation: 'load', slot: 5 }),
        })

        panel.selectUnit(4)
        panel.select(15)
        await panel.submit('unload')
        expect(request).toHaveBeenLastCalledWith('printer.box.api.submit', {
            request: expect.objectContaining({ operation: 'unload', slot: 15 }),
        })
        panel.$destroy()
    })

    it('uses the global physical index for the last slot on box four', async () => {
        const { panel, request } = fixture()
        panel.select(15)
        await panel.submit('load')
        expect(request).toHaveBeenCalledWith('printer.box.api.submit', {
            request: {
                api_version: 1,
                request_id: 'test:1',
                topology: 'connected-boxes',
                operation: 'load',
                slot: 15,
            },
        })
        panel.$destroy()
    })

    it('shows load and unload without unit readings when only the external spool is available', () => {
        const { panel, box } = fixture()
        box.boxes = []
        box.slots = box.slots.filter((slot) => slot.external)
        panel.select(16)
        const nodes = descendants(panel._render())
        const labels = nodes.map((node) => node.text?.trim())
        expect(labels).toContain('Panels.CfsPanel.Actions.load')
        expect(labels).toContain('Panels.CfsPanel.Actions.unload')
        expect(nodes.some((node) => node.data?.staticClass?.includes('cfs-readings'))).toBe(false)
        panel.$destroy()
    })

    it('uses the external token to unload the external spool', async () => {
        const { panel, box, request } = fixture()
        box.loaded_slot = 16
        panel.select(16)
        await panel.submit('unload')
        expect(request).toHaveBeenCalledWith('printer.box.api.submit', {
            request: expect.objectContaining({ operation: 'unload', slot: 'external' }),
        })
        panel.$destroy()
    })

    it('does not submit work using a selection made before the topology changed', async () => {
        const { panel, api, request } = fixture()
        panel.select(15)
        expect(panel.selectedIndex).toBe(15)
        api.topology = 'reconnected'
        await panel.submit('load')
        expect(request).not.toHaveBeenCalled()
        panel.$destroy()
    })
})
