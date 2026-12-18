<template>
    <v-dialog :value="open" max-width="680" persistent @keydown.esc="close">
        <v-card>
            <v-card-title>
                {{ $t(startWithoutCfs ? 'Panels.CfsPanel.StartWithoutCfs' : 'Panels.CfsPanel.PrintMapping') }}
            </v-card-title>
            <v-card-subtitle class="text-truncate">{{ filename }}</v-card-subtitle>
            <v-card-text>
                <v-alert v-if="error" dense text type="error">
                    {{ error }}
                    <v-btn v-if="metadataUnavailable" small text @click="onFilenameChange(filename)">
                        {{ $t('Panels.CfsPanel.RetryMetadata') }}
                    </v-btn>
                </v-alert>
                <v-alert v-if="!startWithoutCfs && box?.print_mapping_version !== 1" dense text type="warning">
                    {{ $t('Panels.CfsPanel.PrintMappingUnavailable') }}
                </v-alert>
                <v-progress-linear v-if="metadataLoading" indeterminate color="primary" />
                <v-alert v-if="!metadataLoading && filaments.length && !hasChoices" dense text type="warning">
                    {{ $t('Panels.CfsPanel.NoEligibleSlots') }}
                </v-alert>
                <v-alert
                    v-if="hasChoices && filaments.some((filament) => !choicesFor(filament).length)"
                    dense
                    text
                    type="warning">
                    {{ $t('Panels.CfsPanel.NoMatchingMaterial') }}
                </v-alert>
                <p v-if="startWithoutCfs">{{ $t('Panels.CfsPanel.NoFilamentMetadata') }}</p>
                <v-alert v-if="externalSelected && !externalReady" dense text type="info">
                    {{ $t('Panels.CfsPanel.LoadExternalSpool') }}
                </v-alert>
                <div v-for="filament in filaments" :key="filament.tool" class="cfs-print-dialog__row mb-3">
                    <div class="cfs-print-dialog__source">
                        <span class="cfs-print-dialog__swatch" :style="{ backgroundColor: colorFor(filament.color) }" />
                        <div>
                            {{ $t('Panels.CfsPanel.FileFilament', { tool: filament.tool + 1 }) }}
                            <div class="text--secondary text-caption">
                                {{ filament.material || $t('Panels.CfsPanel.UnknownMaterial') }}
                            </div>
                        </div>
                    </div>
                    <span class="cfs-print-dialog__arrow" aria-hidden="true">→</span>
                    <v-select
                        class="cfs-print-dialog__target"
                        :value="mapping[filament.tool]"
                        :items="choicesFor(filament)"
                        :label="$t('Panels.CfsPanel.PrinterFilament')"
                        dense
                        outlined
                        hide-details
                        @change="setMapping(filament.tool, $event)">
                        <template #selection="{ item }">
                            <span
                                class="cfs-print-dialog__swatch mr-2"
                                :style="{ backgroundColor: colorFor(item.color) }" />
                            <span>{{ item.text }}</span>
                        </template>
                        <template #item="{ item }">
                            <span
                                class="cfs-print-dialog__swatch mr-2"
                                :style="{ backgroundColor: colorFor(item.color) }" />
                            <span>{{ item.text }}</span>
                        </template>
                    </v-select>
                </div>
            </v-card-text>
            <v-card-actions>
                <v-spacer />
                <v-btn text :disabled="submitting" @click="close">{{ $t('Buttons.Cancel') }}</v-btn>
                <v-btn color="primary" :loading="submitting" :disabled="!canStart" @click="startPrint">
                    {{ $t(startWithoutCfs ? 'Panels.CfsPanel.StartWithoutCfs' : 'Panels.CfsPanel.StartPrint') }}
                </v-btn>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>

<script lang="ts">
import { Component, Mixins, Watch } from 'vue-property-decorator'
import BaseMixin from '@/components/mixins/base'
import { cfsPrintDialog } from './print-dialog-state'
import {
    cfsPrintCommand,
    eligibleSlots,
    fileFilaments,
    materialMatches,
    suggestPrintMap,
    validPrintMap,
    type PrintFilament,
} from './print-map'
import type { CfsPrinterStatus } from './protocol'

@Component
export default class CfsPrintDialog extends Mixins(BaseMixin) {
    filaments: PrintFilament[] = []
    mapping: Record<number, number> = {}
    metadataLoading = false
    submitting = false
    loadRequest = 0
    error = ''
    metadataUnavailable = false
    startWithoutCfs = false

    get filename() {
        return cfsPrintDialog.filename
    }

    get open() {
        return !!this.filename
    }

    get box(): CfsPrinterStatus | undefined {
        return this.$store.state.printer.box
    }

    get externalReady() {
        const box = this.box
        return (
            box?.filament_detected === true && box.slots.some((slot) => slot.external && slot.index === box.loaded_slot)
        )
    }

