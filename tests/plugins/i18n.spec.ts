import { describe, expect, it } from 'vitest'
import i18n, { setAndLoadLocale } from '@/plugins/i18n'

describe('locale loading', () => {
    it('loads English activity captions when starting in another language', async () => {
        await setAndLoadLocale('de')

        expect(i18n.locale).toBe('de')
        expect(i18n.t('PrinterActivity.cooling_nozzle_to_probe')).toBe('Cooling nozzle before probing')
    })
})
