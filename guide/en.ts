// The user guide in English. Translated from zh-cn.ts: when that file changes, change this one too
import type { Book } from './book.ts';
import { CHIANGMAI } from './trips.ts';
export default {
  cover: { name: 'Easy Travel', title: 'User guide', slogan: 'Travel together, keep the bills clear', toc: 'Contents', foot: 'Easy Travel user guide', date: 'December 2026', first: 'New here? Start with “Getting started” and “Adding expenses”. Just want to know what you owe? See “Reading the Expenses page”.' },
  data: { place: CHIANGMAI, trip: 'Chiang Mai, 4 days', people: ['Ann', 'Ben', 'Mia', 'Zack'], kid: 'Leo', items: { ride: 'Airport van', stay: 'Guesthouse', dinner: 'Dinner', massage: 'Thai massage', snacks: 'Night market', coffee: 'Coffee', tuk: 'Tuk-tuk', fruit: 'Fruit', rice: 'Mango rice', ferry: 'Boat tickets' }, spots: ['Guesthouse', 'Tha Phae Gate', 'Night market'], chat: ['Lobby at 9 tomorrow. Bring your passport', 'Got it', 'can you send me the dinner receipt?', 'Sure, in a minute'], circle: ['Surprise cake', 'I’ll order the cake'], dm: 'I’ll pay you for the room tomorrow', plan: ['Four slow days, mainly for elephants and night markets. The last day is for shopping.', 'Arrive, drop bags', 'Elephant camp', 'Bring swimwear and a towel'], poll: ['Where to for dinner?', 'Northern Thai food', 'Night market', 'Cook at home'] },
  chapters: [
  { key: 'start', title: 'Getting started', pages: [
    { title: 'Create an account', body: `[[register]]
      <ol><li><b>Name</b>: people in your trips see it. You can change it later.</li><li><b>Username</b>: your email, or any name you like.</li><li><b>Password</b>: at least 8 characters.</li></ol>
      <div class="tip"><b>Got an invitation?</b> Scan the QR code or tap the link, then sign up on the page that opens. You go straight into that trip.</div>` },
    { title: 'The home page', body: `[[home]]
      <ol><li><b>Question mark</b>: opens this guide. It’s on every page and opens at the part about that page.</li><li><b>Profile photo</b>: your profile, notifications and language.</li><li><b>Join</b>: paste an invitation link from a friend.</li><li><b>New trip</b>: start a new trip.</li></ol>
      <p>Yellow numbers are messages you haven’t read.</p>` },
    { title: 'Add it to your phone', body: `<p>After this it opens like any other app, with one tap on its icon.</p>
      <h3>iPhone and iPad</h3><ul class="step"><li>Open Easy Travel in Safari.</li><li>Tap “Share”, then “Add to Home Screen”.</li><li>Open it from the Home Screen and sign in again.</li></ul>
      <h3>Android and computers</h3><ul class="step"><li>Open Easy Travel in Chrome or Edge.</li><li>Go to “My profile” and find “Notifications”.</li><li>Press “Install on this device”.</li></ul>
      <div class="tip"><b>On iPhone, you need to do this before you can get notifications.</b></div>` }] },
  { key: 'group', title: 'Starting a trip', pages: [
    { title: 'Start a trip', body: `[[group 250]]
      <ol><li><b>Trip name</b>: something everyone will recognise.</li><li><b>End date</b>: required. A trip can last up to 1 year.</li><li><b>Settlement currency</b>: the money you settle up in. It can’t be changed later.</li><li><b>Exchange rate</b>: press “Add currency”. Today’s rate is filled in, and you can change it.</li></ol>
      <p>Change a rate later and past expenses are converted again.</p>` }] },
  { key: 'invite', title: 'Inviting people', pages: [
    { title: 'Invite people', body: `<p>In the trip, go to “Members” and press “Invite people”.</p>[[invite 262]]
      <ol><li>They’re next to you: ask them to scan the QR code with their phone camera.</li><li>They’re somewhere else: send them this link.</li><li>Press here to copy the link.</li></ol>
      <div class="tip">Only the owner and people with the “Members” permission can invite. The Members page shows who invited whom. The QR code here is only an example.</div>` },
    { title: 'Children and others without a phone', body: `<p>They count as a share, and their guardian pays.</p>[[members 300]]
      <ol><li>Invite people who have a phone.</li><li><b>Add managed member</b>: enter a name, then choose a guardian.</li><li>They’re listed under their guardian.</li></ol>
      <div class="tip">If they join the trip themselves later, tap their name and press “Convert to full member” to move their expenses. This can’t be undone.</div>` }] },
  { key: 'expense', title: 'Adding expenses', pages: [
    { title: 'Add an expense', body: `[[add 280]]
      <ol><li><b>Item</b>: what you bought.</li><li><b>Amount</b>: choose the currency on the right. Leave it empty if you don’t know yet.</li><li><b>Paid by</b>: who paid first. To add expenses for others, you need the “Expenses” permission.</li><li><b>Split between</b>: only ticked people share the cost. Anyone not ticked pays nothing.</li></ol>` },
    { title: 'Three ways to split', body: `[[split 320]]
      <dl><dt>Equally</dt><dd>Everyone ticked pays the same.</dd><dt>By ratio</dt><dd>Enter shares, such as adult 1, child 0.5.</dd><dt>By amount</dt><dd>Enter what each person pays. Press “Split the rest between the others” to fill in everyone else.</dd></dl>
      <div class="tip">Further down you can add receipt photos (up to 10), a place and a note. All are optional.</div>` }] },
  { key: 'read', title: 'Reading the Expenses page', pages: [
    { title: 'The blue box at the top', body: `[[sum]]
      <ol><li><b>You get back</b>: what others still owe you. If it says “You owe”, that’s what you still need to pay.</li><li><b>I paid</b>: what you paid first.</li><li><b>My share</b>: what you should pay in total, including anyone you manage.</li><li><b>Trip total</b>: everything added together.</li></ol>
      <div class="sum">I paid 480 − My share 258 = 222 back</div><p>Repayments you’ve recorded are counted too.</p>` },
    { title: '“Mine” and “Not included”', body: `[[rows]]
      <ol><li><b>Photo</b>: who paid first.</li><li><b>Not included</b>: you weren’t ticked for this one, so you pay nothing.</li><li><b>Mine RM 8.00</b>: what you pay for this one, in the settlement currency. Here it covers both Ann and Leo.</li></ol>
      <dl><dt>split by 5</dt><dd>5 people share this one.</dd><dt>Amount needed</dt><dd>No amount yet, so it isn’t counted.</dd></dl>
      <div class="tip"><b>Should you be included?</b> Tap the expense to see who shares it. Ask the person who paid, or someone with the “Expenses” permission, to press “Edit” and tick you.</div>` },
    { title: 'Tap an expense for details', body: `[[detail 330]]
      <ul><li>See who paid, who shares it and how much each person pays.</li><li>Further down are the receipt photos and a list of who changed it.</li><li>You can edit or delete what you paid for. For other people’s expenses, you need the “Expenses” permission.</li></ul>` }] },
  { key: 'settle', title: 'Settling up', pages: [
    { title: 'Who pays whom', body: `<p>“Settle up” works out the fewest payments needed to clear everything.</p>[[settle]]
      <ol><li><b>Record a payment</b>: enter any amount, even part of what’s owed.</li><li><b>Paid</b>: press this once the money is paid. The amount is filled in for you.</li></ol>
      <div class="tip"><b>Easy Travel doesn’t move any money.</b> Pay by bank transfer, e-wallet or cash first, then record it here.</div>` },
    { title: 'Totals per person', body: `[[totals 330]]
      <ol><li><b>Gets back</b> is what others owe them. <b>Owes</b> is what they still need to pay.</li><li><b>Paid</b> is what they paid first. <b>Share</b> is what they should pay in total.</li><li>A managed member’s costs count towards their guardian.</li></ol>` },
    { title: 'Record a repayment', body: `[[repay 320]]
      <ol><li><b>Who paid</b>: the person who sent the money.</li><li><b>Who received</b>: the person who got it.</li><li><b>Amount</b>: choose the currency on the right.</li></ol>
      <ul><li>Either person can record it. Once is enough.</li><li>You can add a screenshot of the transfer.</li><li>Made a mistake? Under “Repayments” at the bottom of the page, tap it to edit or delete.</li></ul>` },
    { title: 'All done? Lock the trip', body: `<p>When the trip is over, the owner can make the whole trip view-only. Press the settings at the top right, then “Lock trip”.</p>[[lock 310]]
      <ul><li>Once locked, no one can change expenses, rates, the plan, the map, members or trip settings, not even the owner.</li><li>Chat still works for everyone.</li><li>You can still record payments. See the next page.</li><li>No one can join, leave or share their location.</li><li>Need to change something? The owner can press “Unlock”.</li></ul>
      <div class="tip">Locking and unlocking both show up in “History” for everyone.</div>` },
    { title: 'Paying back after a lock', body: `<p>After a lock, a payment counts once the person who got the money confirms it. Go to “Settle up”:</p>[[confirm 300]]
      <ol><li><b>Review</b>: someone says they’ve paid you. Open it, then press “I got it”, or “Didn’t get it” if you haven’t.</li></ol>
      <ul><li><b>You paid</b>: press “I paid” on your row. You can only pick people you owe.</li><li><b>You got paid</b>: press “Got it”. It counts right away, unless it’s more than they owe. Then they confirm.</li><li>Both of you can add a screenshot.</li><li>Made a mistake? Open it and press “Take back”.</li><li>The owner can record payments for others.</li></ul>` }] },
  { key: 'chat', title: 'Trip chat', pages: [
    { title: 'Chat with the whole trip', body: `[[chat 206]]
      <ol><li><b>Pinned messages</b>: press “All” to see them.</li><li><b>Three dots</b>: reply, pin, or delete your own message.</li><li><b>Microphone</b>: record, then press “Send”.</li><li><b>Picture</b>: send several photos at once.</li><li><b>Bar chart</b>: start a poll.</li></ol>
      <div class="tip">On a phone, swipe a message sideways to reply. Type <b>@</b> to mention a person or “everyone”. “Album” at the top right has all photos and receipts to download.</div>` },
    { title: 'Polls: decide together', body: `<p>Press the bar chart in the message box, then enter a question, options and an end time.</p>[[poll 300]]
      <ol><li><b>Options</b>: tap to vote, tap again to take it back. You can change your vote until the poll ends.</li><li><b>See who picked what</b>, and who hasn’t voted yet.</li></ol>
      <div class="tip">A poll ends by itself. Whoever started it can press the three dots and choose “End poll now”. Polls work in groups too, but not in direct messages.</div>` }] },
  { key: 'talk', title: 'Direct messages and groups', pages: [
    { title: 'Direct messages and groups', body: `[[talks]]
      <h3>Talk to one person</h3><p>In the trip, go to “Members”, tap their name, then “Direct messages”.</p>
      <h3>Talk to a few people</h3><p>On the home page, press “New group”&nbsp;<i class="no">1</i> and choose who’s in it.</p>
      <ul><li>Only people in the group can see it. The trip owner can’t.</li><li>People added later can’t see earlier messages.</li><li>The group stays, even after you leave the trip.</li></ul>` }] },
  { key: 'plan', title: 'Plan', pages: [
    { title: 'Plan the whole trip', body: `[[plan 280]]
      <ol><li><b>About this trip</b>: what it’s for and roughly where you’re headed.</li><li><b>Plus</b>: add something to that day. Time, place and note are optional.</li><li><b>Each item</b>: tap to read the note or see the place on the map.</li></ol>
      <div class="tip">Everyone in the trip can see it. Editing needs the “Plan & map” permission. Items with no day yet go at the end.</div>` }] },
  { key: 'map', title: 'Map', pages: [
    { title: 'Map and location', body: `[[map 252]]
      <ol><li><b>Share my location</b>: choose for how long. Only you can start it, and you can stop at any time.</li><li><b>Add place</b>: mark a hotel or meeting point. Needs the “Plan & map” permission.</li><li><b>Marker</b>: tap for details or a map app.</li></ol>
      <div class="tip">You can see the map and other people without sharing. Your location stops updating when your phone is locked.</div>` }] },
  { key: 'members', title: 'Members and permissions', pages: [
    { title: 'Who can do what', body: `<table><tr><th>What</th><th>Who</th></tr><tr><td>Add, edit and delete what you paid for</td><td>Everyone</td></tr><tr><td>Record money you paid or received</td><td>Everyone</td></tr><tr><td>Add or edit others’ expenses, change rates</td><td>Owner, Expenses</td></tr><tr><td>Invite, remove, add managed members</td><td>Owner, Members</td></tr><tr><td>Edit the plan, add places to the map</td><td>Owner, Plan & map</td></tr><tr><td>Change trip name, dates and permissions, lock the trip</td><td>Owner</td></tr></table>
      <p>To give someone a permission, the owner goes to “Members”, taps their name and ticks a box.</p>[[perms 330]]` },
    { title: 'What you can do with a member', body: `<p>Tap a person in “Members”.</p><dl><dt>Nickname</dt><dd>Give them a name you’ll recognise. Only you see it.</dd><dt>Contact details</dt><dd>Open or copy their phone, WeChat and so on. “Download contacts” saves everyone’s at once.</dd><dt>Reviews</dt><dd>Give 1 to 5 stars and a comment. Your name isn’t shown.</dd><dt>Report</dt><dd>For bad behaviour in chat. When enough people report someone, they can’t post in the trip chat, and the reported messages are hidden. The owner sets how many. Your name isn’t shown.</dd></dl>
      <div class="tip">In a small trip, people may still guess who wrote a review or report. The system also keeps a record.</div>` }] },
  { key: 'history', title: 'History and offline use', pages: [
    { title: 'Who changed what', body: `<p>“History” in the trip lists everything added, edited or deleted, with the values before and after. No one can remove these records.</p>[[activity]]
      <ul><li>For one expense only, tap it and scroll to the bottom.</li><li>When someone leaves the trip, their past expenses stay.</li></ul>` },
    { title: 'It works without internet', body: `<p>On a plane or in the mountains, you can still add expenses and write messages.</p>[[offline]][[waiting]]
      <ul><li>They’re kept on your phone and marked “Waiting”.</li><li>Open Easy Travel when you’re back online and they’re sent automatically.</li><li>If you and someone else changed the same thing, you’re asked which one to keep.</li></ul>
      <div class="tip">Don’t clear your browser data before they’re sent. To open the app offline, you need to have opened it online before.</div>` }] },
  { key: 'push', title: 'Notifications', pages: [
    { title: 'Get notifications', body: `<h3>First, turn them on</h3><ul class="step"><li>On iPhone, add Easy Travel to the Home Screen and open it from there.</li><li>Go to “My profile” and find “Notifications”.</li><li>Press “Turn on for this device”, then “Allow”.</li></ul>
      <h3>Then choose what each trip sends</h3><p>In the trip, press the settings icon at the top right.</p>[[notify 340]]
      <ul><li>Chat too busy? Choose “Only when I’m mentioned or @everyone”.</li><li>You still see the yellow unread numbers when it’s off.</li><li>On a new phone, turn them on again.</li></ul>` }] },
  { key: 'me', title: 'My profile', pages: [
    { title: 'Make it yours', body: `<p>On the home page, tap your profile photo.</p>[[look 310]]
      <dl><dt>Photo, name</dt><dd>People in your trips see them.</dd><dt>Contact details</dt><dd>People in your trips see them. Leave them empty if you prefer.</dd><dt>Theme colour</dt><dd>8 colours, or choose your own.</dd></dl>
      <p>Language, time format and colour only affect you.</p>` },
    { title: 'Protect your account', body: `<p>These are all in “My profile”.</p>
      <dl><dt>Passkey</dt><dd>Sign in with your fingerprint or face, without a password.</dd><dt>Two-step verification</dt><dd>Signing in with a password also needs 6 digits from an authenticator app. Write down your backup codes and keep them safe.</dd><dt>Change password</dt><dd>This signs you out on your other devices.</dd><dt>Delete account</dt><dd>At the bottom. It can’t be undone. Your name and past expenses stay in your trips so other people’s totals stay right.</dd></dl>
      <div class="tip"><b>We suggest adding a passkey first.</b> You can still sign in with it if you forget your password.</div>` }] },
  { key: 'faq', title: 'Common questions', pages: [
    { title: 'Questions about expenses', body: `<div class="qa"><h3>Why does it say “Not included”?</h3><p>You weren’t ticked for that expense, so you pay nothing.</p><h3>Why is my share bigger than others’?</h3><p>Anyone you manage, such as a child, counts towards you.</p><h3>I made a mistake. Where’s “Edit”?</h3><p>You didn’t pay for that one. Ask the person who paid, or someone with the “Expenses” permission. If the trip is locked, ask the owner to unlock it first.</p><h3>Does “Paid” send any money?</h3><p>No, it only records it. You pay the person yourself.</p><h3>Why do some people pay 1 cent more?</h3><p>When an amount can’t be split evenly, the extra cents go to a few people so the total is right.</p><h3>I chose the wrong settlement currency.</h3><p>It can’t be changed. Please start a new trip.</p></div>` },
    { title: 'Other questions', body: `<div class="qa"><h3>How long are photos and messages kept?</h3><p>That’s set by whoever runs the site. You’ll find it at the bottom of “Trip settings”. You’re told before photos are deleted, and expenses are never deleted.</p><h3>Can people always see where I am?</h3><p>No. They see you only after you press “Share my location”, until the time is up or you stop. Your route isn’t saved.</p><h3>Will I lose anything on a new phone?</h3><p>No. Sign in with the same account. If your old phone shows anything marked “Waiting”, let it send first.</p><h3>What if I forget my password?</h3><p>Sign in with a passkey if you have one. If not, ask the person who runs Easy Travel to reset it.</p></div>` }] },
  ],
} satisfies Book as Book;
