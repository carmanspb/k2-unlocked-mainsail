import { describe, expect, it } from 'vitest'
import {
    cfsPrintCommand,
    eligibleSlots,
    fileFilaments,
    hasCfsPrintSources,
    suggestPrintMap,
    validPrintMap,
    type PrintStatus,
} from '@/components/panels/cfs/print-map'

const status: PrintStatus = {
    data_ready: true,
    loaded_slot: null,
    filament_detected: false,
    boxes: [
        { address: 1, online: true, slots: [0, 1, 2, 3] },
        { address: 2, online: false, slots: [4, 5, 6, 7] },
        { address: 4, online: true, slots: [12, 13, 14, 15] },
    ],
    slots: [
        { index: 0, present: true, material: 'PETG', color: '#FF0000', external: false },
        { index: 1, present: true, material: 'PLA', color: '#FF0000', external: false },
        { index: 4, present: true, material: 'PLA', color: '#0000FF', external: false },
        { index: 14, present: true, material: 'PLA', color: '#0000FF', external: false },
        { index: 16, present: true, material: 'PLA', color: '#FFFFFF', external: true },
    ],
}

describe('CFS print mapping', () => {
    it('recognizes configured CFS slots while unit records are temporarily absent', () => {
        expect(hasCfsPrintSources({ boxes: [], slots: status.slots })).toBe(true)
        expect(hasCfsPrintSources({ boxes: [], slots: status.slots.filter((slot) => slot.external) })).toBe(false)
    })

    it('uses only filaments with weight and maps across online units by material and color', () => {
        const filaments = fileFilaments({
            filament_colors: ['#FF0000', '#00FF00', '#0000FF'],
            filament_type: 'PLA;PLA;PLA',
            filament_weights: [4, 0, 3],
        })
        expect(filaments.map((filament) => filament.tool)).toEqual([0, 2])
        expect(suggestPrintMap(filaments, status)).toEqual({ 0: 1, 2: 14 })
        expect(validPrintMap(filaments, status, { 0: 1, 2: 14 })).toBe(true)
        expect(validPrintMap(filaments, status, { 0: 0, 2: 4 })).toBe(false)
        expect(cfsPrintCommand('models/test.gcode', filaments, { 0: 1, 2: 14 })).toBe(
            'BOX_PRINT_START FILENAME="models/test.gcode" MAP=0:1,2:14'
        )
    })

    it('uses project extruder colors before filament preset colors', () => {
        const filaments = fileFilaments({
            extruder_colors: ['#FF0000', '#0000FF'],
            filament_colors: ['#0000FF', '#FF0000'],
            filament_type: 'PLA;PLA',
            filament_weights: [1, 1],
        })
        expect(filaments.map((filament) => filament.color)).toEqual(['#FF0000', '#0000FF'])
        expect(suggestPrintMap(filaments, status)).toEqual({ 0: 1, 1: 14 })
    })

    it('does not offer offline slots or the external spool for a multicolor file', () => {
        expect(eligibleSlots(status, 2).map((slot) => slot.index)).toEqual([0, 1, 14])
        expect(
            validPrintMap(
                [
                    { tool: 0, material: 'PLA', color: '' },
                    { tool: 1, material: 'PLA', color: '' },
                ],
                status,
                { 0: 1, 1: 16 }
            )
        ).toBe(false)
    })

    it('allows one loaded external spool for a single filament and leaves ambiguous matches unselected', () => {
        const external = { ...status, loaded_slot: 16, filament_detected: true }
        expect(eligibleSlots(external, 1).map((slot) => slot.index)).toContain(16)
        expect(suggestPrintMap([{ tool: 0, material: 'PLA', color: '#FFFFFF' }], external)).toEqual({ 0: 16 })
        expect(suggestPrintMap([{ tool: 0, material: 'PLA', color: '' }], status)).toEqual({})
    })

    it('allows the same loaded slot for two tools of the same material', () => {
        const filaments = [
            { tool: 0, material: 'P L A', color: '#FF0000' },
            { tool: 1, material: 'PLA', color: '#FF0000' },
        ]
        expect(validPrintMap(filaments, status, { 0: 1, 1: 1 })).toBe(true)
    })

    it('rejects an unsafe filename', () => {
        expect(() => cfsPrintCommand('bad"file.gcode', [{ tool: 0, material: '', color: '' }], { 0: 1 })).toThrow()
    })
})
