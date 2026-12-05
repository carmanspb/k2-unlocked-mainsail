// @vitest-environment jsdom
import Vue from 'vue'
import { describe, expect, it } from 'vitest'
import ExtruderControlPanel from '@/components/panels/ExtruderControlPanel.vue'

interface ExtruderControlPanelInstance extends Vue {
    showTools: boolean
    toolchangeMacros: string[]
}

function fixture() {
    const printer = Vue.observable({
        gcode: { commands: { T0: {}, T1: {} } },
        box_api: undefined as { api_version: number } | undefined,
        box: undefined as object | undefined,
    })
    const extruder = Vue.observable({ showTools: undefined as boolean | undefined })
    const panel = new ExtruderControlPanel({
        beforeCreate() {
            Object.assign(this, {
                $store: { state: { printer, gui: { view: { extruder } } } },
            })
        },
    }) as unknown as ExtruderControlPanelInstance

    return { panel, printer, extruder }
}

describe('Extruder control tool selector', () => {
    it('hides the generic tool selector only when the K2 CFS API is detected', () => {
        const { panel, printer, extruder } = fixture()
        try {
            extruder.showTools = true
            expect(panel.showTools).toBe(true)

            printer.box_api = { api_version: 1 }
            expect(panel.showTools).toBe(true)

            printer.box = {}
            expect(panel.showTools).toBe(false)
            expect(panel.toolchangeMacros).toEqual(['T0', 'T1'])

            printer.box_api = { api_version: 2 }
            expect(panel.showTools).toBe(true)

            printer.box_api = undefined
            expect(panel.showTools).toBe(true)
        } finally {
            panel.$destroy()
        }
    })

    it('preserves the default and saved tool selector setting for other printers', () => {
        const { panel, extruder } = fixture()
        try {
            expect(panel.showTools).toBe(true)
            extruder.showTools = false
            expect(panel.showTools).toBe(false)
        } finally {
            panel.$destroy()
        }
    })
})
