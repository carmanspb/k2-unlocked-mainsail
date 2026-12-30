// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import Vue, { type VNode } from 'vue'
import ExcludeObjectConfirmation from '@/components/dialogs/ExcludeObjectConfirmation.vue'
import ConfirmationDialog from '@/components/dialogs/ConfirmationDialog.vue'
import StatusExcludeObject from '@/components/panels/Status/ExcludeObject.vue'
import en from '@/locales/en.json'
import { exclusionIntent, sameExclusionIntent } from '@/components/dialogs/excludeObject'
import type { PrinterObjectsResponse } from '@/types/moonraker/PrinterRPC'
import type { ExcludeObjectDefinition, PrintStatsState } from '@/types/klipper/status'

interface ExclusionDialogInstance extends Vue {
    _render(): VNode
    open(name: string): Promise<void>
    confirm(): Promise<void>
    showDialog: boolean
}

interface NativeDialogInstance extends Vue {
    cancelButtonComputed: string
    close(): void
    action(): void
}

interface StatusViewInstance extends Vue {
    openCancelObjectDialog(name: string): void
    updateExcludeObjectDialogName(name: string): void
    updateExcludeObjectDialogBool(show: boolean): void
}

const model = (name: string): ExcludeObjectDefinition => ({
    name,
    center: [10, 20],
    polygon: [
        [1, 1],
        [3, 1],
        [2, 3],
    ],
})

function status(
    objects: ExcludeObjectDefinition[] = [model('A')],
    excluded: string[] = [],
    eventtime = 120,
    start = 100,
    filename = 'test.gcode',
    state: PrintStatsState = 'printing'
): PrinterObjectsResponse {
    return {
        eventtime,
        status: {
            print_stats: { state, filename, total_duration: eventtime - start },
            exclude_object: { objects, excluded_objects: excluded },
        },
    }
}

function fixture(...responses: PrinterObjectsResponse[]) {
    const printer = Vue.observable({ print_stats: { filename: 'test.gcode', state: 'printing' } })
    const server = Vue.observable({ klippy_connected: true, klippy_state: 'ready' })
    const socket = Vue.observable({ isConnected: true })
    const dispatch = vi.fn().mockResolvedValue(undefined)
    const toast = vi.fn()
    const request = vi
        .fn()
        .mockImplementation((method: string) =>
            Promise.resolve(method === 'printer.objects.query' ? responses.shift() : 'ok')
        )
    const dialog = new ExcludeObjectConfirmation({
        beforeCreate() {
            Object.assign(this, {
                $store: { state: { printer, server, socket }, dispatch },
                $socket: { request },
                $toast: { error: toast },
                $t: (key: string, args?: { name: string }) => {
                    const label = key.split('.').pop() as keyof typeof en.Panels.StatusPanel.ExcludeObject
                    return en.Panels.StatusPanel.ExcludeObject[label]?.replace('{name}', args?.name ?? '') ?? key
                },
            })
        },
    })
    return { dialog: dialog as unknown as ExclusionDialogInstance, request, dispatch, toast, printer, socket }
}

function renderedDialog(dialog: ExclusionDialogInstance): VNode {
    return dialog._render()
}

function dialogProps(dialog: ExclusionDialogInstance) {
    return renderedDialog(dialog).componentOptions?.propsData as Record<string, unknown> | undefined
}

describe('last printable object intent', () => {
    it('recognizes sole and previously excluded explicit definitions without counting some viewer-only geometry subset', () => {
        expect(exclusionIntent(status(), 'A')?.last).toBe(true)
        expect(exclusionIntent(status([model('A'), model('B')], ['B']), 'A')?.last).toBe(true)
        expect(exclusionIntent(status([model('A'), model('B')]), 'A')?.last).toBe(false)
        expect(exclusionIntent(status([{ name: 'A', center: [1, 2] }]), 'A')?.last).toBe(true)
        expect(
            exclusionIntent(
                status([
                    {
                        name: 'A',
                        polygon: [
                            [1, 1],
                            [2, 1],
                            [2, 2],
                        ],
                    },
                ]),
                'A'
            )?.last
        ).toBe(true)
    })

    it('keeps ordinary legacy exclusion for incomplete or invalid geometry, without guessing from object names', () => {
        expect(exclusionIntent(status([{ name: 'A' }]), 'A')?.last).toBe(false)
        expect(exclusionIntent(status([model('A'), { name: 'B' }], ['B']), 'A')?.last).toBe(false)
        expect(exclusionIntent(status([{ name: 'A', center: [1, NaN] }]), 'A')?.last).toBe(false)
        expect(
            exclusionIntent(
                status([
                    {
                        name: 'A',
                        polygon: [
                            [1, 1],
                            [2, 2],
                        ],
                    },
                ]),
                'A'
            )?.last
        ).toBe(false)
        expect(exclusionIntent(status([model('PURGE_TOWER'), model('A')]), 'A')?.last).toBe(false)
    })

    it('rejects unknown, excluded, malformed and empty definitions', () => {
        expect(exclusionIntent(status(), 'UNKNOWN')).toBeNull()
        expect(exclusionIntent(status([model('A')], ['A']), 'A')).toBeNull()
        expect(exclusionIntent(status([]), 'A')).toBeNull()
        expect(exclusionIntent(status([model('A'), model('A')]), 'A')).toBeNull()
        expect(exclusionIntent(status([model('A'), { name: '' }]), 'A')).toBeNull()
        expect(exclusionIntent(status([model('A')], ['UNKNOWN']), 'A')).toBeNull()
    })

    it('compares fresh job identity and state across pause without silently changing classification', () => {
        const previous = exclusionIntent(status(), 'A')!
        expect(
            sameExclusionIntent(
                previous,
                exclusionIntent(status([model('A')], [], 140, 100, 'test.gcode', 'paused'), 'A')
            )
        ).toBe(true)
        expect(sameExclusionIntent(previous, exclusionIntent(status([model('A')], [], 150, 120), 'A'))).toBe(false)
        expect(
            sameExclusionIntent(previous, exclusionIntent(status([model('A')], [], 150, 100, 'other.gcode'), 'A'))
        ).toBe(false)
        expect(sameExclusionIntent(previous, exclusionIntent(status([model('A'), model('B')]), 'A'))).toBe(false)
    })
})

