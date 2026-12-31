<template>
    <panel
        v-if="klipperReadyForGui"
        :title="$t(visibleUnit || !externalSlot ? 'Panels.CfsPanel.Headline' : 'Panels.CfsPanel.ExternalSpool')"
        :icon="visibleUnit ? mdiMulticast : ''"
        :collapsible="true"
        card-class="cfs-panel">
        <v-card-text class="pt-1 px-2">
            <v-snackbar
                v-if="operation || panelError || driverMessage"
                :value="true"
                :timeout="-1"
                bottom
                right
                :vertical="$vuetify.breakpoint.xsOnly"
                :class="{ 'cfs-notice-warning': panelError || operation?.error || operation?.uncertain }">
                <div role="status">
                    <template v-if="operation">
                        {{ $t('Panels.CfsPanel.Actions.' + operation.request.operation) }} ·
                        <template v-if="operationSlotLabel">{{ operationSlotLabel }} ·</template>
                        {{ operationStatusLabel }}
                        <div v-if="readingRfid && operation.cancel_requested">
                            {{ $t('Panels.CfsPanel.RfidCancelPending') }}
                        </div>
                        <div v-if="operation.error || operation.progress?.message">
                            {{ operation.error?.message || operation.progress?.message }}
                        </div>
                        <div v-if="operation.uncertain">{{ $t('Panels.CfsPanel.CheckFilament') }}</div>
                    </template>
                    <div v-if="driverMessage">{{ driverMessage }}</div>
                </div>
                <div v-if="panelError" role="alert">{{ panelError }}</div>
                <template #action>
                    <v-btn
                        v-if="operation && !operation.terminal"
                        small
                        text
                        :disabled="pending || operation.cancel_requested || !klipperReadyForGui"
                        @click="cancel(operation.request_id)">
                        {{
                            $t(readingRfid ? 'Panels.CfsPanel.CancelRfidAfterScan' : 'Panels.CfsPanel.CancelOperation')
                        }}
                    </v-btn>
                    <v-btn v-if="panelError || operation?.terminal" small text @click="dismissNotice">
                        {{ $t('Panels.CfsPanel.Done') }}
                    </v-btn>
                </template>
            </v-snackbar>
            <div v-if="box.boxes.length > 1" class="d-flex cfs-selectors mb-1">
                <v-btn
                    v-for="unit in box.boxes"
                    :key="unit.address"
                    small
                    outlined
                    class="flex-grow-1 px-1"
                    :aria-pressed="visibleUnit?.address === unit.address"
                    :color="visibleUnit?.address === unit.address ? 'primary' : undefined"
                    @click="selectUnit(unit.address)">
                    {{ $t('Panels.CfsPanel.Box', { address: unit.address }) }}
                    <span class="cfs-selector-swatches" aria-hidden="true">
                        <span
                            v-for="index in unit.slots"
                            :key="index"
                            :class="{
                                'cfs-swatch-filled': unit.online && box.data_ready && slotByIndex[index]?.present,
                            }"
                            :style="{ '--spool-color': slotColor(index, unit.online) }"></span>
                    </span>
                </v-btn>
            </div>
            <div class="cfs-layout mb-2">
                <div
                    v-if="externalSlot"
                    class="cfs-holder cfs-source"
                    :class="{ 'cfs-holder-selected': selectedIndex === externalSlot.index }">
                    <div v-if="visibleUnit" class="cfs-slot-heading cfs-slot-name">
                        {{ $t('Panels.CfsPanel.ExternalSpool') }}
                    </div>
                    <v-btn
                        text
                        block
                        class="cfs-slot"
                        :aria-label="$t('Panels.CfsPanel.ExternalSpool')"
                        :aria-pressed="selectedIndex === externalSlot.index"
                        @click="select(externalSlot.index)">
                        <span
                            class="cfs-spool"
                            :class="spoolActivity(externalSlot.index)"
                            :style="{
                                '--spool-color': slotColor(externalSlot.index, true),
                                '--spool-fill': slotFill(externalSlot.index, true),
                            }"
                            aria-hidden="true">
                            <span class="cfs-spokes"></span>
                        </span>
                        <span class="cfs-material" :title="slotLabel(externalSlot, true)">
                            <cfs-rfid-icon
                                v-if="box.data_ready && externalSlot.present && externalSlot.rfid_identified" />
                            <span class="cfs-material-text">{{ slotLabel(externalSlot, true) }}</span>
                        </span>
                        <span v-if="isLoaded(externalSlot.index)" class="cfs-loaded">
                            <v-icon small color="primary" :title="$t('Panels.CfsPanel.Loaded')">
                                {{ mdiPrinter3dNozzle }}
                            </v-icon>
                        </span>
                    </v-btn>
                    <v-btn
                        icon
                        small
                        :aria-label="
                            $t(externalProfileLocked ? 'Panels.CfsPanel.ViewSpoolDetails' : 'Panels.CfsPanel.Edit')
                        "
                        :title="$t(externalProfileLocked ? 'Panels.CfsPanel.ViewSpoolDetails' : 'Panels.CfsPanel.Edit')"
                        :disabled="!canReadProfile(externalSlot.index)"
                        @click="openProfile(externalSlot.index)">
                        <v-icon small>{{ mdiPencil }}</v-icon>
                    </v-btn>
                </div>
                <div v-if="visibleUnit" class="cfs-unit">
                    <div class="cfs-cover">
                        <div v-for="(index, position) in visibleUnit.slots" :key="index" class="cfs-source">
                            <div class="cfs-slot-heading">
                                {{ visibleUnit.address }}{{ slotLetters[position] }}
                                <v-btn
                                    icon
                                    small
                                    :aria-label="
                                        $t('Panels.CfsPanel.RefreshSlot', {
                                            slot: visibleUnit.address + slotLetters[position],
                                        })
                                    "
                                    :title="$t('Panels.CfsPanel.Actions.rfid_refresh')"
                                    :disabled="
                                        !canSubmit('rfid_refresh', slotByIndex[index]) || !slotByIndex[index]?.present
                                    "
                                    @click="submit('rfid_refresh', index)">
                                    <v-icon small>{{ mdiRefresh }}</v-icon>
                                </v-btn>
                            </div>
                            <v-btn
                                text
                                block
                                class="cfs-slot"
                                :outlined="selectedIndex === index"
                                :aria-label="
                                    visibleUnit.address +
                                    slotLetters[position] +
                                    ' ' +
                                    slotLabel(slotByIndex[index], visibleUnit.online)
                                "
                                :aria-pressed="selectedIndex === index"
                                :disabled="!slotByIndex[index]"
                                @click="select(index)">
                                <span
                                    class="cfs-spool"
                                    :class="[
                                        spoolActivity(index),
                                        {
                                            'cfs-spool-empty':
                                                !visibleUnit.online ||
                                                (!slotByIndex[index]?.rfid_reading &&
                                                    (!box.data_ready || !slotByIndex[index]?.present)),
                                        },
                                    ]"
                                    :style="{
                                        '--spool-color': slotColor(index, visibleUnit.online),
                                        '--spool-fill': slotFill(index, visibleUnit.online),
                                    }"
                                    aria-hidden="true">
                                    <span class="cfs-spokes"></span>
                                </span>
                                <span
                                    class="cfs-material"
                                    :title="
                                        slotByIndex[index]?.name || slotLabel(slotByIndex[index], visibleUnit.online)
                                    ">
                                    <cfs-rfid-icon v-if="visibleUnit.online && isRfid(index)" />
                                    <span class="cfs-material-text">
                                        {{ slotLabel(slotByIndex[index], visibleUnit.online) }}
                                    </span>
                                </span>
                                <span v-if="isLoaded(index)" class="cfs-loaded">
                                    <v-icon small color="primary" :title="$t('Panels.CfsPanel.Loaded')">
                                        {{ mdiPrinter3dNozzle }}
                                    </v-icon>
                                </span>
                            </v-btn>
                            <v-btn
                                icon
                                small
                                :aria-label="$t(isRfid(index) ? 'Panels.CfsPanel.ViewRfid' : 'Panels.CfsPanel.Edit')"
                                :title="$t(isRfid(index) ? 'Panels.CfsPanel.ViewRfid' : 'Panels.CfsPanel.Edit')"
                                :disabled="!canReadProfile(index)"
                                @click="openProfile(index)">
                                <v-icon small>{{ mdiPencil }}</v-icon>
                            </v-btn>
                        </div>
                    </div>
                </div>
            </div>
            <div v-if="visibleUnit || externalSlot" class="cfs-toolbar mb-2">
                <div class="cfs-actions d-flex align-center">
                    <v-btn
                        class="px-1 px-sm-3"
                        small
                        :disabled="
                            !canSubmit('load') || !selectedSlot?.present || selectedSlot?.index === box.loaded_slot
                        "
                        @click="submit('load')">
                        {{ $t('Panels.CfsPanel.Actions.load') }}
                    </v-btn>
                    <v-btn
                        class="px-1 px-sm-3"
                        small
                        :disabled="!canSubmit('unload') || selectedSlot?.index !== box.loaded_slot"
                        @click="submit('unload')">
                        {{ $t('Panels.CfsPanel.Actions.unload') }}
                    </v-btn>
                    <v-dialog
                        v-if="visibleUnit"
                        v-model="settingsOpen"
                        class="d-flex align-center"
                        max-width="460"
                        scrollable
                        :persistent="pending"
                        @input="settingsError = ''">
                        <template #activator="{ attrs, on }">
                            <v-btn
                                v-if="availableSettings.length"
                                :disabled="!canOpenSettings"
                                icon
                                small
                                :aria-label="$t('Panels.CfsPanel.Settings.Title')"
                                :title="$t('Panels.CfsPanel.Settings.Title')"
                                v-bind="attrs"
                                v-on="on">
                                <v-icon>{{ mdiCog }}</v-icon>
                            </v-btn>
                        </template>
                        <v-card>
                            <v-card-title>{{ $t('Panels.CfsPanel.Settings.Title') }}</v-card-title>
                            <v-card-text>
                                <v-alert v-if="settingsError" dense text type="error">{{ settingsError }}</v-alert>
                                <p v-if="!availableSettings.length" class="mb-0">
                                    {{ $t('Panels.CfsPanel.Unavailable') }}
                                </p>
                                <v-switch
                                    v-for="setting in availableSettings"
                                    :key="setting.field + settingsRevision"
                                    :label="$t('Panels.CfsPanel.Settings.' + setting.label)"
                                    :input-value="box[setting.field]"
                                    :disabled="!canChangeSetting(setting)"
                                    class="mt-0"
                                    hide-details
                                    @change="setCfsSetting(setting, $event)" />
                                <template v-if="box.data_ready && availableSettings.length">
                                    <v-divider class="my-4" />
                                    <ul v-if="refillGroups.length" class="cfs-refill-groups pa-0">
                                        <li
                                            v-for="group in refillGroups"
                                            :key="group.material + group.color"
                                            class="d-flex align-center py-1">
                                            <span
                                                class="cfs-refill-swatch rounded-circle mr-2"
                                                :style="{ backgroundColor: group.color }"
                                                aria-hidden="true" />
                                            <span
                                                class="cfs-refill-material text-body-2 font-weight-medium text-truncate mr-3"
                                                :title="group.material">
                                                {{ group.material }}
                                            </span>
                                            <span class="cfs-refill-path d-flex align-center text-body-2">
                                                <span
                                                    v-for="(slot, position) in group.slots"
                                                    :key="slot"
                                                    class="d-inline-flex align-center flex-shrink-0">
                                                    <v-icon v-if="position > 0" small class="mx-1" aria-hidden="true">
                                                        {{ mdiArrowRight }}
                                                    </v-icon>
                                                    <span>{{ slot }}</span>
                                                </span>
                                            </span>
                                        </li>
                                    </ul>
                                    <template v-else>
                                        <p class="text-body-2 mb-1">
                                            {{ $t('Panels.CfsPanel.Settings.NoMatchingSpools') }}
                                        </p>
                                        <p class="text-caption mb-0">
                                            {{ $t('Panels.CfsPanel.Settings.RefillMatchingHint') }}
                                        </p>
                                    </template>
                                </template>
                            </v-card-text>
                            <v-card-actions class="justify-end">
                                <v-btn text :disabled="pending" @click="settingsOpen = false">
                                    {{ $t('Panels.CfsPanel.Done') }}
                                </v-btn>
                            </v-card-actions>
                        </v-card>
                    </v-dialog>
                </div>
                <div v-if="visibleUnit" class="cfs-readings text-body-2 font-weight-medium">
                    <span v-if="!visibleUnit.online">{{ $t('Panels.CfsPanel.Offline') }}</span>
                    <template v-else>
                        <span
                            v-if="visibleUnit.temp_c !== null"
                            class="d-inline-flex align-center"
                            :aria-label="$t('Panels.CfsPanel.BoxTemperature', { value: visibleUnit.temp_c })"
                            :title="$t('Panels.CfsPanel.BoxTemperature', { value: visibleUnit.temp_c })">
                            <v-icon small class="mr-1" aria-hidden="true">{{ mdiThermometer }}</v-icon>
                            {{ visibleUnit.temp_c }} °C
                        </span>
                        <span
                            v-if="visibleUnit.humidity_pct !== null"
                            class="d-inline-flex align-center"
                            :aria-label="$t('Panels.CfsPanel.BoxHumidity', { value: visibleUnit.humidity_pct })"
                            :title="$t('Panels.CfsPanel.BoxHumidity', { value: visibleUnit.humidity_pct })">
                            <v-icon small class="mr-1" aria-hidden="true">{{ mdiWaterPercent }}</v-icon>
                            {{ visibleUnit.humidity_pct }}%
                        </span>
                    </template>
                </div>
            </div>
            <v-dialog :value="!!profile" max-width="520" @input="!$event && !pending && (profile = null)">
                <v-card v-if="profile">
                    <v-card-title class="d-flex align-center">
                        <v-btn
                            v-if="profilePage !== 'details'"
                            icon
                            class="mr-2"
                            :aria-label="$t('Panels.CfsPanel.Back')"
                            @click="profilePage = 'details'">
                            <v-icon>{{ mdiArrowLeft }}</v-icon>
                        </v-btn>
                        {{ profileTitle }}
                    </v-card-title>
                    <v-card-text>
                        <v-alert v-if="error" dense text dismissible type="error" @input="error = ''">
                            {{ error }}
                        </v-alert>
                        <div v-if="profilePage === 'details'">
                            <v-list dense class="cfs-profile-list pa-0">
                                <v-list-item
                                    :disabled="pending"
                                    @click="!profileReadOnly && (profilePage = 'material')">
                                    <v-list-item-content>{{ $t('Panels.CfsPanel.Material') }}</v-list-item-content>
                                    <v-list-item-action class="my-0 d-flex flex-row align-center">
                                        {{ profile.values.material || '—' }}
                                        <v-icon v-if="!profileReadOnly" class="ml-2">{{ mdiChevronRight }}</v-icon>
                                    </v-list-item-action>
                                </v-list-item>
                                <v-list-item :disabled="pending" @click="!profileReadOnly && (profilePage = 'color')">
                                    <v-list-item-content>{{ $t('Panels.CfsPanel.FilamentColor') }}</v-list-item-content>
                                    <v-list-item-action class="my-0 d-flex flex-row align-center">
                                        <span
                                            class="cfs-profile-color"
                                            :style="{ backgroundColor: profileColor }"></span>
                                        <v-icon v-if="!profileReadOnly" class="ml-2">{{ mdiChevronRight }}</v-icon>
                                    </v-list-item-action>
                                </v-list-item>
                                <v-list-item>
                                    <v-list-item-content>{{ $t('Panels.CfsPanel.NozzleTemp') }}</v-list-item-content>
                                    <v-list-item-action class="my-0">
                                        {{ profileTemperature == null ? '—' : profileTemperature + ' °C' }}
                                    </v-list-item-action>
                                </v-list-item>
                            </v-list>
                        </div>
                        <div v-else-if="profilePage === 'material'">
                            <v-chip-group v-model="materialGroup" mandatory active-class="primary--text">
                                <v-chip v-for="group in materialGroups" :key="group" :value="group" outlined>
                                    {{ group === 'All' || group === 'Other' ? $t('Panels.CfsPanel.' + group) : group }}
                                </v-chip>
                            </v-chip-group>
                            <v-list dense class="cfs-material-options py-0">
                                <v-list-item
                                    v-for="material in filteredMaterials"
                                    :key="material.id"
                                    @click="chooseMaterial(material)">
                                    <v-list-item-content>
                                        <v-list-item-title>{{ material.name }}</v-list-item-title>
                                        <v-list-item-subtitle v-if="material.target_temp != null">
                                            {{ material.target_temp }} °C
                                        </v-list-item-subtitle>
                                    </v-list-item-content>
                                    <v-icon>{{ mdiChevronRight }}</v-icon>
                                </v-list-item>
                            </v-list>
                            <div v-if="!filteredMaterials.length" class="text-body-2 py-3">
                                {{ $t('Panels.CfsPanel.NoMaterials') }}
                            </div>
                        </div>
                        <div v-else>
                            <div class="cfs-color-grid mb-4">
                                <v-btn
                                    v-for="color in palette"
                                    :key="color"
                                    :color="color"
                                    :aria-label="color"
                                    :aria-pressed="profileColor?.toUpperCase() === color"
                                    @click="profile.values.color = color" />
                            </div>
                            <v-text-field
                                v-model="profile.values.color"
                                :label="$t('Panels.CfsPanel.Color')"
                                maxlength="7"
                                :error="!!profile.values.color && !profileColor"
                                hide-details />
                        </div>
                    </v-card-text>
                    <v-card-actions v-if="profilePage === 'details'">
                        <v-btn text :disabled="pending" @click="profile = null">
                            {{ $t(profileReadOnly ? 'Buttons.Close' : 'Buttons.Cancel') }}
                        </v-btn>
                        <v-spacer />
                        <v-btn v-if="!profileReadOnly" text :disabled="pending" @click="resetProfile">
                            {{ $t('Panels.CfsPanel.Reset') }}
                        </v-btn>
                        <v-btn
                            v-if="!profileReadOnly"
                            color="primary"
                            :disabled="pending || (!!profile.values.color && !profileColor)"
                            @click="saveProfile">
                            {{ $t('Panels.CfsPanel.Save') }}
                        </v-btn>
                    </v-card-actions>
                    <v-card-actions v-else>
                        <v-spacer />
                        <v-btn
                            text
                            color="primary"
                            :disabled="profilePage === 'color' && !!profile.values.color && !profileColor"
                            @click="profilePage = 'details'">
                            {{ $t(profilePage === 'color' ? 'Panels.CfsPanel.Done' : 'Panels.CfsPanel.Back') }}
                        </v-btn>
                    </v-card-actions>
                </v-card>
            </v-dialog>
        </v-card-text>
    </panel>
