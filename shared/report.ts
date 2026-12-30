// 检举成立的门槛：voters 是同团其他正式团员的人数（不含被检举的人与代管成员）
export const MIN_REPORTS = 2; // 不管比例多少，至少要两个人，免得一个人就能让别人禁言
export const RATIOS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
export const needed = (ratio: number, voters: number): number => Math.max(MIN_REPORTS, Math.ceil(voters * ratio / 100));
