// supabase-js keeps its session through this adapter, in chrome.storage.local,
// so the session survives the worker sleeping and is shared by every context.
import type { SupportedStorage } from '@supabase/supabase-js'

export const chromeStorage: SupportedStorage = {
  async getItem(key) {
    const result = await chrome.storage.local.get(key)
    const value = result[key]
    return typeof value === 'string' ? value : null
  },
  async setItem(key, value) {
    await chrome.storage.local.set({ [key]: value })
  },
  async removeItem(key) {
    await chrome.storage.local.remove(key)
  },
}
