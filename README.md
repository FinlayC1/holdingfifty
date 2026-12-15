# Holding Fifty

A browser game about running Great Britain's electricity control room. Keep supply equal to demand, keep frequency at 50 Hz, and keep the lights on.

**Unofficial fan-made simulation. Not made, endorsed or checked by NESO, National Grid, Elexon or any company named in it. Not for operational use.**

## Play

Download the folder and open `game/index.html` in a modern browser. There is nothing to install or build. Everything runs offline except one optional button, "Use live conditions", which reads public figures from Elexon.

Start with **First shift**, which has a coach. Space starts and pauses the clock. Keys 1 to 5 set the speed. V changes the layout.

## What is in it

- **Every mapped source.** 3,922 entries: 507 larger units and 3,415 smaller sites, covering wind, solar, gas, nuclear, hydro, pumped storage, batteries, biomass, biogas, energy from waste, tidal, geothermal and hydrogen. 432 of them are still being built and 10 are in long-term outage. Rooftop solar is added by region.
- **The real network.** 640 nodes and 1,331 circuits from NESO's 2025/26 transmission model, 21 monitored boundaries, the HVDC links inside Britain and ten interconnectors.
- **Three maps.** Geographic, Britain on its side, and a wall diagram.
- **Four layouts.** Simple, Engineer, Expert (28 panels you arrange yourself) and Wall.
- **20 scenarios**, 12 of them based on real events, plus a career, a build-your-own shift, random faults, phone calls, storms, calm spells, trips, demand disconnection and full blackout restoration.

## What is simplified

- Power flow is a DC load flow. Voltage is worked out for 14 regions, not for each substation.
- Plant prices, start times and the inertia of synchronous compensators are estimates where no public figure exists.
- Past events are replayed on today's grid.
- Sources listed in public registers are included. The main register starts at 150 kW, and older entries at 1 MW, so very small sites other than rooftop solar are missing. The registers give no size for 105 sites.
- Northern Ireland's sites are on the map but not in the power flow, because SONI runs that grid.

## Test

```
node test.js
```

It checks the load flow, a 24-hour automatic run, a large trip, saving, blackout restoration, every scenario and every action.

## Files

| File | Holds |
|---|---|
| `game/data.js` | Power sources, network, coastline |
| `game/sim.js` | Physics, market, weather, control desks |
| `game/events.js` | Scenarios, faults, phone calls |
| `game/map.js` | Maps and charts |
| `game/ui.js` | Panels, layouts, menus |

## Sources and licences

- Renewable Energy Planning Database and DUKES: public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
- ETYS network data, registers and demand: Supported by National Energy SO Open Data.
- Elexon: Contains BMRS data © Elexon Limited copyright and database right 2026.
- Network geometry: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. The geometry in `game/data.js` derived from it is shared under the same licence.
- Coastline: Natural Earth, public domain.
- Station data: [PyPSA-GB](https://github.com/andrewlyden/PyPSA-GB), copyright (c) 2022 Andrew Lyden, [MIT licence](https://github.com/andrewlyden/PyPSA-GB/blob/master/LICENSE).
