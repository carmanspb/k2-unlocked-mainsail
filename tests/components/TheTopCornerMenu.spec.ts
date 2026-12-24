// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import Vue from 'vue'
import TheTopCornerMenu from '@/components/TheTopCornerMenu.vue'
import { WebSocketClosedError, WebSocketTimeoutError } from '@/plugins/jsonRpcSocket'

vi.mock('@/plugins/i18n', () => ({ default: {} }))
vi.mock('@/plugins/router', () => ({ default: {} }))

interface MenuInstance extends Vue {
    showMenu: boolean
    hostReboot(): Promise<void>
    hostShutdown(): Promise<void>
}

const createMenu = () => {
    const request = vi.fn()
    const error = vi.fn()
    const menu = new TheTopCornerMenu() as unknown as MenuInstance
    Object.assign(menu, {
        $socket: { request },
        $toast: { error },
        $t: (key: string) => key,
    })
    menu.showMenu = true
    return { menu, request, error }
}

afterEach(() => vi.restoreAllMocks())

describe.each(['Reboot', 'Shutdown'] as const)('host %s feedback', (action) => {
    const method = action === 'Reboot' ? 'hostReboot' : 'hostShutdown'
    const rpc = action === 'Reboot' ? 'machine.reboot' : 'machine.shutdown'

    it('shows the Moonraker rejection reason and closes the menu', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {})
        const { menu, request, error } = createMenu()
        const message = 'Finish or cancel the print before rebooting.'
        request.mockRejectedValue({ code: 400, message })
        await menu[method]()
        expect(request).toHaveBeenCalledExactlyOnceWith(rpc)
        expect(menu.showMenu).toBe(false)
        expect(error).toHaveBeenCalledExactlyOnceWith(message, { duration: 0 })
        menu.$destroy()
    })

    it.each([null, {}, { message: '' }])('uses a translated fallback for %j', async (failure) => {
        vi.spyOn(console, 'error').mockImplementation(() => {})
        const { menu, request, error } = createMenu()
        request.mockRejectedValue(failure)
        await menu[method]()
        expect(error).toHaveBeenCalledExactlyOnceWith(`App.TopCornerMenu.Host${action}Failed`, { duration: 0 })
        menu.$destroy()
    })

    it('displays backend markup as text', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {})
        const { menu, request, error } = createMenu()
        request.mockRejectedValue({ code: 400, message: '<img src=x onerror=alert(1)>' })
        await menu[method]()
        expect(error).toHaveBeenCalledExactlyOnceWith('&lt;img src=x onerror=alert(1)&gt;', { duration: 0 })
        menu.$destroy()
    })

    it('shows timeout errors', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {})
        const { menu, request, error } = createMenu()
        const timeout = new WebSocketTimeoutError(rpc)
        request.mockRejectedValue(timeout)
        await menu[method]()
        expect(error).toHaveBeenCalledExactlyOnceWith(timeout.message, { duration: 0 })
        menu.$destroy()
    })

    it('does not show an error when the host closes its connection', async () => {
        const { menu, request, error } = createMenu()
        request.mockRejectedValue(new WebSocketClosedError())
        await menu[method]()
        expect(error).not.toHaveBeenCalled()
        menu.$destroy()
    })

    it('does not show an error for an accepted action', async () => {
        const { menu, request, error } = createMenu()
        request.mockResolvedValue('ok')
        await menu[method]()
        expect(error).not.toHaveBeenCalled()
        menu.$destroy()
    })
})
