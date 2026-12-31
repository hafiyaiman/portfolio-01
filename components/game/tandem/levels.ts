/** The computer drivers, easiest first. Beating one opens the next. */
export const LEVELS = ["beginner", "street", "pro"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_NAMES: Record<Level, string> = { beginner: "Beginner", street: "Street", pro: "Pro" };
/** Points over both runs that beat a driver. A flawless pair of runs is worth 7,400 without the marks. */
export const TARGETS: Record<Level, number> = { beginner: 1000, street: 1500, pro: 2100 };
/** How close counts as full while the player leads: the driver behind sets that distance, so an easy one must not cost points. */
export const GOALS: Record<Level, number> = { beginner: 0.35, street: 0.6, pro: 0.9 };
