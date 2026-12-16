import type { PulseCard } from '@/types';

/** The outage log has been checked by hand up to here. Uptime is never claimed past it. */
export const LOG_CHECKED_THROUGH = '2026-12-16T12:00:00-05:00';

/**
 * Show-stopper: the live game would not start, or could not be played, for somebody.
 * Bug: serious, but the game still ran.
 * updatedAt is when the fix (or the update) went live.
 */
export const LOG: PulseCard[] = [
  {
    id: 'black-after-loading', status: 'red', title: 'Black screen after loading',
    note: 'The host’s publish step jammed and served some 3D models as empty files. Releases now check every live file before they count as live.',
    reach: 'Everyone', version: 'v0.58.526',
    reportedAt: '2026-12-13T15:34:17-05:00', updatedAt: '2026-12-13T16:51:00-05:00', confirmed: true,
    downFrom: '2026-12-13T14:46:00-05:00', downTo: '2026-12-13T16:51:00-05:00',
  },
  {
    id: 'ipad-black', status: 'red', title: 'Picture went dark, then black, on an iPad',
    note: 'The likely cause was the soft-shadow stage. New devices now start on medium quality, and the game rebuilds its picture if it goes dark.',
    reach: 'One tester’s iPad', version: 'v0.82.552',
    reportedAt: '2026-12-14T16:15:22-05:00', updatedAt: '2026-12-14T16:27:00-05:00', confirmed: false,
  },
  {
    id: 'iphone-flash', status: 'red', title: 'Constant black flashing on an iPhone 15',
    note: 'Unplayable from the menu on. The fix cleans up bad pixels before the glow effect can spread them across the screen.',
    reach: 'One tester’s iPhone', version: 'v0.21.348',
    reportedAt: '2026-12-08T14:06:07-05:00', updatedAt: '2026-12-08T16:17:00-05:00', confirmed: false,
  },
  {
    id: 'rotate-again', status: 'amber', title: 'Tilting to steer turned the screen, again',
    note: 'A controls change on Dec 13 removed the Dec 9 fix. The screen now holds still for the whole ride.',
    reach: 'iPhone', version: 'v0.77.547',
    reportedAt: '2026-12-14T12:09:08-05:00', updatedAt: '2026-12-14T12:15:00-05:00',
  },
  {
    id: 'inf8-walls', status: 'amber', title: 'Autoplay rider drove into the walls',
    note: 'A steering change in Infinite 8 took away the help the autoplay rider relied on.',
    reach: 'Infinite 8, autoplay only', version: 'v0.35.415', updatedAt: '2026-12-10T20:44:00-05:00',
  },
  {
    id: 'rotate', status: 'amber', title: 'Tilting to steer turned the screen',
    note: 'Leaning into a pass flipped the page sideways. Added full screen and a setting that holds the orientation.',
    reach: 'iPhone and iPad', version: 'v0.25.364',
    reportedAt: '2026-12-09T12:56:10-05:00', updatedAt: '2026-12-09T15:29:00-05:00',
  },
  {
    id: 'menu-flash', status: 'amber', title: 'Menus flashed on and off',
    note: 'The game could reload itself over and over just after a release. It now reloads once, for a newer build only.',
    reach: 'One tester’s iPhone', version: 'v0.18.338',
    reportedAt: '2026-12-07T23:51:18-05:00', updatedAt: '2026-12-08T02:01:00-05:00', confirmed: false,
  },
  {
    id: 'left-on-track', status: 'amber', title: 'Last bout’s bikes left on the track',
    note: 'Pressing JOUST twice while a bout loaded built two of them.',
    reach: 'Joust', version: 'v0.17.332', updatedAt: '2026-12-07T18:12:00-05:00',
  },

  { id: 'headlight', status: 'green', title: 'The rival’s headlight', note: 'You can see the rival coming on a small screen.', version: 'v0.89.560', updatedAt: '2026-12-15T19:57:35-05:00' },
  { id: 'cauldron', status: 'green', title: 'The Cauldron', note: 'A volcano to jump in Journey.', version: 'v0.88.558', updatedAt: '2026-12-15T03:21:00-05:00' },
  { id: 'deck', status: 'green', title: 'Steam Deck controller setup', note: 'Setup steps in the game and in the tester guide.', version: 'v0.87.557', updatedAt: '2026-12-14T17:49:00-05:00' },
  { id: 'rest', status: 'green', title: 'Rests when you look away', note: 'Out of focus the game goes silent, pauses and stops drawing.', version: 'v0.84.554', updatedAt: '2026-12-14T16:56:00-05:00' },
  { id: 'boost', status: 'green', title: 'Boost you can feel', note: 'The view punches wide and the world blurs past.', version: 'v0.83.553', updatedAt: '2026-12-14T16:35:00-05:00' },
  { id: 'training', status: 'green', title: 'Training, one control at a time', note: 'Learn every control with no rush.', version: 'v0.71.540', updatedAt: '2026-12-14T05:13:00-05:00' },
  { id: 'hangon', status: 'green', title: 'Hang on', note: 'Grip is now a stamina bar. Boosting drains it and crashes strain it.', version: 'v0.64.533', updatedAt: '2026-12-13T21:31:00-05:00' },
  { id: 'copperhead', status: 'green', title: 'New bike: the Copperhead', note: 'Built with one of the game’s testers.', version: 'v0.60.529', updatedAt: '2026-12-13T19:02:00-05:00' },
  { id: 'open-track', status: 'green', title: 'Open track and Tractor Beam Towers', note: 'Ride anywhere between the tilt wall and the outer barrier.', version: 'v0.58.526', updatedAt: '2026-12-13T16:51:00-05:00' },
  { id: 'physics', status: 'green', title: 'Physics decides, not grades', note: 'The timing grades became feedback only. The blow itself settles it.', version: 'v0.47.515', updatedAt: '2026-12-11T23:32:00-05:00' },
  { id: 'controls', status: 'green', title: 'Longer lists and new controls', note: 'More room to charge, with controller tuning to match.', version: 'v0.38.470', updatedAt: '2026-12-11T13:18:00-05:00' },
  { id: 'qa-build', status: 'green', title: 'Opened up to testers', note: 'Controllers, home-screen install and feedback from inside the game.', updatedAt: '2026-12-03T18:33:00-05:00' },
];
