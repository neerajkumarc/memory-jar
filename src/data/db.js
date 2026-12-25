/** STUB Phase 0 — Agent E replaces this file. */
export async function openDB() {
  return { name: 'memory-jar', closed: false, close() { this.closed = true; } };
}