    get externalSelected() {
        return this.box?.slots.some((slot) => slot.external && Object.values(this.mapping).includes(slot.index))
    }

    get canStart() {
        if (this.metadataLoading || this.submitting || !this.klipperReadyForGui || this.printerIsPrinting) return false
        const box = this.box
        const boxApi = this.$store.state.printer.box_api
        if (box?.operation?.state === 'running' || boxApi?.active_request_id) return false
        if (this.startWithoutCfs) return true
        return (
            box?.print_mapping_version === 1 &&
            boxApi?.backend_ready === true &&
            validPrintMap(this.filaments, box, this.mapping)
        )
    }

    get hasChoices() {
        return !!this.box && eligibleSlots(this.box, this.filaments.length, true).length > 0
    }

    choicesFor(filament: PrintFilament) {
        if (!this.box) return []
        return eligibleSlots(this.box, this.filaments.length, true)
            .filter((slot) => materialMatches(filament.material, slot.material))
            .map((slot) => {
                const unit = this.box?.boxes.find((box) => box.slots.includes(slot.index))
                const position = unit?.slots.indexOf(slot.index) ?? -1
                const name = slot.external
                    ? String(this.$t('Panels.CfsPanel.ExternalSpool'))
                    : `CFS ${unit?.address} · ${'ABCD'[position]}`
                return {
                    text: `${name} · ${slot.material || this.$t('Panels.CfsPanel.UnknownMaterial')}`,
                    color: slot.color,
                    value: slot.index,
                }
            })
    }

    colorFor(color: string) {
        return /^#?[0-9a-f]{6}$/i.test(color) ? `#${color.replace('#', '')}` : '#8d9299'
    }

    setMapping(tool: number, slot: number) {
        this.$set(this.mapping, tool, slot)
    }

    @Watch('filename', { immediate: true })
    async onFilenameChange(filename: string) {
        const request = ++this.loadRequest
        this.filaments = []
        this.mapping = {}
        this.error = ''
        this.metadataUnavailable = false
        this.startWithoutCfs = false
        this.metadataLoading = false
        if (!filename) return
        this.metadataLoading = true
        try {
            const metadata = await this.$socket.request('server.files.metadata', { filename })
            if (request !== this.loadRequest || this.filename !== filename) return
            const filaments = fileFilaments(metadata ?? {})
            this.startWithoutCfs =
                !!metadata &&
                !((metadata.filament_total ?? 0) > 0) &&
                !((metadata.filament_weight_total ?? 0) > 0) &&
                !metadata.filament_weights?.some((weight) => weight > 0) &&
                !metadata.referenced_tools?.length &&
                filaments.every((filament) => !filament.color && !filament.material)
            if (this.startWithoutCfs) return
            this.filaments = filaments
            if (this.box && filaments.some((filament) => filament.color || filament.material)) {
                this.mapping = suggestPrintMap(filaments, this.box)
            }
        } catch (error) {
            if (request === this.loadRequest && this.filename === filename && this.box) {
                this.error = error instanceof Error ? error.message : String(error)
                this.metadataUnavailable = true
                this.filaments = fileFilaments({})
                this.mapping = {}
            }
        } finally {
            if (request === this.loadRequest && this.filename === filename) this.metadataLoading = false
        }
    }

    close() {
        if (this.submitting) return
        ++this.loadRequest
        this.metadataLoading = false
        cfsPrintDialog.filename = ''
    }

    async startPrint() {
        if (!this.canStart) return
        this.submitting = true
        this.error = ''
        try {
            if (this.startWithoutCfs) {
                await this.$socket.request('printer.print.start', { filename: this.filename })
            } else {
                await this.$socket.request('printer.gcode.script', {
                    script: cfsPrintCommand(this.filename, this.filaments, this.mapping),
                })
            }
            cfsPrintDialog.filename = ''
            await this.$store.dispatch('switchToDashboard')
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error)
        } finally {
            this.submitting = false
        }
    }
}
</script>

<style scoped>
.cfs-print-dialog__row {
    display: grid;
    grid-template-columns: minmax(145px, 1fr) 24px minmax(0, 2fr);
    align-items: center;
    column-gap: 12px;
}

.cfs-print-dialog__source {
    display: flex;
    align-items: center;
    gap: 10px;
}

.cfs-print-dialog__arrow {
    display: flex;
    width: 24px;
    height: 40px;
    align-items: center;
    justify-content: center;
    font-size: 20px;
    line-height: 1;
}

.cfs-print-dialog__target {
    min-width: 0;
}

.cfs-print-dialog__swatch {
    width: 24px;
    height: 24px;
    flex: 0 0 24px;
    border: 1px solid #808080;
    border-radius: 50%;
}
</style>
