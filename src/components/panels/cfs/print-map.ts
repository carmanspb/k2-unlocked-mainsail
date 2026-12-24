import { getFileFilamentColors } from '@/plugins/helpers'

export interface PrintFilament {
    tool: number
    color: string
    material: string
}

export interface PrintMetadata {
    filament_colors?: string[]
    extruder_colors?: string[]
    filament_type?: string | string[]
    filament_weights?: number[]
    referenced_tools?: number[]
}

export interface PrintSlot {
    index: number
    present: boolean
    material: string
    color: string
    external: boolean
}

export interface PrintBox {
    address: number
    online: boolean
    slots: number[]
}

export interface PrintStatus {
    data_ready: boolean
    loaded_slot: number | null
    filament_detected?: boolean | null
    boxes: PrintBox[]
    slots: PrintSlot[]
}

const split = (value?: string | string[]): string[] => {
    if (Array.isArray(value)) return value
    if (!value) return []
    if (value.startsWith('[')) {
        try {
            const parsed: unknown = JSON.parse(value)
            if (Array.isArray(parsed)) return parsed.map(String)
        } catch {
            /* Fall through to delimited metadata. */
        }
    }
    return value.split(/[;,]/).map((part) => part.trim().replace(/^["']|["']$/g, ''))
}

const validColor = (value?: string) => /^#?[0-9a-f]{6}$/i.test(value ?? '')
const normalizedMaterial = (value: string) => value.replace(/[\t\n\v\f\r ]/g, '').toUpperCase()

export const materialMatches = (required: string, actual: string) =>
    !required || normalizedMaterial(required) === normalizedMaterial(actual)

export function fileFilaments(metadata: PrintMetadata): PrintFilament[] {
    const colors = getFileFilamentColors(metadata)
    const materials = split(metadata.filament_type)
    const used = metadata.filament_weights?.some((weight) => weight > 0)
        ? metadata.filament_weights.flatMap((weight, tool) => (weight > 0 ? [tool] : []))
        : metadata.referenced_tools?.length
          ? metadata.referenced_tools
          : Array.from({ length: Math.max(colors.length, materials.length, 1) }, (_, i) => i)
    return [...new Set(used)]
        .filter((tool) => Number.isInteger(tool) && tool >= 0 && tool <= 255)
        .sort((a, b) => a - b)
        .map((tool) => ({ tool, color: colors[tool] ?? '', material: materials[tool] ?? '' }))
}

export function hasCfsPrintSources(status: Pick<PrintStatus, 'boxes' | 'slots'> | undefined): boolean {
    return !!status && (status.boxes.length > 0 || status.slots.some((slot) => !slot.external))
}

export function eligibleSlots(
    status: PrintStatus,
    filamentCount: number,
    includeUnloadedExternal = false
): PrintSlot[] {
    if (!status.data_ready) return []
    const online = new Set(status.boxes.filter((box) => box.online).flatMap((box) => box.slots))
    return status.slots.filter((slot) => {
        if (!slot.present || !slot.material || !validColor(slot.color)) return false
        if (slot.external) {
            return (
                filamentCount === 1 &&
                (includeUnloadedExternal || (status.loaded_slot === slot.index && status.filament_detected === true))
            )
        }
        return online.has(slot.index)
    })
}

function colorDistance(expected: string, actual: string): number {
    if (!validColor(expected) || !validColor(actual)) return Number.POSITIVE_INFINITY
    const a = expected.replace('#', '')
    const b = actual.replace('#', '')
    return [0, 2, 4].reduce((sum, offset) => {
        const difference = parseInt(a.slice(offset, offset + 2), 16) - parseInt(b.slice(offset, offset + 2), 16)
        return sum + difference * difference
    }, 0)
}

export function suggestPrintMap(filaments: PrintFilament[], status: PrintStatus): Record<number, number> {
    const choices = eligibleSlots(status, filaments.length)
    const result: Record<number, number> = {}
    for (const filament of filaments) {
        const hasColor = validColor(filament.color)
        const compatible = choices.filter(
            (slot) => materialMatches(filament.material, slot.material) && (!hasColor || validColor(slot.color))
        )
        if (!compatible.length) continue
        if (!hasColor && compatible.length !== 1) continue
        compatible.sort(
            (a, b) =>
                (hasColor ? colorDistance(filament.color, a.color) - colorDistance(filament.color, b.color) : 0) ||
                Number(Object.values(result).includes(a.index)) - Number(Object.values(result).includes(b.index)) ||
                Number(a.index !== status.loaded_slot) - Number(b.index !== status.loaded_slot) ||
                a.index - b.index
        )
        result[filament.tool] = compatible[0].index
    }
    return result
}

export function validPrintMap(
    filaments: PrintFilament[],
    status: PrintStatus,
    mapping: Record<number, number>
): boolean {
    const choices = eligibleSlots(status, filaments.length)
    return (
        filaments.length > 0 &&
        filaments.every((filament) =>
            choices.some(
                (slot) => slot.index === mapping[filament.tool] && materialMatches(filament.material, slot.material)
            )
        )
    )
}

export function cfsPrintCommand(filename: string, filaments: PrintFilament[], mapping: Record<number, number>): string {
    if (!filename || /[\n\r"\\]/.test(filename)) throw new Error('Invalid print filename')
    const pairs = filaments.map((filament) => `${filament.tool}:${mapping[filament.tool]}`).join(',')
    return `BOX_PRINT_START FILENAME="${filename}" MAP=${pairs}`
}