</template>

<script lang="ts">
import {
    mdiArrowLeft,
    mdiArrowRight,
    mdiChevronRight,
    mdiCog,
    mdiMulticast,
    mdiPencil,
    mdiPrinter3dNozzle,
    mdiRefresh,
    mdiThermometer,
    mdiWaterPercent,
} from '@mdi/js'
import { Component, Mixins, Watch } from 'vue-property-decorator'
import BaseMixin from '@/components/mixins/base'
import { spoolColor } from './protocol'
import CfsRfidIcon from './CfsRfidIcon.vue'
import type {
    CfsAction,
    CfsApiStatus,
    CfsBox,
    CfsOperation,
    CfsPrinterStatus,
    CfsSlot,
    CfsProfile,
    CfsProfileValues,
    CfsMaterialPreset,
} from './protocol'

const cfsSettings = [
    { field: 'runout_swap_enabled', label: 'AutoRefill', command: '_BOX_SET_RUNOUT_SWAP' },
    { field: 'rfid_insert_reading_enabled', label: 'ReadOnInsertion', command: '_BOX_SET_RFID_INSERT_READING' },
    { field: 'rfid_startup_reading_enabled', label: 'ReadAtStartup', command: '_BOX_SET_RFID_STARTUP_READING' },
] as const

type CfsSetting = (typeof cfsSettings)[number]

