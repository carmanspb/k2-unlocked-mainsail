<style scoped></style>

<template>
    <v-row>
        <v-col
            cols="12"
            :md="supportsTimelapseControls ? 8 : 12"
            class="pt-0 pt-md-3"
            :order="$vuetify.breakpoint.mdAndUp ? '' : '2'">
            <timelapse-files-panel></timelapse-files-panel>
        </v-col>
        <v-col v-if="supportsTimelapseControls" class="col-12 col-md-4" :order="$vuetify.breakpoint.mdAndUp ? '' : '1'">
            <timelapse-status-panel></timelapse-status-panel>
        </v-col>
    </v-row>
</template>
<script lang="ts">
import { Component, Mixins } from 'vue-property-decorator'
import BaseMixin from '@/components/mixins/base'
import TimelapseFilesPanel from '@/components/panels/Timelapse/TimelapseFilesPanel.vue'
import TimelapseStatusPanel from '@/components/panels/Timelapse/TimelapseStatusPanel.vue'
@Component({
    components: { TimelapseStatusPanel, TimelapseFilesPanel },
})
export default class PageTimelapse extends Mixins(BaseMixin) {
    get supportsTimelapseControls(): boolean {
        return this.moonrakerComponents.includes('timelapse')
    }
}
</script>
