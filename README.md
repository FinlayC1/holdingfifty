# Holding Fifty

A browser game about running Great Britain's electricity control room. Keep supply equal to demand, keep frequency at 50 Hz, and keep the lights on.

**Unofficial simulation. Not made, endorsed or checked by NESO, National Grid, Elexon or any company named in it. Not for operational or training use.**

## Play

Download the folder and open `game/index.html` in a modern browser. There is nothing to install or build. Everything runs offline except one optional button, "Use live conditions", which reads public figures from Elexon.

Start with **First shift**, which has a coach. Space starts and pauses the clock. Keys 1 to 5 set the speed. V changes the layout.

## What is in it

- **The real wall.** Expert and Wall show the diagram from the Electricity National Control Centre, traced from a published photograph: 510 substations and 1,086 circuits, each following the route it takes on the real wall, in the real colours. Around it sit the panels the real wall carries, fed by the simulation. Click a panel to enlarge it, click a line or substation for its readings, and open "How to read the wall" for a key.
- **Every mapped source.** 3,922 entries: 507 larger units and 3,415 smaller sites, covering wind, solar, gas, nuclear, hydro, pumped storage, batteries, biomass, biogas, energy from waste, tidal, geothermal and hydrogen. 432 of them are still being built and 10 are in long-term outage. Rooftop solar is added by region.
- **The real network.** 640 nodes and 1,331 circuits from NESO's 2025/26 transmission model, 21 monitored boundaries, the HVDC links inside Britain and ten interconnectors.
- **Every town of about 20,000 people or more.** 562 places, on the Engineer map and in a searchable list. Each shows its population, its demand now and for the next 24 hours, what is using it, the substations that feed it, and the stations its power is coming from, traced through the live flows.
- **People to talk to.** Every station with a control room, the neighbouring system operators, the network companies and the desks in the room. Use ready-made requests or type in plain English. They answer, refuse, and get in touch by themselves.
- **Real dispatch commands.** A console that sends bid-offer acceptances, MVAr and voltage instructions in the published EDL message format, with 35 typed commands. `HELP` lists them.
- **20 scenarios.** 13 replay a real date on the grid of that day, from July 1990 to November 2026: the stations open then, their metered or notified output, the demand, the cable flows, and the wind, sun and temperature of the day. There is also a career, a build-your-own shift, random faults, storms, calm spells, demand disconnection and full blackout restoration.
- **Four layouts.** Simple, Engineer, Expert (the wall above a desk of four monitors) and Wall.

## Where the historic grids come from

- From 2018 on, each station starts at its metered output (or notified level where metering is not published) and follows the schedule it really notified. National demand, embedded wind and solar, cable flows and prices are the published half-hourly figures. The starting mix is checked against the metered totals by the test suite.
- The July 1990 evening is an estimate. No unit-level record is public, so the fleet is the real one, placed in cost order, and sized to the fuel shares given in Parliament that year.
- 9 August 2019 was checked against the official report: with the response held that day, the same sequence of losses takes frequency to 48.8 Hz and disconnects one stage of demand. With today's holding it does not.

## What is simplified

- Power flow is a DC load flow. Voltage is solved at every substation with a faster method than a full AC study.
- A town's demand is worked out from its population, region, temperature and hour. The split between homes, business, industry, heating and vehicles uses national statistics. Nobody publishes metered demand for each town.
- "Where its power comes from" uses proportional sharing, the usual way to trace power through a network. Electricity itself carries no label.
- Plant prices, start times and the inertia of synchronous compensators are estimates where no public figure exists.
- Boundary limits on past dates are estimates, never set below the flow metered at the start.
- The people you message are invented. The names of the desks are real. A few labels on the photographed wall are not explained anywhere public, so those panels follow the most likely reading. The room camera is a drawing.
- Shetland and Greenlink boxes are not on the photograph. They are added in free space.
- Sources listed in public registers are included. The main register starts at 150 kW, and older entries at 1 MW, so very small sites other than rooftop solar are missing. The registers give no size for 105 sites.
- Northern Ireland's sites and towns are on the map but not in the power flow, because SONI runs that grid.

## Test

```
node test.js
```

20 checks: the load flow, a 24-hour automatic run, a large trip, saving, blackout restoration, every scenario and action, the 2019 event, the metered starting mixes, opening and closing dates, voltage, towns, the wall against the network, dispatch message layout, and every question you can ask in three different years.

## Files

| File | Holds |
|---|---|
| `game/data.js` | Power sources, network, coastline |
| `game/eras.js` | Closed stations and the 13 historic dates |
| `game/towns.js` | Towns, their demand and their supply |
| `game/wall.js` | The wall diagram |
| `game/sim.js` | Physics, market, weather, control desks |
| `game/events.js` | Scenarios, faults, phone calls |
| `game/comms.js` | Messages, dispatch format, command line |
| `game/map.js` | Maps, wall drawing and charts |
| `game/ui.js` | Panels, layouts, menus |
| `game/room.js` | The wall panels, the desk, console, messages and towns |

## Sources and licences

- Renewable Energy Planning Database and DUKES: public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
- Town populations: 2021 Census, [ONS](https://www.ons.gov.uk/) and [NISRA](https://www.nisra.gov.uk/), and mid-2020 settlement estimates, [National Records of Scotland](https://www.nrscotland.gov.uk/). Open Government Licence v3.0.
- ETYS network data, registers and demand: Supported by National Energy SO Open Data.
- Elexon: Contains BMRS data © Elexon Limited copyright and database right 2026.
- Dispatch messages: [EDL Message Interface Specification](https://neso.energy/document/33346/download). Spoken instructions: [Grid Code, Balancing Code 2](https://neso.energy/document/33881/download). Desks: [NESO's description of the control room](https://www.neso.energy/document/388821/download).
- 9 August 2019: [National Grid ESO technical report](https://www.ofgem.gov.uk/sites/default/files/docs/eso_technical_report_-_final.pdf).
- 1990 fuel shares: [Hansard, 13 November 1990](https://api.parliament.uk/historic-hansard/written-answers/1990/nov/13/electricity-generation).
- Network geometry: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. The geometry in `game/data.js` derived from it is shared under the same licence.
- Coastline: Natural Earth, public domain.
- Station data: [PyPSA-GB](https://github.com/andrewlyden/PyPSA-GB), copyright (c) 2022 Andrew Lyden, [MIT licence](https://github.com/andrewlyden/PyPSA-GB/blob/master/LICENSE).
