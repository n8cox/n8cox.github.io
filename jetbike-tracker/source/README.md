# JetBike Jousting build tracker

A modified [Pulse Board](https://github.com/n8cox/pulse-board). `npm install && npm run build` writes the page into the folder above.
Delete the old `../tracker-*` files first.

- New releases load by themselves from the public `n8cox/jetbike-play` commits.
- Add show-stoppers, bugs and highlights in `src/data/log.ts`.
- After checking the outage log by hand, move `LOG_CHECKED_THROUGH` forward. Uptime is never claimed past it.
