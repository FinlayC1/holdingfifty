# The player counter

Shows whoever runs the game how many people are playing, how many played each day, and what they did: which shifts they started and finished, how far they got in the first one, what they decided, what they said afterwards, and any errors they hit.

It is one [Cloudflare Worker](https://developers.cloudflare.com/workers/) ([worker.js](worker.js)) and one small database. The free plan is enough. Until it is set up and its address is written into the game, the game sends nothing to anybody.

## What is kept

The day, the country, phone or computer, the site that sent them, and what was played. A visitor is counted once a day by a hash of their address and browser with a secret and the date. The address is never written down, and the next day the hash is different, so nobody can be followed from one day to the next. Everything is deleted after thirteen months.

Players can switch it off in Settings. It is off for anyone whose browser asks not to be tracked.

## Today's table

The same address holds a table for the shift of the day, which is the same shift for everyone. A score goes on it only when the player presses the button. They appear under a call sign the game picks, such as Copper 214, so there are no names and nothing anybody can type. It takes the browser's word for the score.

## Setting it up

You need a free Cloudflare account and Node. Run these from this folder:

```
npx wrangler login
npx wrangler d1 create holdingfifty
```

The second one prints a `database_id`. Put it in [wrangler.toml](wrangler.toml), then:

```
npx wrangler deploy
npx wrangler secret put ADMIN_KEY
npx wrangler secret put SALT
```

`ADMIN_KEY` is the password for the page: at least 12 characters. `SALT` is any long random text. `deploy` prints the address, something like `https://holdingfifty-counter.yourname.workers.dev`.

Last, put that address with `/e` on the end into `URL0` at the top of [game/count.js](../game/count.js), and publish the game.

## Looking at it

Open the address in a browser. It asks for a name and a password: any name, and your `ADMIN_KEY`.