@Component({ components: { CfsRfidIcon } })
export default class CfsPanel extends Mixins(BaseMixin) {
    slotLetters = ['A', 'B', 'C', 'D']
    mdiMulticast = mdiMulticast
    mdiCog = mdiCog
    mdiPencil = mdiPencil
    mdiPrinter3dNozzle = mdiPrinter3dNozzle
    mdiRefresh = mdiRefresh
    mdiThermometer = mdiThermometer
    mdiWaterPercent = mdiWaterPercent
    profile: (CfsProfile & { readOnly: boolean; values: CfsProfileValues; session: string }) | null = null
    mdiArrowLeft = mdiArrowLeft
    mdiArrowRight = mdiArrowRight
    mdiChevronRight = mdiChevronRight

    profilePage: 'details' | 'material' | 'color' = 'details'
    materialGroup = 'All'
    materialGroups = ['All', 'PLA', 'PETG', 'ABS', 'TPU', 'Other']
    // Match the touchscreen presets exactly for automatic refill.
    palette = [
        '#000000',
        '#808080',
        '#C0C0C0',
        '#FFFFFF',
        '#D2B48C',
        '#8B4513',
        '#C12E1F',
        '#FF0000',
        '#FF8000',
        '#FFD700',
        '#FFFF00',
        '#00FF00',
        '#008000',
        '#00FFFF',
        '#0000FF',
        '#0A2989',
        '#800080',
        '#9E007E',
    ]
    selection: { index: number | null; topology: string } | null = null
    unitAddress: number | null = null
    pending = false
    settingsOpen = false
    settingsError = ''
    settingsRevision = 0
    lastOperation: CfsOperation | null = null
    error = ''
    dismissedOperationId: string | null = null
    operationTimer: number | null = null
    errorTimer: number | null = null
    scheduledOperation = ''

