// @vitest-environment jsdom
import Vue, { type VueConstructor } from 'vue'
import Vuetify from 'vuetify'
import VueI18n from 'vue-i18n'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import en from '@/locales/en.json'

Vue.use(Vuetify)
Vue.use(VueI18n)

class Socket {
    static OPEN = 1
    static instances: Socket[] = []
    readyState = 1
    listeners: Record<string, (event: object) => void> = {}
    send = vi.fn()
    close = vi.fn(() => {
        this.readyState = 3
    })

    constructor() {
        Socket.instances.push(this)
    }

    addEventListener(type: string, listener: (event: object) => void) {
        this.listeners[type] = listener
    }
}

class Peer {
    static instances: Peer[] = []
    connectionState = 'new'
    listeners: Record<string, (event: object) => void> = {}
    createOffer = vi.fn(() => Promise.resolve({ sdp: 'offer' }))
    setLocalDescription = vi.fn(() => Promise.resolve())
    setRemoteDescription = vi.fn(() => Promise.resolve())
    addIceCandidate = vi.fn(() => Promise.resolve())
    addTransceiver = vi.fn(() => ({ receiver: { track: {} } }))
    close = vi.fn()

    constructor(readonly config: RTCConfiguration) {
        Peer.instances.push(this)
    }

    addEventListener(type: string, listener: (event: object) => void) {
        this.listeners[type] = listener
    }
}

interface CameraInstance extends Vue {
    status: string
    viewerLimitMessage: string
    restartTimeout: ReturnType<typeof setTimeout> | null
    onWebSocketOpen(): Promise<void>
    onWebSocketMessage(event: MessageEvent): void
    onWebSocketClose(event: CloseEvent): void
    retry(): void
    scheduleRestart(): void
}

// Load the Vue 2 component without the repository's generic Vue 3 SFC declaration.
const cameraModule = '../../src/components/webcams/streamers/WebrtcGo2rtc.vue'
const { default: CameraComponent } = (await import(cameraModule)) as {
    default: VueConstructor<CameraInstance>
}
let camera: CameraInstance

beforeEach(() => {
    vi.useFakeTimers()
    Socket.instances = []
    Peer.instances = []
    vi.stubGlobal('WebSocket', Socket)
    vi.stubGlobal('RTCPeerConnection', Peer)
    vi.stubGlobal('MediaStream', class {})
    mountCamera('/webcam/stream.html?src=chamber', 'config')
})

function mountCamera(streamUrl: string, source: 'config' | 'database') {
    camera = new CameraComponent({
        vuetify: new Vuetify(),
        i18n: new VueI18n({ locale: 'en', messages: { en } }),
        propsData: {
            camSettings: { stream_url: streamUrl, source, rotation: 0 },
        },
        beforeCreate() {
            Object.assign(this, {
                $store: {
                    state: { socket: { protocol: 'ws', port: 80 } },
                    getters: {
                        'gui/getPanelExpand': () => true,
                        'socket/getHostUrl': 'http://printer',
                        'server/getConfigValue': (_section: string, _key: string, fallback: number) => fallback,
                    },
                },
            })
        },
    })
    camera.$mount()
}

afterEach(() => {
    camera.$destroy()
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

const rejection = new MessageEvent('message', {
    data: JSON.stringify({
        type: 'error',
        value: 'Camera viewer limit reached: 3 of 3 slots in use. Close another camera stream and retry.',
    }),
})

describe('viewer capacity', () => {
    it.each([true, false])('shows counts and Retry inside the camera after closure (clean: %s)', async (wasClean) => {
        camera.onWebSocketMessage(rejection)
        camera.onWebSocketClose(new CloseEvent('close', { wasClean }))
        camera.scheduleRestart()
        await vi.advanceTimersByTimeAsync(10000)
        await Vue.nextTick()

        expect(camera.$el.textContent).toContain('3/3 slots occupied')
        expect(camera.$el.textContent).toContain('Close another camera stream, then retry.')
        expect(camera.$el.querySelector('button')?.textContent).toContain('Retry')
        expect(camera.status).toBe('error')
        expect(Socket.instances).toHaveLength(1)
    })

    it('clears the rejection when the camera Retry button is clicked and negotiates again', async () => {
        camera.onWebSocketMessage(rejection)
        await Vue.nextTick()
        camera.$el.querySelector('button')?.click()
        await camera.onWebSocketOpen()
        await Vue.nextTick()

        expect(camera.viewerLimitMessage).toBe('')
        expect(camera.$el.textContent).not.toContain('slots occupied')
        expect(Socket.instances).toHaveLength(2)
        expect(Socket.instances[1].send).toHaveBeenCalledWith(JSON.stringify({ type: 'webrtc/offer', value: 'offer' }))
    })

    it('retains automatic reconnects for ordinary failures', async () => {
        camera.onWebSocketClose(new CloseEvent('close', { wasClean: false }))
        await vi.advanceTimersByTimeAsync(2000)
        expect(Socket.instances).toHaveLength(2)
    })

    it('does not treat other signaling errors as capacity rejections', () => {
        camera.onWebSocketMessage(
            new MessageEvent('message', {
                data: JSON.stringify({ type: 'error', value: 'Unknown camera stream' }),
            })
        )
        expect(camera.viewerLimitMessage).toBe('')
    })

    it('does not send a pending offer after capacity rejection', async () => {
        const opening = camera.onWebSocketOpen()
        camera.onWebSocketMessage(rejection)
        await opening

        expect(Peer.instances[0].setLocalDescription).not.toHaveBeenCalled()
        expect(Socket.instances[0].send).not.toHaveBeenCalled()
    })

    it('ignores the old socket close after a manual retry', () => {
        const oldSocket = Socket.instances[0]
        camera.onWebSocketMessage(rejection)
        camera.retry()
        oldSocket.listeners.close({ wasClean: false })

        expect(camera.status).toBe('connecting')
        expect(camera.restartTimeout).toBeNull()
    })
})

describe('local camera ICE configuration', () => {
    it('negotiates the bundled chamber camera without an external STUN server', async () => {
        await camera.onWebSocketOpen()

        expect(Peer.instances[0].config.iceServers).toEqual([])
        expect(Peer.instances[0].addTransceiver).toHaveBeenCalledWith('video', { direction: 'recvonly' })
        expect(Socket.instances[0].send).toHaveBeenCalledWith(JSON.stringify({ type: 'webrtc/offer', value: 'offer' }))
    })

    it.each([
        ['/webcam/stream.html?src=chamber', 'database'],
        ['/webcam/stream.html?src=other', 'config'],
        ['https://other.example/webcam/stream.html?src=chamber', 'config'],
    ] as const)('preserves STUN for other cameras (%s, %s)', async (streamUrl, source) => {
        camera.$destroy()
        Peer.instances = []
        Socket.instances = []
        mountCamera(streamUrl, source)
        await camera.onWebSocketOpen()

        expect(Peer.instances[0].config.iceServers).toEqual([{ urls: 'stun:stun.l.google.com:19302' }])
    })
})
