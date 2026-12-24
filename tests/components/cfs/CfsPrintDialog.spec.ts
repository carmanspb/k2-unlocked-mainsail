// @vitest-environment jsdom
import Vue from 'vue'
import { describe, expect, it, vi } from 'vitest'
import CfsPrintDialog from '@/components/panels/cfs/CfsPrintDialog.vue'
import { cfsPrintDialog } from '@/components/panels/cfs/print-dialog-state'

function fixture(metadataRequest?: Promise<unknown>, singleSlot = false) {
    const box = Vue.observable({
        print_mapping_version: 1,
        data_ready: true,
        loaded_slot: null as number | null,
        filament_detected: false,
        operation: null,
        boxes: [
            { address: 1, online: true, slots: [0, 1, 2, 3] },
            { address: 4, online: true, slots: [12, 13, 14, 15] },
        ],
        slots: [
            { index: 1, present: true, material: 'PLA', color: '#FF0000', external: false },
            { index: 16, present: true, material: 'PLA', color: '#FFFFFF', external: true },
            ...(singleSlot ? [] : [{ index: 14, present: true, material: 'PLA', color: '#0000FF', external: false }]),
        ],
    })
    const request = vi.fn().mockImplementation((method: string) => {
        if (method === 'server.files.metadata') {
            if (metadataRequest) return metadataRequest
            return Promise.resolve({
                filament_colors: ['#FF0000', '#0000FF'],
                filament_type: 'PLA;PLA',
                filament_weights: [5, 4],
            })
        }
        return Promise.resolve({})
    })
    const dispatch = vi.fn().mockResolvedValue(undefined)
    const printer = Vue.observable({
        box,
        box_api: { backend_ready: true, active_request_id: null },
        print_stats: { state: 'standby' },
    })
    const server = Vue.observable({ klippy_connected: true, klippy_state: 'ready' })
    const dialog = new CfsPrintDialog({
        beforeCreate() {
            Object.assign(this, {
                $store: {
                    state: {
                        printer,
                        server,
                        socket: { isConnected: true },
                    },
                    dispatch,
                },
                $socket: { request },
                $t: (key: string) => key,
            })
        },
    })
    return { dialog, box, printer, server, request, dispatch }
}