    get api(): CfsApiStatus {
        return this.$store.state.printer.box_api!
    }

    get box(): CfsPrinterStatus {
        return this.$store.state.printer.box!
    }

    get slotByIndex(): Record<number, CfsSlot> {
        return Object.fromEntries(this.box.slots.map((slot) => [slot.index, slot]))
    }

    get externalSlot() {
        return this.box.slots.find((slot) => slot.external)
    }

    get visibleUnit() {
        return (
            this.box.boxes.find((unit) => unit.address === this.unitAddress) ??
            this.box.boxes.find((unit) => this.isFeeding(unit)) ??
            this.box.boxes.find((unit) => unit.online) ??
            this.box.boxes[0]
        )
    }

    get selectedIndex() {
        if (!this.selection) return null
        if (this.selection.topology !== this.api.topology) return null

        const index = this.selection.index
        if (index === null) return null

        return this.slotByIndex[index]?.external || this.visibleUnit?.slots.includes(index) ? index : null
    }

    get selectedSlot() {
        return this.selectedIndex === null ? undefined : this.slotByIndex[this.selectedIndex]
    }

    get latestOperation() {
        const id = this.api.active_request_id ?? this.api.results[this.api.results.length - 1]?.request_id
        if (this.lastOperation && this.lastOperation.request_id === this.api.next_request_id) return this.lastOperation

        return this.api.results.find((operation) => operation.request_id === id) ?? null
    }

