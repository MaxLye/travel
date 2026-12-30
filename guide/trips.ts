// Which money the made-up trips use and where they go. zh-cn and en go to Chiang Mai and settle in ringgit; zh-tw goes to Osaka and settles in New Taiwan dollars
export interface Trip {
  base: string; cur: string; rate: number; today: number; // Base currency, local money, the trip's rate (how much cur for 1 base), and the rate filled in by "Add currency"
  cost: Record<'ride' | 'stay' | 'dinner' | 'massage' | 'coffee' | 'tuk' | 'fruit' | 'rice' | 'ferry', string>; // The amount of each expense in local money
  fixed: string; repay: string; // What the tuk expense is changed to; the amount of the recorded repayment (base currency)
  spots: [stay: [lat: number, lng: number], meet: [lat: number, lng: number], food: [lat: number, lng: number]]; friends: [[lat: number, lng: number], [lat: number, lng: number]]; // Places on the map, and the two people sharing their location
  sight: string; // The building in the chat photo (SVG)
}
export const CHIANGMAI: Trip = {
  base: 'MYR', cur: 'THB', rate: 8, today: 8.01, cost: { ride: '400', stay: '3600', dinner: '800', massage: '600', coffee: '240', tuk: '160', fruit: '80', rice: '120', ferry: '500' }, fixed: '180', repay: '50',
  spots: [[18.7904, 98.9947], [18.78775, 98.99325], [18.7884, 98.9868]], friends: [[18.7869, 98.9905], [18.7893, 98.9893]],
  sight: '<path d="M420 520V430L450 340 480 430V520zM396 520V470H504V520z" fill="#f4b012"/>',
};
export const OSAKA: Trip = {
  base: 'TWD', cur: 'JPY', rate: 5, today: 4.98, cost: { ride: '5000', stay: '90000', dinner: '20000', massage: '3000', coffee: '1500', tuk: '2000', fruit: '1500', rice: '1500', ferry: '4000' }, fixed: '2200', repay: '2000',
  spots: [[34.6712, 135.5078], [34.66885, 135.50125], [34.6654, 135.5063]], friends: [[34.6664, 135.5021], [34.6699, 135.5046]],
  sight: '<path d="M372 372q78 20 156 0v24H372zM392 412h116v14H392zM404 392h18v128h-18zM478 392h18v128h-18z" fill="#c8402f"/>',
};