describe('CFS print dialog', () => {
    it.each([
        ['missing metadata', () => Promise.resolve(null), false],
        ['metadata with only total weight', () => Promise.resolve({ filament_weight_total: 5 }), false],
        ['metadata request failure', () => Promise.reject(new Error('Metadata unavailable')), true],
    ])('allows manual slot selection after %s', async (_case, createMetadataRequest, unavailable) => {
        const { dialog, request } = fixture(createMetadataRequest(), true)
        try {
            cfsPrintDialog.filename = 'models/no-filament.gcode'
            await Vue.nextTick()
            await Promise.resolve()
            await Vue.nextTick()

            expect(dialog.filaments).toEqual([{ tool: 0, color: '', material: '' }])
            expect(dialog.metadataUnavailable).toBe(unavailable)
            const choicesFor: unknown = Reflect.get(dialog, 'choicesFor')
            if (typeof choicesFor !== 'function') throw new Error('CFS slot choices are unavailable')
            const choices: Array<{ value: number }> = choicesFor.call(dialog, dialog.filaments[0])
            expect(choices.map((choice) => choice.value)).toEqual([1, 16])
            expect(dialog.mapping).toEqual({})
            expect(dialog.canStart).toBe(false)

            const setMapping: unknown = Reflect.get(dialog, 'setMapping')
            if (typeof setMapping !== 'function') throw new Error('CFS mapping action is unavailable')
            setMapping.call(dialog, 0, 1)
            expect(dialog.canStart).toBe(true)

            const startPrint: unknown = Reflect.get(dialog, 'startPrint')
            if (typeof startPrint !== 'function') throw new Error('CFS start action is unavailable')
            await startPrint.call(dialog)
            expect(request).toHaveBeenCalledWith('printer.gcode.script', {
                script: 'BOX_PRINT_START FILENAME="models/no-filament.gcode" MAP=0:1',
            })
        } finally {
            dialog.$destroy()
            cfsPrintDialog.filename = ''
        }
    })

    it('starts a file without filament metadata through the normal print endpoint', async () => {
        const { dialog, request } = fixture(Promise.resolve({ slicer: 'Unknown' }))
        try {
            cfsPrintDialog.filename = 'models/benchmark.gcode'
            await Vue.nextTick()
            await Promise.resolve()
            await Vue.nextTick()

            expect(dialog.filaments).toEqual([])
            expect(dialog.canStart).toBe(true)
            const startPrint: unknown = Reflect.get(dialog, 'startPrint')
            if (typeof startPrint !== 'function') throw new Error('CFS start action is unavailable')
            await startPrint.call(dialog)
            expect(request).toHaveBeenCalledWith('printer.print.start', { filename: 'models/benchmark.gcode' })
            expect(request).not.toHaveBeenCalledWith('printer.gcode.script', expect.anything())
        } finally {
            dialog.$destroy()
            cfsPrintDialog.filename = ''
        }
    })

    it('offers the configured spool holder and requires loaded filament before starting', async () => {
        const { dialog, box, request } = fixture(Promise.resolve({ filament_type: 'PLA', filament_weights: [5] }))
        try {
            cfsPrintDialog.filename = 'models/single.gcode'
            await Vue.nextTick()
            await Promise.resolve()
            await Vue.nextTick()

            const choicesFor: unknown = Reflect.get(dialog, 'choicesFor')
            if (typeof choicesFor !== 'function') throw new Error('CFS slot choices are unavailable')
            const choices = choicesFor.call(dialog, dialog.filaments[0])
            expect(choices).toContainEqual(expect.objectContaining({ value: 16 }))
            const setMapping: unknown = Reflect.get(dialog, 'setMapping')
            if (typeof setMapping !== 'function') throw new Error('CFS mapping action is unavailable')
            setMapping.call(dialog, 0, 16)
            expect(dialog.canStart).toBe(false)
            const startPrint: unknown = Reflect.get(dialog, 'startPrint')
            if (typeof startPrint !== 'function') throw new Error('CFS start action is unavailable')
            await startPrint.call(dialog)
            expect(request).not.toHaveBeenCalledWith('printer.gcode.script', expect.anything())

            box.loaded_slot = 16
            box.filament_detected = true
            expect(dialog.canStart).toBe(true)
            await startPrint.call(dialog)
            expect(request).toHaveBeenCalledWith('printer.gcode.script', {
                script: 'BOX_PRINT_START FILENAME="models/single.gcode" MAP=0:16',
            })
        } finally {
            dialog.$destroy()
            cfsPrintDialog.filename = ''
        }
    })

    it('closes while metadata is pending and ignores a late response', async () => {
        let resolveMetadata: (value: unknown) => void = () => {
            throw new Error('Metadata request was not created')
        }
        const metadataRequest = new Promise<unknown>((resolve) => {
            resolveMetadata = resolve
        })
        const { dialog } = fixture(metadataRequest)
        try {
            cfsPrintDialog.filename = 'models/slow.gcode'
            await Vue.nextTick()
            expect(dialog.metadataLoading).toBe(true)
            expect(dialog.open).toBe(true)

            const close: unknown = Reflect.get(dialog, 'close')
            if (typeof close !== 'function') throw new Error('CFS close action is unavailable')
            close.call(dialog)
            expect(cfsPrintDialog.filename).toBe('')
            expect(dialog.open).toBe(false)

            resolveMetadata({ filament_colors: ['#FF0000'], filament_type: 'PLA' })
            await Promise.resolve()
            await Vue.nextTick()
            expect(dialog.filaments).toEqual([])
            expect(dialog.mapping).toEqual({})
            expect(dialog.metadataLoading).toBe(false)
        } finally {
            dialog.$destroy()
            cfsPrintDialog.filename = ''
        }
    })

    it('suggests slots across units and starts with one native mapping command', async () => {
        const { dialog, box, printer, server, request } = fixture()
        try {
            cfsPrintDialog.filename = 'models/test.gcode'
            await Vue.nextTick()
            await Promise.resolve()
            await Vue.nextTick()
            expect(dialog.mapping).toEqual({ 0: 1, 1: 14 })
            expect(dialog.hasChoices).toBe(true)
            expect(dialog.canStart).toBe(true)
            printer.print_stats.state = 'printing'
            await Vue.nextTick()
            expect(dialog.canStart).toBe(false)
            printer.print_stats.state = 'paused'
            await Vue.nextTick()
            expect(dialog.canStart).toBe(false)
            printer.print_stats.state = 'standby'
            server.klippy_state = 'shutdown'
            await Vue.nextTick()
            expect(dialog.canStart).toBe(false)
            server.klippy_state = 'ready'
            box.boxes[1].online = false
            await Vue.nextTick()
            expect(dialog.canStart).toBe(false)
            box.boxes[0].online = false
            await Vue.nextTick()
            expect(dialog.hasChoices).toBe(false)
            box.boxes[0].online = true
            box.boxes[1].online = true
            await Vue.nextTick()
            const startPrint: unknown = Reflect.get(dialog, 'startPrint')
            if (typeof startPrint !== 'function') throw new Error('CFS start action is unavailable')
            await startPrint.call(dialog)
            expect(request).toHaveBeenCalledWith('printer.gcode.script', {
                script: 'BOX_PRINT_START FILENAME="models/test.gcode" MAP=0:1,1:14',
            })
            expect(cfsPrintDialog.filename).toBe('')
        } finally {
            dialog.$destroy()
            cfsPrintDialog.filename = ''
        }
    })
})