    get operation() {
        const operation = this.latestOperation
        return operation?.request_id === this.dismissedOperationId ? null : operation
    }

    get operationRunning(): boolean {
        return this.operation?.state === 'running' && !this.operation.terminal
    }

    get readingRfid(): boolean {
        return this.operationRunning && this.operation?.request.operation === 'rfid_refresh'
    }

    get filamentStep() {
        const progress = this.operation?.progress
        if (!this.operationRunning || this.readingRfid || progress?.state !== 'running') return undefined
        return progress.steps?.find((step) => step.state === 'active')?.name
    }

    get panelError() {
        return this.profile ? '' : this.error
    }

    get driverMessage() {
        const driver = this.box.operation
        if (driver?.state === 'running' && driver.message && !this.operation?.progress?.message) {
            return driver.message
        }
        if (!this.box.data_ready && !this.box.recovery.blocked && !this.operation) {
            return this.$t('Panels.CfsPanel.Waiting')
        }
        return ''
    }

    dismissNotice() {
        if (this.panelError) this.error = ''
        if (this.operation?.terminal) this.dismissOperation()
    }

    get operationStatusLabel() {
        if (this.readingRfid) return this.$t('Panels.CfsPanel.ReadingRfid')
        if (this.filamentStep) return this.$t('Panels.CfsPanel.FilamentSteps.' + this.filamentStep)
        return this.$t('Panels.CfsPanel.States.' + this.operation?.state)
    }

    get operationSlotIndex(): number | null {
        const operation = this.operation
        if (!operation || operation.request.topology !== this.api.topology) return null
        const { request, progress } = operation
        if (this.filamentStep === 'unload' || this.filamentStep === 'pull') return progress?.source ?? null
        if (request.slot === 'external') return this.externalSlot?.index ?? null
        if (request.slot === 'loaded') return progress?.source ?? this.box.loaded_slot
        return typeof request.slot === 'number' ? request.slot : null
    }

    get operationSlotLabel() {
        const index = this.operationSlotIndex
        if (index === null) return ''
        if (index === this.externalSlot?.index) return this.$t('Panels.CfsPanel.ExternalSpool')
        const unit = this.box.boxes.find((unit) => unit.slots.includes(index))
        if (!unit) return ''
        const slot = unit.address + this.slotLetters[unit.slots.indexOf(index)]
        return this.$t('Panels.CfsPanel.Slot', { slot })
    }

    @Watch('latestOperation', { immediate: true })
    onOperationChange(operation: CfsOperation | null) {
        const key = operation
            ? `${operation.request_id}:${operation.state}:${operation.terminal}:${operation.uncertain}:${operation.error?.code ?? ''}`
            : ''
        if (key === this.scheduledOperation) return
        this.clearOperationTimer()
        this.scheduledOperation = key
        if (!operation?.terminal || operation.request_id === this.dismissedOperationId) return
        const delay = operation.error || operation.uncertain ? 30_000 : 5_000
        this.operationTimer = window.setTimeout(() => this.dismissOperation(), delay)
    }

    @Watch('error')
    onErrorChange(error: string) {
        if (this.errorTimer !== null) window.clearTimeout(this.errorTimer)
        this.errorTimer = error ? window.setTimeout(() => (this.error = ''), 30_000) : null
    }

    dismissOperation() {
        if (this.latestOperation) this.dismissedOperationId = this.latestOperation.request_id
        this.clearOperationTimer()
    }

    clearOperationTimer() {
        if (this.operationTimer !== null) window.clearTimeout(this.operationTimer)
        this.operationTimer = null
    }

    beforeDestroy() {
        this.clearOperationTimer()
        if (this.errorTimer !== null) window.clearTimeout(this.errorTimer)
    }

    isFeeding(unit: CfsBox) {
        const loaded = this.box.loaded_slot
        return unit.online && this.box.data_ready && loaded !== null && unit.slots.includes(loaded)
    }

    selectUnit(address: number) {
        if (this.unitAddress === address) return

        this.unitAddress = address
        this.selection = { index: null, topology: this.api.topology }
    }

    select(index: number) {
        const unit = this.box.boxes.find((unit) => unit.slots.includes(index))
        if (unit) this.unitAddress = unit.address
        this.selection = { index, topology: this.api.topology }
    }

    slotColor(index: number, online: boolean) {
        const slot = this.slotByIndex[index]
        return online && this.box.data_ready && slot?.present ? spoolColor(slot.color) : undefined
    }

    slotFill(index: number, online: boolean) {
        const slot = this.slotByIndex[index]
        const percent = online && this.box.data_ready && slot?.present ? slot.rfid_percent : null
        const remaining = percent != null && Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 100
        // The colored winding grows from the hub (35%) to the flange (65%).
        return `${35 + remaining * 0.3}%`
    }

    slotLabel(slot: CfsSlot | undefined, online: boolean) {
        if (!online || !this.box.data_ready) return this.$t('Panels.CfsPanel.Unavailable')
        if (!slot?.present) return this.$t('Panels.CfsPanel.Empty')

        return slot.material || slot.name || this.$t('Panels.CfsPanel.Filament')
    }

    get availableSettings() {
        if (!this.box.driver_ready || !this.box.boxes.some((unit) => unit.online)) return []
        return cfsSettings.filter((setting) => typeof this.box[setting.field] === 'boolean')
    }

    get refillGroups() {
        const groups = new Map<string, { material: string; color: string; slots: string[] }>()
        const onlineUnits = this.box.boxes.filter((unit) => unit.online).sort((a, b) => a.address - b.address)

        for (const unit of onlineUnits) {
            for (const [position, index] of unit.slots.entries()) {
                const slot = this.slotByIndex[index]
                const material = slot?.material.toUpperCase()
                const color = spoolColor(slot?.color)?.toUpperCase()
                if (!slot?.present || slot.external || !material || !color) continue

                const key = material + color
                const group = groups.get(key) ?? { material, color, slots: [] }
                group.slots.push(unit.address + this.slotLetters[position])
                groups.set(key, group)
            }
        }

        const active = this.activeRefillGroup()
        if (active) groups.set(active.material + active.color, active)

        return [...groups.values()].filter((group) => group.slots.length > 1)
    }

