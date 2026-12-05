# Starfall Survey

A small, complete, original space exploration game — an entry for the
make.fun bounty `best-space-exploration-game-20261204-1200`.

Pilot the survey ship **SV-9 Kestrel** across the Veridia Sector: fly to all
six planets, scan them, haul ore and data home, and mind your fuel and hull.
Dock at Meridian Station to refuel and repair. The asteroid belt is not kind.

## How to play

- **WASD / arrow keys** — thrust
- **E** — scan a planet (get close first)
- **Click a planet** — autopilot there; click empty space for a waypoint
- **P** — pause · **M** — mute · **R** — restart

Survey all 6 planets to win. Run out of fuel far from the station, or lose
your hull to the asteroids, and the mission is lost.

## Play it

Static files, no build step, no network requests:

```sh
python3 -m http.server 8080 --directory game
# open http://localhost:8080 in desktop Chrome
```

Or serve the whole repo the same way and open `game/index.html`.

## Hand-in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
into the output directory and writes `dossier.json` with make.fun's
`buildDossier` from `vendor/makefun-game.ts`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots are real renders of the game, captured in headless Chromium:
title, mid-flight autopilot, a scan in progress, and the victory screen.

Built fresh for this bounty. All art and sound are generated in code —
no copied assets, no external URLs.
