import { describe, expect, it } from 'vitest'
import { ThermalDisplay } from '@/store/printer/tempHistory/display'

function show(display: ThermalDisplay, rows: number[], width = 20) {
    const source = rows.map((i) => ({
        date: new Date(i * 1000),
        hotend: i === 13 ? 210 : i === 17 ? 3 : i === 23 ? null : 25,
        bed: i === 15 ? 95 : 40,
        'bed-target': i < 26 ? 0 : 60,
    }))
    return display.displaySource(source, width, ['hotend', 'bed', 'bed-target']).map((row) => row.date.getTime() / 1000)
}

describe('thermal display', () => {
    const rows = Array.from({ length: 100 }, (_, i) => i)
    it('keeps aligned extrema, gap edges, setpoint changes and the newest sample', () => {
        const result = show(new ThermalDisplay(), rows)
        expect(result.length).toBeLessThan(rows.length)
        expect(result).toEqual(expect.arrayContaining([0, 13, 15, 17, 22, 23, 24, 25, 26, 99]))
        expect(result).toEqual([...new Set(result)].sort((a, b) => a - b))
    })
    it('keeps the complete data at full resolution and before layout', () => {
        const display = new ThermalDisplay()
        expect(show(display, rows, 100)).toEqual(rows)
        expect(show(display, rows, 0)).toEqual(rows)
        expect(show(display, [])).toEqual([])
    })

    it('reuses closed buckets but invalidates replaced history', () => {
        const display = new ThermalDisplay()
        let reads = 0
        const source = rows.map((i) => ({
            date: new Date(i * 1000),
            get sensor() {
                reads++
                return i === 12 ? 10 : 0
            },
        }))
        display.displaySource(source, 20, ['sensor'])
        reads = 0
        const next = [...source.slice(1), { date: new Date(100000), sensor: 9 }]
        const result = display.displaySource(next, 20, ['sensor'])
        expect(reads).toBeLessThan(100)
        expect(result).toEqual(new ThermalDisplay().displaySource(next, 20, ['sensor']))
        const replaced = next.map((row) => ({ date: row.date, sensor: row.date.getTime() === 14000 ? 10 : 0 }))
        expect(display.displaySource(replaced, 20, ['sensor'])).toContain(replaced[13])
    })
})