    activeRefillGroup() {
        // The old filament can remain in the print path after its source inlet is empty or refilled.
        // Only the firmware knows the replacement order in that situation.
        const { loaded_slot: source, chain } = this.box.runout ?? {}
        if (!this.printerIsPrinting || !this.box.data_ready || !Number.isInteger(source) || source == null) return
        if (!Array.isArray(chain) || !chain.length || new Set(chain).size !== chain.length || chain.includes(source))
            return

        const label = (index: number, requireOnline: boolean) => {
            const slot = this.slotByIndex[index]
            if (!Number.isInteger(index) || !slot || slot.external) return
            const unit = this.box.boxes.find((unit) => unit.slots.includes(index))
            if (!unit || (requireOnline && !unit.online)) return

            const letter = this.slotLetters[unit.slots.indexOf(index)]
            return letter ? unit.address + letter : undefined
        }
        const origin = label(source, false)
        if (!origin) return

        const slots = [origin]
        let material = ''
        let color = ''
        for (const index of chain) {
            const name = label(index, true)
            const candidate = this.slotByIndex[index]
            const candidateMaterial = candidate?.material.toUpperCase()
            const candidateColor = spoolColor(candidate?.color)?.toUpperCase()
            if (!name || !candidate?.present || !candidateMaterial || !candidateColor) return
            if (slots.length > 1 && (candidateMaterial !== material || candidateColor !== color)) return

            material = candidateMaterial
            color = candidateColor
            slots.push(name)
        }

        return { material, color, slots }
    }

    get canOpenSettings(): boolean {
        return this.canChangeSettings && !this.rfidBusy
    }

    get canChangeSettings() {
        return (
            this.klipperReadyForGui &&
            !this.printerIsPrinting &&
            !this.pending &&
            this.api.backend_ready &&
            !this.api.active_request_id &&
            this.box.operation?.state !== 'running'
        )
    }

    get rfidBusy(): boolean {
        // Insertion and startup scans can run without a manual API request.
        return this.readingRfid || this.box.slots.some((slot) => slot.rfid_reading)
    }

    canChangeSetting(setting: CfsSetting): boolean {
        return this.canChangeSettings && !(this.rfidBusy && setting.field.startsWith('rfid_'))
    }

    async setCfsSetting(setting: CfsSetting, enabled: boolean) {
        if (!this.canChangeSetting(setting) || !this.availableSettings.includes(setting)) {
            this.settingsRevision++
            return
        }

        this.pending = true
        this.settingsError = ''
        try {
            const script = `${setting.command} ENABLE=${enabled ? 1 : 0}`
            await this.$socket.request('printer.gcode.script', { script })
        } catch {
            this.settingsError = String(this.$t('Panels.CfsPanel.Settings.SaveFailed'))
            this.settingsRevision++
        } finally {
            this.pending = false
        }
    }

    canSubmit(action: CfsAction, slot = this.selectedSlot) {
        if (action === 'rfid_refresh' && (this.rfidBusy || this.box.loaded_slot != null)) return false
        if (!slot || !this.klipperReadyForGui || this.printerIsPrintingOnly || this.pending) return false
        if (!this.box.data_ready || this.box.operation?.state === 'running') return false
        if (!this.api.backend_ready || this.api.active_request_id || this.operation?.terminal === false) return false

        const online = slot.external || this.box.boxes.some((unit) => unit.online && unit.slots.includes(slot.index))

        return online && this.api.capabilities.operations.includes(action)
    }

    spoolActivity(index: number): string | undefined {
        if (this.slotByIndex[index]?.rfid_reading) return 'cfs-spool-feeding'
        // Print tool changes run directly in Klipper without a box_api request.
        const driver = this.box.operation
        if (!this.operationRunning) {
            if (!this.box.data_ready || driver?.state !== 'running') return undefined
            const step = driver.steps?.find((step) => step.state === 'active')?.name
            if (step === 'unload' && driver.source === index) return 'cfs-spool-retracting'
            if ((step === 'load' || step === 'purge') && driver.target === index) return 'cfs-spool-feeding'
            return undefined
        }
        if (this.operationSlotIndex !== index) return undefined
        if (this.filamentStep === 'unload') return 'cfs-spool-retracting'
        if (this.readingRfid || this.filamentStep === 'load' || this.filamentStep === 'purge') {
            return 'cfs-spool-feeding'
        }
        return 'cfs-spool-active'
    }

    isLoaded(index: number) {
        return this.box.data_ready && this.box.loaded_slot === index
    }

    get externalProfileLocked(): boolean {
        const locks = this.box.print_locked_slots
        const slot = this.externalSlot
        return !!slot && (locks === null || locks?.includes(slot.index) === true)
    }

    get profileReadOnly(): boolean {
        return (
            !!this.profile &&
            (this.profile.readOnly || (this.profile.slot === 'external' && this.externalProfileLocked))
        )
    }

    isRfid(index: number) {
        const slot = this.slotByIndex[index]
        return this.box.data_ready && !!slot?.present && !slot.external && slot.rfid_percent != null
    }

    canReadProfile(index: number) {
        const slot = this.slotByIndex[index]
        return (
            !this.pending &&
            this.klipperReadyForGui &&
            this.box.data_ready &&
            !!slot?.present &&
            (slot.external || this.box.boxes.some((unit) => unit.online && unit.slots.includes(index)))
        )
    }

    get profileTitle() {
        if (this.profilePage === 'material') return this.$t('Panels.CfsPanel.ChooseMaterial')
        if (this.profilePage === 'color') return this.$t('Panels.CfsPanel.ChooseColor')
        const slot = this.profile?.slot
        if (slot === 'external') return this.$t('Panels.CfsPanel.ExternalSpool')
        if (slot === undefined) return ''
        const unit = this.box.boxes.find((unit) => unit.slots.includes(slot))
        const label = unit ? unit.address + this.slotLetters[unit.slots.indexOf(slot)] : String(slot + 1)
        return this.$t('Panels.CfsPanel.Slot', { slot: label })
    }

