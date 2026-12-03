// Hàm thuần, không import gì — dùng được cả trong tác vụ nền vẽ widget.
const DAY_MS = 86_400_000;

/** Số ngày còn lại và XP/ngày cần cày (đã trừ XP nhiệm vụ tuần đang mở). */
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
