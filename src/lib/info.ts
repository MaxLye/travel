// The public pages: [title, paragraphs]. They must match what the system really does, so update them when retention changes or a new outside service is added.
// People hosting it can rewrite them for their own site (and the translations in shared/i18n); the KEEP paragraph follows the retention settings
export type Page = 'about' | 'privacy' | 'terms';
export const KEEP = 'keep';
export const SOURCE = 'https://github.com/MaxLye/travel'; // If you host a modified version, change this to where people can get the files you changed: the MPL asks for that
export const TITLE: Record<Page, string> = { about: 'About Easy Travel', privacy: 'Privacy', terms: 'Terms of use' };
export const TEXT: Record<Page, [string, string[]][]> = {
  about: [
    ['Travel together, keep the bills clear', ['Easy Travel is a bill-splitting site for people who travel together. See who paid, who shares each cost and who owes whom at any time, with no pile of receipts to sort through after the trip.']],
    ['How it works', ['1. Create a trip and invite your companions with a link or QR code.', '2. Everyone records what they paid and ticks who shares it. Split equally, by ratio or by exact amount.', '3. When the trip ends, the site works out how to settle up with the fewest transfers.']],
    ['Different currencies', ['Each trip has its own main currency, plus local currencies and their rates. Every expense keeps its original amount and is also converted to the main currency.']],
    ['Children and older relatives', ['Family members who don’t use a phone can join as managed members. They still share costs, and what they owe counts under their guardian.']],
    ['More than bookkeeping', ['Chat, share photos and receipts, and mark hotels and meeting points. When you need to meet up, you decide whether to share your location and for how long. You can keep recording offline, and it syncs once you’re back online.']],
    ['Who runs this site', ['Easy Travel is open-source software that anyone can host. This site is run by whoever set it up, and they hold its data.']],
  ],
  privacy: [
    ['What we store', ['Your username, name, photo and any contact details you add. Passwords are stored only as a one-way hash, so nobody can see the original.', 'The expenses, receipt photos, plans and places you add to a trip, and the text, pictures, voice messages and polls in chats.', 'The notification address your browser provides if you turn on push.']],
    ['Who can see it', ['People on the same trip see your name, contact details and what’s in the trip. Private chats and small groups are visible only to the people in them.', 'Your location is shown to your trip only while you choose to share it, and is deleted when you stop.', 'Messages are encrypted in transit but not end-to-end: whoever runs the server could technically see them for maintenance or to handle reports.', 'On the site itself, the site admin only sees everyone’s name and username, to help people who forgot their password.']],
    ['How long we keep it', [KEEP, 'If daily backups are turned on, they are kept for 14 days.', 'You can delete your account at any time in “My profile”. Sign-in and contact details are deleted at once. Your name and shared expenses stay so everyone else’s totals still add up.']],
    ['Outside services', ['When you open a map, your browser loads images from OpenStreetMap or Google Maps. Push notifications go through your browser’s vendor. These services see your IP address and have their own privacy policies.']],
    ['Cookie', ['Signing in needs a cookie, which can’t be turned off. The site has no ads and doesn’t track you.']],
  ],
  terms: [
    ['Using Easy Travel', ['Record only real expenses. Don’t upload anything illegal, abusive or that invades someone’s privacy. People reported by enough members are muted.', 'Results are calculated from what everyone enters, so check them before you transfer. Easy Travel never handles money between members.', 'The site may be down at times. Keep your own copy of anything important.']],
    ['Delete account', ['You can delete your account at any time in “My profile”.']],
  ],
};