    get profileColor() {
        return spoolColor(this.profile?.values.color)
    }

    get profileTemperature(): number | null | undefined {
        if (!this.profile) return null
        const { target_temp, material } = this.profile.values
        if (target_temp === undefined) return this.profile.profile.target_temperature
        return target_temp ?? this.box.materials?.[material]?.target_temp
    }

    get filamentPresets(): Record<string, CfsMaterialPreset> {
        // The normal Moonraker object subscription delivers the static Klipper catalog.
        return this.$store.state.printer.filament_catalog?.presets ?? {}
    }

    get filteredMaterials(): (CfsMaterialPreset & { id: string })[] {
        const shipped = this.filamentPresets
        const families = new Map<string, number | null>()
        if (!Object.keys(shipped).length) {
            for (const [material, temp] of Object.entries({ PLA: 220, PETG: 245, ABS: 245, ASA: 245 })) {
                families.set(material, temp)
            }
        }
        for (const [material, record] of Object.entries(this.box.materials ?? {})) {
            families.set(material, record.target_temp)
        }
        const current = this.profile?.values.material
        if (
            current &&
            !families.has(current) &&
            !Object.values(shipped).some((preset) => preset.material === current)
        ) {
            families.set(current, null)
        }

        const presets = Object.entries(shipped)
            .filter(
                ([id, preset]) => id !== `generic-${preset.material.toLowerCase()}` || !families.has(preset.material)
            )
            .map(([id, preset]) => ({ ...preset, id }))
        for (const [material, target_temp] of families) {
            presets.push({ id: `family:${material}`, name: material, material, target_temp })
        }

        const heater = this.$store.state.printer.configfile?.settings?.extruder
        const minimum = Math.max(170, heater?.min_extrude_temp ?? 170)
        const maximum = Math.min(350, heater?.max_temp ?? 350)
        return presets
            .filter((preset) => {
                const temp = preset.target_temp
                if (temp != null && (temp < minimum || temp > maximum)) return false
                if (this.materialGroup === 'All') return true
                const family = preset.material.toUpperCase()
                if (this.materialGroup === 'Other') {
                    return !this.materialGroups.slice(1, -1).some((group) => family.startsWith(group))
                }
                return family.startsWith(this.materialGroup)
            })
            .sort((a, b) => a.name.localeCompare(b.name))
    }

    chooseMaterial(preset: CfsMaterialPreset) {
        if (!this.profile || this.profileReadOnly) return
        const values = this.profile.values
        values.material = preset.material
        values.name = preset.name === preset.material ? '' : preset.name
        values.brand = preset.brand ?? ''
        if (this.api.capabilities.profile_write?.includes('target_temp'))
            values.target_temp = preset.target_temp ?? null
        this.profilePage = 'details'
    }

    resetProfile() {
        if (!this.profile || this.profileReadOnly) return
        this.profile.values = {
            material: '',
            color: '',
            brand: '',
            name: '',
            target_temp: this.api.capabilities.profile_write?.includes('target_temp') ? null : undefined,
        }
    }

    async openProfile(index: number) {
        if (!this.canReadProfile(index)) return

        const slot = this.slotByIndex[index].external ? 'external' : index
        const session = this.api.session_id
        this.pending = true
        this.error = ''
        try {
            const response = await this.$socket.request('printer.box.api.profile', {
                request: { api_version: 1, slot },
            })
            if (!response.ok) {
                this.error = response.error.message
                return
            }
            if (response.topology !== this.api.topology || session !== this.api.session_id) return
            const { material, color, brand, name } = response.profile
            this.profilePage = 'details'
            this.profile = {
                ...response,
                session,
                readOnly: this.isRfid(index),
                values: { material, color, brand, name, target_temp: undefined },
            }
        } catch {
            this.error = String(this.$t('Panels.CfsPanel.ProfileUnavailable'))
        } finally {
            this.pending = false
        }
    }

    async saveProfile() {
        const profile = this.profile
        if (!profile || this.profileReadOnly || this.pending) return
        if (profile.topology !== this.api.topology || profile.session !== this.api.session_id) {
            this.error = String(this.$t('Panels.CfsPanel.ProfileUnavailable'))
            return
        }
        if (typeof profile.slot === 'number' && this.isRfid(profile.slot)) {
            profile.readOnly = true
            this.error = String(this.$t('Panels.CfsPanel.ViewRfid'))
            return
        }
        this.pending = true
        this.error = ''
        try {
            const response = await this.$socket.request('printer.box.api.profile', {
                request: {
                    api_version: 1,
                    slot: profile.slot,
                    topology: profile.topology,
                    if_revision: profile.revision,
                    changes: profile.values,
                },
            })
            if (response.ok) this.profile = null
            else this.error = response.error.message
        } catch {
            this.error = String(this.$t('Panels.CfsPanel.ProfileUnavailable'))
        } finally {
            this.pending = false
        }
    }

    async submit(action: CfsAction, index = this.selectedIndex) {
        const slot = index === null ? undefined : this.slotByIndex[index]
        if (!slot || !this.canSubmit(action, slot)) return
        if (action === 'load' && (!slot.present || slot.index === this.box.loaded_slot)) return
        if (action === 'unload' && slot.index !== this.box.loaded_slot) return
        if (action === 'rfid_refresh' && (slot.external || !slot.present)) return

        const request = {
            api_version: 1 as const,
            request_id: this.api.next_request_id,
            topology: this.api.topology,
            operation: action,
            slot: slot.external ? ('external' as const) : slot.index,
        }
        this.pending = true
        this.error = ''
        try {
            const response = await this.$socket.request('printer.box.api.submit', { request })
            if (response.ok) this.lastOperation = response.operation
            else this.error = response.error.message
        } catch {
            this.error = String(this.$t('Panels.CfsPanel.CheckFilament'))
        } finally {
            this.pending = false
        }
    }

