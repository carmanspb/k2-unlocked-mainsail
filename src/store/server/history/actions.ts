import Vue from 'vue'
import { ActionTree } from 'vuex'
import { ServerHistoryState } from '@/store/server/history/types'
import { RootState } from '@/store/types'
import { isJsonRpcError } from '@/types/moonraker'
import type { HistoryChangedNotification } from '@/types/moonraker/HistoryRPC'
import {
    addNotes,
    fetchJobPages,
    fetchNotes,
    INIT_MAX_JOBS,
    logDebug,
    logError,
    NOTES_NAMESPACE,
} from '@/store/server/history/helpers'

type HistoryChange =
    | { mutation: 'setJob'; payload: HistoryChangedNotification['job'] }
    | { mutation: 'removeJobs'; payload: string[] }
    | { mutation: 'setJobNote'; payload: { job_id: string; note: string } }

// A fetch takes a paged snapshot. Replay changes that arrive while its RPCs are in flight.
const activeHistoryFetches = new WeakMap<ServerHistoryState, Set<HistoryChange[]>>()

function recordHistoryChange(state: ServerHistoryState, change: HistoryChange): void {
    for (const changes of activeHistoryFetches.get(state) ?? []) changes.push(change)
}

export const actions: ActionTree<ServerHistoryState, RootState> = {
    reset({ state, commit }): void {
        activeHistoryFetches.delete(state)
        commit('reset')
    },

    async init({ dispatch }): Promise<void> {
        logDebug('init')

        try {
            await Promise.all([dispatch('fetchJobs', INIT_MAX_JOBS), dispatch('fetchTotals')])
        } catch (error) {
            // connection loss, timeouts etc. are handled by server/init
            if (!isJsonRpcError(error)) throw error

            // Moonraker answered with an error: the component is optional, so report it instead of failing the init
            logError('Failed to initialize history:', error)
            await dispatch('server/addFailedInitComponent', 'history', { root: true })
        }
    },

    /** Loads the jobs including their notes. Without max all jobs are loaded. */
    async fetchJobs({ state, commit }, max: number | null = null): Promise<void> {
        const active = activeHistoryFetches.get(state) ?? new Set<HistoryChange[]>()
        const changes: HistoryChange[] = []
        active.add(changes)
        activeHistoryFetches.set(state, active)

        try {
            const [{ jobs, allLoaded }, notes] = await Promise.all([fetchJobPages(max), fetchNotes()])
            if (activeHistoryFetches.get(state) !== active) return

            commit('setJobs', addNotes(jobs, notes))
            for (const change of changes) commit(change.mutation, change.payload)
            commit('setAllLoaded', allLoaded)
        } finally {
            active.delete(changes)
            if (active.size === 0 && activeHistoryFetches.get(state) === active) activeHistoryFetches.delete(state)
        }
    },

    async fetchTotals({ commit }): Promise<void> {
        const response = await Vue.$socket.request('server.history.totals')

        commit('setTotals', {
            job_totals: response.job_totals,
            auxiliary_totals: response.auxiliary_totals ?? [],
        })
    },

    /** Loads all jobs, e.g. for the statistics */
    async loadAllJobs({ dispatch }): Promise<void> {
        await dispatch('fetchJobs')
    },

    async notifyHistoryChanged({ state, commit, dispatch }, payload: HistoryChangedNotification): Promise<void> {
        commit('setJob', payload.job)
        recordHistoryChange(state, { mutation: 'setJob', payload: payload.job })

        // Moonraker only updates the totals when a job is finished
        if (payload.action !== 'finished') return

        try {
            await dispatch('fetchTotals')
        } catch (error) {
            logError('Failed to update totals:', error)
        }
    },

    /** Deletes a job. Moonraker does not send a notification for deleted jobs, so the state is updated here. */
    async deleteJob({ state, commit }, uid: string): Promise<void> {
        const response = await Vue.$socket.request('server.history.delete_job', { uid })

        commit('removeJobs', response.deleted_jobs)
        recordHistoryChange(state, { mutation: 'removeJobs', payload: response.deleted_jobs })
    },

    async saveNote({ state, commit }, payload: { job_id: string; note: string }): Promise<void> {
        await Vue.$socket.request('server.database.post_item', {
            namespace: NOTES_NAMESPACE,
            key: payload.job_id,
            value: { text: payload.note },
        })

        commit('setJobNote', payload)
        recordHistoryChange(state, { mutation: 'setJobNote', payload })
    },
}
