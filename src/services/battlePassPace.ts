// Pure function, no imports — usable even in the background widget render task.
const DAY_MS = 86_400_000;

/** Days left and XP/day needed (minus XP from open weekly missions). */
export function battlePassPace(
  remainingXp: number,
  pendingWeeklyXp: number,
  endsAt: number | null,
  now: number,
): { daysLeft: number | null; perDay: number | null; afterMissions: number } {
  const afterMissions = Math.max(0, remainingXp - pendingWeeklyXp);
  const daysLeft = endsAt ? Math.max(0, Math.ceil((endsAt - now) / DAY_MS)) : null;
  return { daysLeft, perDay: daysLeft ? afterMissions / daysLeft : null, afterMissions };
}