    async cancel(requestId: string) {
        if (this.pending || !this.klipperReadyForGui) return

        this.pending = true
        this.error = ''
        try {
            const response = await this.$socket.request('printer.box.api.cancel', {
                request: { api_version: 1, request_id: requestId },
            })
            if (!response.ok) this.error = response.error.message
        } catch {
            this.error = String(this.$t('Panels.CfsPanel.CheckFilament'))
        } finally {
            this.pending = false
        }
    }
}
</script>

<style scoped>
.cfs-notice-warning ::v-deep .v-snack__wrapper {
    border-inline-start: 4px solid var(--v-warning-base, #ffb74d);
}

.cfs-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
}

.cfs-actions {
    flex: none;
    gap: 4px;
}

.cfs-readings {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
    white-space: nowrap;
}

.cfs-refill-groups {
    list-style: none;
}

.cfs-refill-material {
    min-width: 3.5rem;
    max-width: 40%;
}

.cfs-refill-path {
    min-width: 0;
    overflow-x: auto;
    white-space: nowrap;
}

.cfs-refill-swatch {
    width: 1rem;
    height: 1rem;
    flex: none;
    border: 1px solid #808080;
}

.cfs-layout {
    display: flex;
    align-items: stretch;
    gap: 6px;
}

.cfs-holder,
.cfs-unit {
    min-width: 0;
}

.cfs-holder {
    flex: 1 1 0;
    border: 1px solid #80808060;
    border-radius: 6px;
    padding: 4px;
}

.cfs-unit {
    flex: 4 1 0;
    display: flex;
}

.cfs-holder-selected {
    border-color: var(--v-primary-base);
}

.cfs-source {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 0;
}

.cfs-slot-heading {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 28px;
    font-size: 0.8rem;
}

.cfs-slot-name {
    text-align: center;
    white-space: normal;
    line-height: 1;
    font-size: 0.7rem;
}

.cfs-loaded {
    color: var(--v-primary-base);
    position: absolute;
    top: 2px;
    right: 3px;
}

.cfs-selectors {
    gap: 4px;
}

.cfs-selectors .v-btn {
    flex-basis: 0;
    min-width: 0;
    height: 40px;
}

.cfs-selectors ::v-deep .v-btn__content {
    flex-wrap: wrap;
    row-gap: 3px;
    width: 100%;
}

.cfs-selector-swatches {
    display: flex;
    flex-basis: 100%;
    justify-content: center;
    gap: 3px;
}

.cfs-selector-swatches > span {
    width: 7px;
    height: 7px;
    border: 1px solid #808080;
    border-radius: 50%;
}

.cfs-selector-swatches > .cfs-swatch-filled {
    background: var(--spool-color, #8d9299);
}

.cfs-cover {
    display: grid;
    flex: 1;
    min-width: 0;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 2px;
    padding: 4px;
    border: 1px solid rgba(128, 128, 128, 0.35);
    border-radius: 9px 9px 5px 5px;
    background: rgba(128, 128, 128, 0.1);
}

.cfs-slot.v-btn {
    width: 100%;
    min-width: 0;
    height: auto;
    min-height: 86px;
    padding: 4px 0;
    align-items: flex-start;
    text-transform: none;
}

.cfs-slot ::v-deep .v-btn__content {
    flex-direction: column;
    min-width: 0;
    width: 100%;
}

/* Front flange, wound filament and center bore. */
.cfs-spool {
    --spool-color: #8d9299;
    display: block;
    width: min(64px, 90%);
    aspect-ratio: 1;
    position: relative;
    margin: 3px auto 5px;
    border-radius: 50%;
    background: radial-gradient(
        circle,
        #15171b 0 15%,
        #a7aeb8 16% 22%,
        #363c45 23% 35%,
        var(--spool-color) 35% var(--spool-fill, 65%),
        #22262c var(--spool-fill, 65%) 76%,
        #6c7480 77% 83%,
        #353a42 84%
    );
    border: 1px solid #929aa6;
    box-shadow: 2px 2px 0 #282d34;
}

.cfs-spokes {
    position: absolute;
    inset: 0;
    background: url('./spokes.svg') center / contain no-repeat;
    pointer-events: none;
}

.cfs-spool-empty .cfs-spokes {
    display: none;
}

.cfs-spool-active,
.cfs-spool-feeding,
.cfs-spool-retracting {
    outline: 2px solid var(--v-primary-base, #2196f3);
    outline-offset: 2px;
}

/* The image contains one third of a turn. Three identical spokes make it seamless. */
@media (prefers-reduced-motion: no-preference) {
    .cfs-spool-feeding .cfs-spokes {
        background-image: url('./spokes-feed.webp');
    }

    .cfs-spool-retracting .cfs-spokes {
        background-image: url('./spokes-retract.webp');
    }
}

.cfs-spool-empty {
    border-style: dashed;
    opacity: 0.45;
    background: transparent;
    box-shadow: none;
}

.cfs-material {
    display: inline-flex;
    align-items: center;
    gap: 1px;
    max-width: 100%;
    white-space: nowrap;
    letter-spacing: normal;
    line-height: 1.2;
    text-align: center;
    font-size: 0.65rem;
}
.cfs-material-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
}

.cfs-profile-list .v-list-item {
    border: 1px solid #80808055;
    border-radius: 6px;
    margin-bottom: 7px;
    min-height: 46px;
}

.cfs-profile-color {
    width: 22px;
    height: 22px;
    border: 1px solid #808080;
    border-radius: 50%;
}

.cfs-material-options {
    max-height: 220px;
    overflow: auto;
}

.cfs-color-grid {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 6px;
}

.cfs-color-grid .v-btn {
    min-width: 0;
    padding: 0;
}
.cfs-color-grid .v-btn[aria-pressed='true'] {
    outline: 2px solid var(--v-primary-base);
    outline-offset: 1px;
}
</style>
