import Vue from 'vue'

export const cfsPrintDialog = Vue.observable({ filename: '' })

export function openCfsPrintDialog(filename: string) {
    cfsPrintDialog.filename = filename
}
