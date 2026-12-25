import type { PrinterTempHistoryStateSourceEntry as Entry } from './types'

interface Bucket {
    identity: object
    last: number
    length: number
    offsets: number[]
}

// Boundaries follow the clock, so dropping an old row doesn't reshuffle the graph.
// Keep both endpoints of each bucket, aligned peaks, gaps and target changes.
function summarize(start: number, end: number, keys: string[], read: (index: number, key: string) => number) {
    const keep = new Set([0, end - start - 1])
    for (const key of keys) {
        const target = key.endsWith('-target')
        let previous = read(start, key)
        let low = Infinity
        let high = -Infinity
        let min = start
        let max = start
        for (let i = start; i < end; i++) {
            const value = read(i, key)
            if (
                i > start &&
                (Number.isFinite(previous) !== Number.isFinite(value) ||
                    (target && value !== previous && Number.isFinite(value)))
            ) {
                keep.add(i - start - 1)
                keep.add(i - start)
            }
            if (value < low) {
                low = value
                min = i
            }
            if (value > high) {
                high = value
                max = i
            }
            previous = value
        }
        if (low < high) {
            keep.add(min - start)
            keep.add(max - start)
        }
    }
    return Array.from(keep).sort((a, b) => a - b)
}

export class ThermalDisplay {
    private buckets = new Map<number, Bucket>()
    private schema = ''

    displaySource(source: Entry[], width: number, keys: string[]): Entry[] {
        if (!(width > 0) || source.length <= width) return source
        const indices = this.selectRows(
            source.length,
            width,
            keys,
            (i) => source[i].date.getTime(),
            (i) => source[i],
            (i, key) => {
                const value = source[i][key]
                return typeof value === 'number' ? value : NaN
            }
        )
        return indices.map((i) => source[i])
    }

    private selectRows(
        count: number,
        width: number,
        keys: string[],
        time: (index: number) => number,
        identity: (index: number) => object,
        read: (index: number, key: string) => number
    ) {
        const schema = JSON.stringify(keys)
        if (this.schema !== schema) this.buckets.clear()
        this.schema = schema
        // Multiple sensors contribute extrema to each horizontal band.
        const span = Math.max(1, Math.ceil((time(count - 1) - time(0)) / width / 100)) * 1000
        const next = new Map<number, Bucket>()
        const indices: number[] = []
        let start = 0
        while (start < count) {
            const first = time(start)
            const until = (Math.floor(first / span) + 1) * span
            let end = start + 1
            while (end < count && time(end) < until) end++
            const last = time(end - 1)
            const token = identity(start)
            let bucket = this.buckets.get(first)
            if (!bucket || bucket.identity !== token || bucket.last !== last || bucket.length !== end - start) {
                bucket = { identity: token, last, length: end - start, offsets: summarize(start, end, keys, read) }
            }
            next.set(first, bucket)
            for (const offset of bucket.offsets) indices.push(start + offset)
            start = end
        }
        this.buckets = next
        return indices
    }
}
