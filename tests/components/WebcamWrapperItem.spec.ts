// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import WebcamWrapperItem from '@/components/webcams/WebcamWrapperItem.vue'

interface WebcamWrapperInstance {
    service: string
    toggleChamberLight(): void
}

function fixture(value: number, ready = true, printerUrl: string | null = null) {
    const dispatch = vi.fn()
    const camera = new WebcamWrapperItem({
        propsData: {
            webcam: {
                name: 'Chamber',
                service: 'webrtc-go2rtc',
                stream_url: '/webcam/stream.html?src=chamber',
                snapshot_url: '/webcam/api/frame.jpeg?src=chamber',
            },
            printerUrl,
        },
        beforeCreate() {
            Object.assign(this, {
                $store: {
                    state: {
                        printer: { 'output_pin chamber_led': { value } },
                        socket: { isConnected: ready },
                        server: { klippy_connected: ready, klippy_state: 'ready' },
                    },
                    getters: {
                        'printer/miscellaneous': [{ name: 'chamber_led', type: 'output_pin', scale: 255 }],
                    },
                    dispatch,
                },
            })
        },
    })

    return { camera: camera as unknown as WebcamWrapperInstance, dispatch }
}

describe('K2 chamber camera', () => {
    it('keeps go2rtc playback and routes the light command through the printer store', () => {
        const { camera, dispatch } = fixture(0)
        expect(camera.service).toBe('webrtc-go2rtc')
        camera.toggleChamberLight()
        expect(dispatch).toHaveBeenCalledWith('printer/sendGcode', 'SET_PIN PIN=chamber_led VALUE=255')
    })

    it('does not send a light command for remote or disconnected printers', () => {
        const remote = fixture(0, true, 'https://remote.example')
        remote.camera.toggleChamberLight()
        expect(remote.dispatch).not.toHaveBeenCalled()

        const disconnected = fixture(0, false)
        disconnected.camera.toggleChamberLight()
        expect(disconnected.dispatch).not.toHaveBeenCalled()
    })
})
