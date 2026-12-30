// When a report counts: voters is the number of other full members in the trip (without the reported person and managed members)
export const MIN_REPORTS = 2; // Whatever the ratio, it takes at least two people, so nobody can mute someone alone
export const RATIOS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
export const needed = (ratio: number, voters: number): number => Math.max(MIN_REPORTS, Math.ceil(voters * ratio / 100));
