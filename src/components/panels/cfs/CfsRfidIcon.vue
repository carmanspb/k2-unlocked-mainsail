<template>
    <svg
        class="cfs-rfid-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        role="img"
        :aria-label="String($t('Panels.CfsPanel.RfidIdentified'))">
        <path d="M4.5 4a12 12 0 0 0 0 16m15-16a12 12 0 0 1 0 16M8 7a7.5 7.5 0 0 0 0 10m8-10a7.5 7.5 0 0 1 0 10" />
        <circle cx="12" cy="12" r="1.9" fill="currentColor" stroke="none" />
    </svg>
</template>

<script lang="ts">
import { Component, Vue } from 'vue-property-decorator'

@Component
export default class CfsRfidIcon extends Vue {}
</script>

<style scoped>
.cfs-rfid-icon {
    width: 12px;
    height: 12px;
    flex: none;
}
</style>
