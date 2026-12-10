// 경기 시계 표시 (화면과 엔진이 함께 쓴다)

/** 45, 2 → "45+2'" / 23, 0 → "23'" */
export function formatClock(minute, extra = 0) {
  return extra > 0 ? `${minute}+${extra}'` : `${minute}'`;
}

/** 타임 바 위치(0~96). 전반 0~45(+추가시간 최대 3), 후반은 48부터. */
export const TIMELINE_MAX = 96;
export function timelinePos(half, minute, extra = 0) {
  return Math.min(TIMELINE_MAX, minute + (half === 2 ? 3 : 0) + Math.min(extra, 6) * 0.5);
}