describe('native object confirmation', () => {
    it('renders the exact native last-object message, OK and Cancel; closing sends no instruction', async () => {
        const { dialog, request, dispatch } = fixture(status())
        await dialog.open('A')
        const props = dialogProps(dialog)
        expect(props?.text).toBe('This is the last object. Excluding it will cancel the print.')
        expect(props?.actionButtonText).toBe('OK')
        expect(props?.actionButtonColor).toBe('error')
        expect(renderedDialog(dialog).componentOptions?.Ctor).toBe(ConfirmationDialog)
        const native = new ConfirmationDialog({
            propsData: { ...props, value: true },
            beforeCreate() {
                Object.assign(this, { $t: () => 'Cancel' })
            },
        }) as unknown as NativeDialogInstance
        expect(native.cancelButtonComputed).toBe('Cancel')
        native.$on('input', (open: boolean) => {
            dialog.showDialog = open
        })
        native.close()
        await dialog.confirm()
        expect(request).toHaveBeenCalledTimes(1)
        expect(dispatch).not.toHaveBeenCalled()
        native.$destroy()
        dialog.$destroy()
    })

    it('uses the normal print cancellation exactly once, after a fresh query, never exclusion', async () => {
        const { dialog, request, dispatch } = fixture(status(), status([model('A')], [], 121))
        await dialog.open('A')
        await Promise.all([dialog.confirm(), dialog.confirm()])
        expect(request.mock.calls.map(([method]) => method)).toEqual([
            'printer.objects.query',
            'printer.objects.query',
            'printer.print.cancel',
        ])
        expect(request).toHaveBeenLastCalledWith('printer.print.cancel', undefined, { loading: 'statusPrintCancel' })
        expect(dispatch).not.toHaveBeenCalled()
        dialog.$destroy()
    })

    it('accepts the native OK click for the last remaining object after earlier exclusions', async () => {
        const objects = [model('A'), model('B')]
        const { dialog, request, dispatch } = fixture(status(objects, ['B']), status(objects, ['B'], 121))
        await dialog.open('A')
        const native = new ConfirmationDialog({
            propsData: { ...dialogProps(dialog), value: true },
            beforeCreate() {
                Object.assign(this, { $t: () => 'Cancel' })
            },
        }) as unknown as NativeDialogInstance
        let action: Promise<void> | undefined
        native.$on('action', () => {
            action = dialog.confirm()
        })
        native.$on('input', (open: boolean) => {
            dialog.showDialog = open
        })
        native.action()
        await action
        expect(dialog.showDialog).toBe(false)
        expect(request.mock.calls.map(([method]) => method)).toEqual([
            'printer.objects.query',
            'printer.objects.query',
            'printer.print.cancel',
        ])
        expect(dispatch).not.toHaveBeenCalled()
        native.$destroy()
        dialog.$destroy()
    })

    it.each([[model('A'), model('B')], [{ name: 'A' }]])(
        'preserves ordinary confirmation and EXCLUDE_OBJECT when not a known final object',
        async (...objects) => {
            const { dialog, request, dispatch } = fixture(status(objects), status(objects, [], 121))
            await dialog.open('A')
            expect(dialogProps(dialog)?.text).toBe('Do you really want to exclude "A"?')
            await dialog.confirm()
            expect(dispatch).toHaveBeenCalledExactlyOnceWith('printer/sendGcode', 'EXCLUDE_OBJECT NAME=A')
            expect(request.mock.calls.map(([method]) => method)).toEqual([
                'printer.objects.query',
                'printer.objects.query',
            ])
            dialog.$destroy()
        }
    )

    it.each([
        status([model('A')], ['A']),
        status([model('A'), model('B')]),
        status([model('A')], [], 150, 130),
        status([model('A')], [], 150, 100, 'other.gcode'),
        status([model('A')], [], 150, 100, 'test.gcode', 'complete'),
    ])('takes no action when last-object confirmation is stale', async (changed) => {
        const { dialog, request, dispatch, toast } = fixture(status(), changed)
        await dialog.open('A')
        await dialog.confirm()
        expect(request).toHaveBeenCalledTimes(2)
        expect(dispatch).not.toHaveBeenCalled()
        expect(toast).toHaveBeenCalledTimes(1)
        dialog.$destroy()
    })

    it('does not silently turn a formerly nonfinal exclusion into cancellation or final exclusion', async () => {
        const objects = [model('A'), model('B')]
        const { dialog, request, dispatch } = fixture(status(objects), status(objects, ['B']))
        await dialog.open('A')
        await dialog.confirm()
        expect(request).toHaveBeenCalledTimes(2)
        expect(dispatch).not.toHaveBeenCalled()
        dialog.$destroy()
    })

    it('both status current object and list/map enter the one confirmation component', () => {
        const open = vi.fn()
        const statusView = new StatusExcludeObject({
            propsData: { showDialog: false },
        }) as unknown as StatusViewInstance
        statusView.$refs.excludeObjectConfirmation = { open } as never
        statusView.openCancelObjectDialog('A')
        statusView.updateExcludeObjectDialogName('B')
        statusView.updateExcludeObjectDialogBool(true)
        expect(open.mock.calls).toEqual([['A'], ['B']])
        statusView.$destroy()
    })
})
