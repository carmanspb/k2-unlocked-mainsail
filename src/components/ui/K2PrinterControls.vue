<template>
    <div v-if="visibleSettings.length">
        <v-divider class="mt-0" />
        <v-subheader class="pt-2" style="height: auto">
            {{ $t('App.TopCornerMenu.PrintControls.Title') }}
        </v-subheader>
        <v-list-item v-for="setting in visibleSettings" :key="setting.id" class="minHeight30 pr-2">
            <v-list-item-content>
                <v-list-item-title class="text-wrap">{{ $t(setting.label) }}</v-list-item-title>
                <v-list-item-subtitle v-if="setting.failed" class="error--text" role="status">
                    {{ $t('App.TopCornerMenu.PrintControls.SaveFailed') }}
                </v-list-item-subtitle>
                <v-list-item-subtitle v-else-if="!setting.available && !setting.loading">
                    {{ $t('App.TopCornerMenu.PrintControls.Unavailable') }}
                </v-list-item-subtitle>
            </v-list-item-content>
            <v-list-item-action class="my-0">
                <v-btn
                    icon
                    small
                    role="switch"
                    :aria-label="$t(setting.label)"
                    :aria-checked="String(setting.enabled)"
                    :disabled="!setting.available || setting.loading || saving"
                    :loading="setting.loading"
                    @click="updateSetting(setting, !setting.enabled)">
                    <v-icon>{{ setting.enabled ? mdiToggleSwitch : mdiToggleSwitchOffOutline }}</v-icon>
                </v-btn>
            </v-list-item-action>
        </v-list-item>
    </div>
</template>

<script lang="ts">
import Component from 'vue-class-component'
import { Prop, Vue, Watch } from 'vue-property-decorator'
import { mdiToggleSwitch, mdiToggleSwitchOffOutline } from '@mdi/js'
import { isJsonRpcError, JSON_RPC_METHOD_NOT_FOUND } from '@/types/moonraker'

type SettingId = 'bed_debris' | 'failed_print' | 'no_extrusion' | 'timelapse'

interface Setting {
    id: SettingId
    label: string
    available: boolean
    enabled: boolean
    loading: boolean
    failed: boolean
}

const labels: Record<SettingId, string> = {
    bed_debris: 'App.TopCornerMenu.PrintControls.BedDebris',
    failed_print: 'App.TopCornerMenu.PrintControls.FailedPrint',
    no_extrusion: 'App.TopCornerMenu.PrintControls.NoExtrusion',
    timelapse: 'App.TopCornerMenu.PrintControls.Timelapse',
}

@Component({})
export default class K2PrinterControls extends Vue {
    @Prop({ type: Boolean, required: true })
    readonly open!: boolean

    @Prop({ type: Boolean, required: true })
    readonly printWatchInstalled!: boolean

    @Prop({ type: Boolean, required: true })
    readonly usesOpenRc!: boolean

    mdiToggleSwitch = mdiToggleSwitch
    mdiToggleSwitchOffOutline = mdiToggleSwitchOffOutline

    timelapseVisible = false
    saving = false
    settings: Setting[] = (Object.keys(labels) as SettingId[]).map((id) => ({
        id,
        label: labels[id],
        available: false,
        enabled: false,
        loading: false,
        failed: false,
    }))

    get visibleSettings(): Setting[] {
        if (!this.usesOpenRc) return []

        return this.settings.filter((setting) =>
            setting.id === 'timelapse' ? this.timelapseVisible : this.printWatchInstalled
        )
    }

    @Watch('open', { immediate: true })
    @Watch('printWatchInstalled')
    @Watch('usesOpenRc')
    async refreshSettings() {
        if (!this.open || !this.usesOpenRc) return

        const settings = this.settings.filter((setting) => setting.id === 'timelapse' || this.printWatchInstalled)
        await Promise.all(settings.map((setting) => this.updateSetting(setting)))
    }

    async updateSetting(setting: Setting, enabled?: boolean) {
        if (setting.loading || (enabled !== undefined && (!setting.available || this.saving))) return

        if (enabled !== undefined) this.saving = true
        setting.loading = true
        setting.failed = false
        try {
            if (setting.id === 'timelapse') {
                const state =
                    enabled === undefined
                        ? await this.$socket.request('machine.timelapse.get_state')
                        : await this.$socket.request('machine.timelapse.post_state', { enabled })
                setting.available = true
                setting.enabled = state.enabled
                this.timelapseVisible = true
            } else {
                const state =
                    enabled === undefined
                        ? await this.$socket.request('machine.print_watch.get_state', { feature: setting.id })
                        : await this.$socket.request('machine.print_watch.post_state', { feature: setting.id, enabled })
                setting.available = state.available
                setting.enabled = state.enabled
            }
        } catch (error) {
            if (enabled !== undefined) {
                setting.failed = true
            } else {
                setting.available = false
                setting.enabled = false
                if (setting.id === 'timelapse') {
                    this.timelapseVisible = !isJsonRpcError(error) || error.code !== JSON_RPC_METHOD_NOT_FOUND
                }
            }
        } finally {
            setting.loading = false
            if (enabled !== undefined) this.saving = false
        }
    }
}
</script>
