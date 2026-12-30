import type { ExcludeObjectDefinition } from '@/types/klipper/status'
import type { PrinterObjectsResponse } from '@/types/moonraker/PrinterRPC'

export interface ObjectExclusionDialog {
    open(name: string): Promise<void>
}

export interface ObjectExclusionIntent {
    filename: string
    printStart: number
    objects: string[]
    excluded: string[]
    name: string
    last: boolean
}

function isName(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0
}

function uniqueNames(names: unknown[]): names is string[] {
    return names.every(isName) && new Set(names).size === names.length
}

function hasCoordinates(value: unknown, dimensions: number[]): boolean {
    return Array.isArray(value) && dimensions.includes(value.length) && value.every(Number.isFinite)
}

function explicitlyDefined(object: ExcludeObjectDefinition): boolean {
    return (
        hasCoordinates(object.center, [2, 3]) ||
        (Array.isArray(object.polygon) &&
            object.polygon.length >= 3 &&
            object.polygon.every((point) => hasCoordinates(point, [2])))
    )
}

export function exclusionIntent(response: PrinterObjectsResponse, name: string): ObjectExclusionIntent | null {
    const { print_stats: stats, exclude_object: status } = response.status
    if (!isName(stats?.filename) || !['printing', 'paused'].includes(stats.state ?? '')) return null
    // Klipper's total_duration is eventtime - print_start_time, including pauses.
    const duration = stats.total_duration
    if (
        typeof duration !== 'number' ||
        !Number.isFinite(duration) ||
        duration < 0 ||
        !Number.isFinite(response.eventtime) ||
        duration > response.eventtime
    )
        return null
    if (!Array.isArray(status?.objects) || !Array.isArray(status.excluded_objects)) return null

    const objects = status.objects.map((object) => object?.name)
    const excluded = status.excluded_objects
    if (!uniqueNames(objects) || !uniqueNames(excluded)) return null
    if (excluded.some((object) => !objects.includes(object))) return null
    if (!objects.includes(name) || excluded.includes(name)) return null
    // EXCLUDE_OBJECT_START can register a name-only object on the fly.
    // Preserve ordinary exclusion unless the known set has explicit geometry.
    const last = objects.length - excluded.length === 1 && status.objects.every(explicitlyDefined)
    return {
        filename: stats.filename,
        printStart: response.eventtime - duration,
        objects: [...objects].sort(),
        excluded: [...excluded].sort(),
        name,
        last,
    }
}

export function sameExclusionIntent(previous: ObjectExclusionIntent, current: ObjectExclusionIntent | null): boolean {
    return (
        current !== null &&
        previous.filename === current.filename &&
        Math.abs(previous.printStart - current.printStart) < 0.000001 &&
        previous.name === current.name &&
        previous.last === current.last &&
        previous.objects.length === current.objects.length &&
        previous.objects.every((name, index) => name === current.objects[index]) &&
        previous.excluded.length === current.excluded.length &&
        previous.excluded.every((name, index) => name === current.excluded[index])
    )
}
