import { defineStore } from 'pinia'
import { api, post, ApiError } from '../api/client'

export interface Me {
  userId: number; displayName: string; nameMasked: string; jobFamily: string | null; roles: string[]; activeRole: string
  roleLabels: Record<string, string>; permissions: string[]; permissionLabels: string[]; expertJobs: string[]
  idleTimeoutMin: number; testAuth: boolean; testLlm: boolean
}
export const useSession = defineStore('session', {
  state: () => ({ me: null as Me | null, ready: false, loginOpen: false, expired: false, testAuth: true, testLlm: true, idleMin: 30 }),
  getters: { loggedIn: (s) => !!s.me, role: (s) => s.me?.activeRole ?? '' },
  actions: {
    can(p: string) { return !!this.me?.permissions.includes(p) },
    async load() {
      try { this.me = await api<Me>('/me'); this.idleMin = this.me.idleTimeoutMin } catch (e) { if (!(e instanceof ApiError) || e.status !== 401) throw e; this.me = null }
      this.ready = true
    },
    async login(userId: number, role?: string) {
      this.me = await post<Me>('/auth/test-login', { userId, role })
      this.idleMin = this.me.idleTimeoutMin
      this.expired = false; this.loginOpen = false
    },
    async switchRole(role: string) { this.me = await post<Me>('/auth/switch-role', { role }) },
    async logout(expired = false) {
      await post('/auth/logout').catch(() => undefined)
      this.me = null; this.expired = expired
    }
  }
})
