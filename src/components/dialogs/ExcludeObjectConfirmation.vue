<template>
    <confirmation-dialog
        v-model="showDialog"
        :title="$t('Panels.StatusPanel.ExcludeObject.ExcludeObjectHeadline')"
        :text="
            intent?.last
                ? $t('Panels.StatusPanel.ExcludeObject.LastObjectText')
                : $t('Panels.StatusPanel.ExcludeObject.ExcludeObjectText', { name: intent?.name ?? '' })
        "
        :action-button-text="
            intent?.last
                ? $t('Panels.StatusPanel.ExcludeObject.LastObjectOk')
                : $t('Panels.StatusPanel.ExcludeObject.ExcludeObject')
        "
        :action-button-color="intent?.last ? 'error' : 'primary'"
        @action="confirm" />
</template>

<script lang="ts">
import { Component, Mixins, Watch } from 'vue-property-decorator'
import BaseMixin from '@/components/mixins/base'
import ConfirmationDialog from '@/components/dialogs/ConfirmationDialog.vue'
import { exclusionIntent, sameExclusionIntent, type ObjectExclusionIntent } from './excludeObject'

let submitting = false

@Component({ components: { ConfirmationDialog } })
export default class ExcludeObjectConfirmation extends Mixins(BaseMixin) {
    showDialog = false
    intent: ObjectExclusionIntent | null = null
    opening = false
    generation = 0

    @Watch('klipperReadyForGui')
    onConnectionChanged(ready: boolean) {
        if (!ready) this.invalidate()
    }

    beforeDestroy() {
        this.invalidate()
    }

    invalidate() {
        this.generation++
        this.showDialog = false
        this.intent = null
    }

    async readIntent(name: string) {
        const response = await this.$socket.request('printer.objects.query', {
            objects: {
                print_stats: ['filename', 'state', 'total_duration'],
                exclude_object: ['objects', 'excluded_objects'],
            },
        })
        return exclusionIntent(response, name)
    }

    async open(name: string) {
        if (!this.printerIsPrinting || this.opening || this.showDialog || submitting) return
        const generation = this.generation
        this.opening = true
        try {
            const intent = await this.readIntent(name)
            if (this.generation !== generation || !this.printerIsPrinting || submitting) return
            if (!intent) {
                this.warnUnverified()
                return
            }
            this.intent = intent
            this.showDialog = true
        } catch (error) {
            if (this.generation === generation) this.warnUnverified()
            window.console.error('[ExcludeObjectConfirmation] Failed to check current objects', error)
        } finally {
            this.opening = false
        }
    }

    async confirm() {
        const intent = this.intent
        if (!this.showDialog || !intent || submitting || !this.printerIsPrinting) return
        // Consume the confirmation before awaiting; repeated clicks or another view cannot send a second action.
        this.intent = null
        submitting = true
        const generation = this.generation
        let sent = false
        try {
            const current = await this.readIntent(intent.name)
            if (generation !== this.generation || !this.printerIsPrinting) return
            if (!sameExclusionIntent(intent, current)) {
                this.warnUnverified()
                return
            }
            sent = true
            if (intent.last) {
                await this.$socket.request('printer.print.cancel', undefined, { loading: 'statusPrintCancel' })
            } else {
                await this.$store.dispatch('printer/sendGcode', 'EXCLUDE_OBJECT NAME=' + intent.name)
            }
        } catch (error) {
            window.console.error('[ExcludeObjectConfirmation] Failed to act on current objects', error)
            if (!sent) this.warnUnverified()
        } finally {
            submitting = false
        }
    }

    warnUnverified() {
        this.$toast.error(this.$t('Panels.StatusPanel.ExcludeObject.Unverified').toString())
    }
}
</script>
