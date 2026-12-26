export interface ScheduledWindow {
  id: string;
  title: string;
  scheduled_at: string;
  duration_minutes: number;
}

/**
 * Checks whether a proposed [startMs, startMs + durationMinutes) live session
 * overlaps any existing scheduled session. Back-to-back sessions whose boundary
 * touches (`endA === startB`) are allowed.
 */
export function findOverlappingLiveSession<T extends ScheduledWindow>(
  existingSessions: readonly T[],
  proposedStartMs: number,
  proposedDurationMinutes: number,
  excludeSessionId?: string
): T | null {
  if (!Number.isFinite(proposedStartMs) || proposedDurationMinutes <= 0) {
    return null;
  }

  const proposedEndMs = proposedStartMs + proposedDurationMinutes * 60_000;

  for (const session of existingSessions) {
    if (excludeSessionId && session.id === excludeSessionId) continue;
    const existingStartMs = new Date(session.scheduled_at).getTime();
    if (!Number.isFinite(existingStartMs)) continue;
    const existingEndMs =
      existingStartMs + Math.max(1, session.duration_minutes) * 60_000;

    if (existingStartMs < proposedEndMs && existingEndMs > proposedStartMs) {
      return session;
    }
  }

  return null;
}
