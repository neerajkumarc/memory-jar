/** STUB Phase 0 — Agent E replaces this file. */
export function createJournal() {
  return {
    todayKey() { return new Date().toISOString().slice(0, 10); },
    async getDraft(dateKey) {
      return { id: 'draft-' + dateKey, dateKey, createdAt: Date.now(), sealedAt: null, text: '', photos: [], rest: null };
    },
    async saveDraft() {},
    async seal() {},
    async pickRandom() { return null; },
    async discard() {},
    async getActiveDraft() { return null; },
    async countSealed() { return 0; },
    async exportBackup() { return { version: 1, entries: [] }; },
    async importBackup() {},
    seedInfo() { return null; },
    dispose() {},
  };
}
