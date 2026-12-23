# CLINIK

CLINIK books visits in a clinic. It is a small service with one page.

**Why:** it began as a coding exercise about booking rules. Today it is also a small example of an app on two frameworks: [KYCKR](https://github.com/d31ma/KYCKR) runs the server (TypeScript) and [KWYCKR](https://github.com/d31ma/KWYCKR) builds the page. The page uses [DuVay](https://github.com/d31ma/DUVAY) components.

## Rules

- The clinic is open from 09:00 to 17:00, every day.
- A visit is an initial consultation (90 minutes), a standard visit (60 minutes) or a check-in (30 minutes).
- A visit starts on the hour or half hour.
- A visit ends at closing time or before.
- Two visits do not overlap.
- A booking starts at least 2 hours from now.

All times are clock times of the clinic. The time zone, the hours and the notice time are in `server/application.json` (`clinic`). The zone is `America/Toronto`. The clock zone of the server computer has no effect.

The visits are kept in memory (SQLite). They are lost when the server stops.

## Install

You need:

- [Bun](https://bun.sh/) 1.4 or newer, and Node.js
- Three programs, built from the `develop` branch of their projects, because there is no release with these features yet:
  - `yckr`, the launcher, from [YCKR](https://github.com/d31ma/YCKR): `cargo build --release --locked -p yckr --bin yckr`
  - `kwyckr` from [KWYCKR](https://github.com/d31ma/KWYCKR): `cargo build --release --locked -p kwyckr-cli`
  - `kyckr` from [KYCKR](https://github.com/d31ma/KYCKR): `cargo build --release --locked -p kyckr-cli --bin kyckr --features shipped`

Put `yckr` on your `PATH`. Tell the scripts of this project where the other two files are:

```bash
export KWYCKR_PATH=/path/to/kwyckr KYCKR_PATH=/path/to/kyckr
```

```bash
bun install
```

## Use

```bash
bun run start
```

Open <http://127.0.0.1:8080>. Choose a visit type and a day, choose a free time, write your name and press **Book visit**.

The same actions are three routes. Example (use a day in the future):

```bash
curl -H 'content-type: application/json' -d '{"type":"standard","date":"2030-01-02","start":"10:00","patient":"Alex"}' http://127.0.0.1:8080/visits
```

| Route | Answer |
| --- | --- |
| `GET /visits?date=2030-01-02` | the booked visits of the day, with the patient names, and the time zone |
| `GET /free-times?type=standard&date=2030-01-02` | the free start times for this type |
| `POST /visits` | `201` and the booked visit |

The type is `initial-consultation`, `standard` or `check-in`. A booking that breaks a rule gets `422`. A time that is taken gets `409`. A body with a wrong shape gets `400`, and a body that is too large gets `413`.

There is no sign-in, so anyone who can reach the server can read the patient names. Do not use it for real patient data.

## Test

```bash
bun run test
```

This runs the unit tests of the page and the server. Then it starts the app and calls the three routes. The GitHub workflow runs the same command: it builds the three programs from fixed commits first. It runs for pull requests into `main`, or by hand.

The browser test needs Chromium once:

```bash
bunx playwright install chromium
```

```bash
bun run test:browser
```

## Project layout

| Path | Content |
| --- | --- |
| `server/` | controllers, services, models, errors and tests of the service |
| `client/` | the page, its components and its service |
| `tests/` | tests that use the running app |
| `vendor/duvay/`, `ui/` | the DuVay source and the copied `w-alert` component |
| `scripts/yckr.ts` | calls `yckr` with your local builds |
| `scripts/duvay.mjs` | builds the DuVay files in `client/shared/assets/duvay` (`bun run duvay`) |

## Contribute

See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) and [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE). DuVay has its own MIT licence in `vendor/duvay/LICENSE`.
