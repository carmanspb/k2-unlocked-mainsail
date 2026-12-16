import { describe, expect, it } from 'vitest'
import { getDefaultState } from '@/store/gui'

describe('K2 dashboard defaults', () => {
    it('shows camera, CFS and temperature first on mobile and collapses CFS', () => {
        const dashboard = getDefaultState().dashboard
        expect(dashboard.mobileLayout.slice(0, 3).map((panel) => panel.name)).toEqual(['webcam', 'cfs', 'temperature'])
        expect(dashboard.nonExpandPanels.mobile).toContain('cfs-panel')
    })

    it('places CFS and miscellaneous together without duplicate panels', () => {
        const dashboard = getDefaultState().dashboard
        const desktop = [...dashboard.desktopLayout1, ...dashboard.desktopLayout2].map((panel) => panel.name)
        expect(desktop.slice(0, 2)).toEqual(['cfs', 'miscellaneous'])
        expect(new Set(desktop).size).toBe(desktop.length)

        const widescreen = [
            ...dashboard.widescreenLayout1,
            ...dashboard.widescreenLayout2,
            ...dashboard.widescreenLayout3,
        ].map((panel) => panel.name)
        expect(widescreen.slice(0, 2)).toEqual(['cfs', 'miscellaneous'])
        expect(new Set(widescreen).size).toBe(widescreen.length)
    })
})
