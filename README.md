# Holding Fifty

A browser game about running Great Britain's electricity control room. Order power stations up and down by screen or by telephone, keep frequency at 50 Hz, and keep the lights on.

**Unofficial simulation. Not made, endorsed or checked by NESO, National Grid, Elexon or any company named in it. Not for operational or training use.**

## Play

**[Play it in your browser](https://finlayc1.github.io/nesosimulator/)**, or download the folder and open `game/index.html`. There is nothing to install or build. Everything runs offline except one optional button, "Use live conditions", which reads public figures from Elexon.

Start with **First shift**, which has a coach. Space starts and pauses the clock. Keys 1 to 5 set the speed. V changes the layout. R answers the telephone, H puts a call on hold, and T jumps to the text box.

## Running the desk

Nothing balances itself. Demand moves, the market's plan is never quite right, and frequency drifts until you do something about it.

- **Send it from the screen.** The Dispatch screen shows what would cover the gap, cheapest first. Change the amount, leave a station out, and send. It is a request: nothing moves until the station accepts, and it can refuse. When it refuses, it rings and says why, and that limit then holds for the screens, the telephone, the optimiser and the plan until it is put right.
- **Or ring them.** "1 and 2 down to 350 and 3 off at nine." "No, 500 less from the station." "Sorry, yes, that was right." "What have you got spare?" Type it, or press the microphone and speak. They read it back and you confirm. Sometimes they mishear.
- **Some things need a voice.** Emergency instructions and cutting customers off cannot be done by text.
- **Move the cables.** Click one to see which way it is running, what is booked next and the prices at both ends. Set a level, a start and an end, and book it. Or ring the other side: "keep it at 1,390 until nine", "what time do we reach zero?" They quote a price, and you can haggle.
- **They can say no.** Units have minimum run times, broken parts and empty lakes. Neighbouring countries have their own shortages.
- **They ring you, too.** Stations, the fire service, the press, the weather forecaster. Ask them anything about it before you decide. Tell them to wait an hour, offer a figure in between, or change your mind before you hang up. What they tell you is true of the grid: a line with a fire under it stays dead, and a substation with a drone over it cannot be switched, until it is clear.
- **Ask anybody anything about their job.** A station can answer for every figure on its page. The owners of the lines can tell you what happens if one is lost, switch a reactor in, or stand a compensator down. A neighbour can tell you its frequency, its inertia, which reactors are off and why it cannot send more. Typing a message works the same way as talking.
- **Two assistants sit beside you.** They tell you when frequency is drifting. Ask for 300 up or down and they find it. In Settings you can let them act by themselves.
- **Pointers.** On the Simple layout only, a short hint says what is going wrong, never what to press. Turn it off in Settings.

Callers speak aloud in your browser's own voices; mute them on the call or in Settings. Phones ring, engage and answer with the tones of the country you are calling. Settings also has free conversation using Chrome's own language model, which runs on your computer (desktop Chrome 148 or newer), and a switch for the lighter calls and stories.

## Reasons to come back

- **A shift of the day**, three hours long and the same for everyone, with a result you can copy and a run to keep going.
- **Jobs on each shift**: test a line, return a circuit early, correct the clocks, plan a pickup.
- **Eight stories** that carry on from shift to shift, if you switch the lighter calls on.
- **Three goals** for each shift, and 35 awards.
- **A career.** Experience earns you a chance at promotion. An authorisation panel decides, over the telephone.
- **The morning paper**, which has its own view of how your night went.

## What is in it

- **The real wall.** Expert and Wall show the diagram from the Electricity National Control Centre, traced from a published photograph: 510 substations and 1,086 circuits, each following the route it takes on the real wall, in the real colours. Around it sit the panels the real wall carries, fed by the simulation. Click a panel to enlarge it, click a line or substation for its readings, and open "How to read the wall" for a key.
- **Every mapped source.** 3,922 entries: 507 larger units and 3,415 smaller sites, covering wind, solar, gas, nuclear, hydro, pumped storage, batteries, biomass, biogas, energy from waste, tidal, geothermal and hydrogen. 432 of them are still being built and 10 are in long-term outage. Below those, 2.17 million solar installations, 3,097 small wind turbines on farms and schools, and 246 small water turbines are placed on the local grid.
- **A page for every station.** Each unit on its own, what it is making and plans to make, what should be available over the next two days, its prices, which towns its power is reaching and along which lines, and who to ring. It opens from the map, the telephone, the tables and the dispatch screen.
- **A demand model in ten parts.** Homes, heating, cars, shops and offices, industry, public buildings, data centres, railways, farms and losses, placed at every substation. Television pickups, breakdowns, sudden cloud and power cuts change it where they happen.
- **Storage that behaves.** Pumped storage fills overnight and runs for the evening peak. Many batteries are tied up guarding frequency and cannot be dispatched.
- **The grids next door.** France, Germany, the Netherlands, Belgium, Denmark, Norway and Ireland each have their own demand, plant, weather, voltage and reserves. The Continent, the Nordic countries and Ireland each keep their own frequency and inertia. Reactors trip, strikes start, fog rolls in and cables are held back, and that changes the price, how much they can spare and how much they would give in an emergency. The Grids abroad page shows it all.
- **Inertia and system strength, region by region.** Every machine, compensator and factory motor counts, and what people are using matters. Lose a power station and the regions rock against each other before they settle. A short circuit drags voltage down for miles, and the older cables stumble.
- **Voltage you can work.** 281 reactors and capacitors, switched one at a time at the substations that have them. Lines make more as voltage rises and eat more as it falls, and a station that runs harder has less left to help.
- **Weather that moves.** Depressions, fronts, rain and cloud cross the map, and every wind farm makes what the wind at its own hub allows. Storms shut turbines down.
- **The real network.** 640 nodes and 1,331 circuits from NESO's 2025/26 transmission model, 21 monitored boundaries, the HVDC links inside Britain and ten interconnectors.
- **The local grid, down to the green box at the end of the road.** 4,205 real primary substations with their published peak demand and capacity, 27 million homes, about 342,000 small substations, and the 20 and 11 kV lines between them. Zoom in on the map to see 14,200 km of 132 kV and 32,700 km of 33 and 66 kV on their real routes, and click a primary to see what it carries. Local faults put homes off, more of them in a gale, and the local network companies can tell you about any of it.
- **Every town of about 20,000 people or more.** 562 places, on the Simple and Engineer maps and in a searchable list. Each shows its population, its demand now and for the next 24 hours, what is using it, and the stations and lines its power is coming through, traced on the live flows.
- **People to talk to.** More than 370 contacts: every station with a control room, the neighbouring system operators, the network companies and the desks in the room. Each has a few people who take turns on shift, with their own manner, hobbies and memory.
- **Real dispatch commands.** A console that sends bid-offer acceptances, MVAr and voltage instructions in the published EDL message format, with 35 typed commands. `HELP` lists them.
- **20 scenarios.** 13 replay a real date on the grid of that day, from July 1990 to November 2026: the stations open then, their metered or notified output, the demand, the cable flows, and the wind, sun and temperature of the day. There is also a career, a build-your-own shift, random faults, storms, calm spells, demand disconnection and full blackout restoration.
- **Four layouts.** Simple, Engineer, Expert (the wall above a desk of four monitors) and Wall.

## Where the historic grids come from

- From 2018 on, each station starts at its metered output (or notified level where metering is not published) and follows the schedule it really notified. National demand, embedded wind and solar, cable flows and prices are the published half-hourly figures. The starting mix is checked against the metered totals by the test suite.
- The July 1990 evening is an estimate. No unit-level record is public, so the fleet is the real one, placed in cost order, and sized to the fuel shares given in Parliament that year.
- 9 August 2019 was checked against the official report: with the response held that day, the same sequence of losses takes frequency to 48.8 Hz and disconnects one stage of demand. With today's holding it does not.

## What is simplified

- Power flow is a DC load flow. Voltage is solved at every substation with a faster method than a full AC study.
- A town's demand is worked out from its population, region, temperature, hour and what is known to be there. Yearly totals for each use come within one percentage point of DUKES. How each use is spread over the day, and over the map, is an estimate. Nobody publishes metered demand for each town.
- The neighbouring grids are one node each, with plant in price order. Over a simulated year their average prices come within about 10% of the published 2025 figures. Four substation demands missing from the published tables are estimated.
- Weather is a set of moving pressure systems and fronts, not a forecast model. Over a year it gives about the right temperature, rain, cloud and wind output.
- "Where its power comes from" uses proportional sharing, the usual way to trace power through a network. Electricity itself carries no label.
- Plant prices and start times are estimates where no public figure exists. The compensators and their inertia come from NESO's published tender results; whether every one of the newer sites is running yet is assumed. The inertia carried by each use of power is an estimate, fitted to the national average the game already used.
- The regions swing against each other as fourteen lumps, not as single machines. Inertia on the Continent and all voltages abroad are estimates, and so is what goes wrong there.
- Boundary limits on past dates are estimates, never set below the flow metered at the start.
- Everyone you speak to is invented, and every telephone number is from the ranges [Ofcom reserves for drama](https://www.ofcom.org.uk/phones-and-broadband/phone-numbers/numbers-for-drama), so none can ring a real person. The names of the desks are real.
- The network, voltage and planning desks are run by colleagues unless you take them. They never balance the system for you.
- Local schemes that trim wind and hydro behind thin 132 kV lines are treated alike. The real ones each have their own list.
- Station sizes are the most each unit had declared to the market by 15 December 2026, which for wind farms still being tested is less than the finished size.
- Conversations follow written rules, so some sentences will still miss. When one does, the person looks through everything that is going on for a true answer before giving up. An optional language model on your own computer can help further. It reads the same live facts, picks the answer that fits, or answers in that person's own words. Every figure it says is checked against the game, a sentence with an invented one is cut, and anything you ask to be done is read back to you before it happens. Here it has only been tested with a stand-in model. The microphone uses your browser's speech recognition, which may send sound to the browser's maker. A few labels on the photographed wall are not explained anywhere public, so those panels follow the most likely reading. The room camera is a drawing.
- Shetland and Greenlink boxes are not on the photograph. They are added in free space.
- Sources listed in public registers are included. The main register starts at 150 kW, and older entries at 1 MW. Smaller ones come from OpenStreetMap, which has most small wind turbines but not all. Where the map gives no size, it is worked out from the rotor or the maker, or taken as 11 kW. The registers give no size for 105 sites.
- Solar installations are the published number and size for each region. Which homes have them is an estimate, guided by 599,574 roofs that have been mapped one by one.
- Small substations are mapped almost completely in South Wales, the South West and the West Midlands. Elsewhere their number is worked out from homes and kilometres of line. Many 33 kV cables under towns are not mapped, so the map shows gaps there, and only about a third of primaries can be traced to the station that feeds them.
- Northern Ireland's sites and towns are on the map but not in the power flow, because SONI runs that grid.

## Test

```
node test.js
```

60 checks: the load flow, a 24-hour automatic run, a large trip, saving, blackout restoration, every scenario and action, the 2019 event, the metered starting mixes, opening and closing dates, voltage, towns, the wall against the network, dispatch message layout, every question you can ask in three different years, the telephone numbers, what typed speech means, orders by telephone, wrong read-backs, more than 1,100 plain questions, what a station refuses and for how long, 300 ways of giving and correcting an order, 75 ways of booking a cable, every question a caller might be asked, holding and hanging up, haggling, whether frequency drifts when left alone, every caller and story, and whether ringing people beats sitting still.

## Files

| File | Holds |
|---|---|
| `game/data.js` | Power sources, network, coastline |
| `game/eras.js` | Closed stations and the 13 historic dates |
| `game/towns.js` | Towns, their demand and their supply |
| `game/wall.js` | The wall diagram |
| `game/sim.js` | Physics, market, weather, control desks |
| `game/demand.js` | Who uses power, where and when |
| `game/strength.js` | Inertia, system strength, voltage dips, reactors and compensators |
| `game/local.js`, `game/localdata.js` | The local grid: primaries, small substations, rooftops, local faults |
| `game/lines132.js`, `game/lines33.js` | 132 and 33 kV routes, loaded when you zoom in |
| `game/abroad.js` | The neighbouring countries' grids |
| `game/dispatch.js` | Electronic orders, replies and refusals |
| `game/jobs.js` | Jobs to do during a shift |
| `game/events.js` | Scenarios, faults, phone calls |
| `game/comms.js` | Messages, dispatch format, command line |
| `game/people.js` | Manners, stories, recurring callers |
| `game/names.js` | Nearly 4,000 names by region |
| `game/talk.js` | Small talk, explanations, questions people ask you |
| `game/grasp.js` | Understands instructions: amounts, times, places, typing errors |
| `game/answers.js` | What each kind of contact does with an instruction |
| `game/orders.js` | Reads orders to stations: units, figures, corrections |
| `game/links.js` | Reads orders and questions about cables |
| `game/sense.js` | What callers know, and yes or no |
| `game/facts.js` | Answers questions from live figures |
| `game/ask.js` | More questions by who you ask, advice, follow-ups and courtesies |
| `game/know.js` | Everything going on, in sentences, for anybody and for the language model |
| `game/deep.js` | Inertia, voltage, faults, the local grid and other countries, on the telephone |
| `game/chatter.js` | Anything that is not about work |
| `game/guide.js` | What is moving and why, what to do next, advice on every alarm |
| `game/screens.js` | Extra wall screens and the substation busbar diagram |
| `game/mind.js` | Optional language model: what did you mean, and free chat |
| `game/phone.js` | Numbers, lines and conversations |
| `game/career.js` | Goals, shift of the day, awards, the paper |
| `game/map.js` | Maps, wall drawing and charts |
| `game/ui.js` | Panels, layouts, menus |
| `game/station.js` | The page for each station and the list of them |
| `game/weather.js` | Weather maps, fronts and wind farms |
| `game/usage.js` | The demand and dispatch screens |
| `game/room.js` | The wall panels, the desk, console, messages and towns |
| `game/handset.js` | The telephone on screen, tones, voices, microphone |

## Sources and licences

- Renewable Energy Planning Database and DUKES: public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
- Town populations: 2021 Census, [ONS](https://www.ons.gov.uk/) and [NISRA](https://www.nisra.gov.uk/), and mid-2020 settlement estimates, [National Records of Scotland](https://www.nrscotland.gov.uk/). Open Government Licence v3.0.
- ETYS network data, registers and demand: Supported by National Energy SO Open Data.
- Elexon: Contains BMRS data © Elexon Limited copyright and database right 2026.
- Dispatch messages: [EDL Message Interface Specification](https://neso.energy/document/33346/download). Spoken instructions: [Grid Code, Balancing Code 2](https://neso.energy/document/33881/download). Desks: [NESO's description of the control room](https://www.neso.energy/document/388821/download).
- Telephones: [NESO's Control Telephony standard](https://www.neso.energy/document/287256/download). Assistants acting at 0.15 Hz: [a NESO engineer's account](https://neso.energy/news/day-life-assistant-national-balancing-engineer). Fusion pulses: [The Register on JET](https://www.theregister.co.uk/2017/09/25/geeks_guide_jet/?page=2).
- Demand by use: [DUKES 2026, chapter 5](https://assets.publishing.service.gov.uk/media/6aba96e8997a4b2950ccf02c/DUKES_2026_Chapter_5.pdf). Television pickups: [NESO on the 2026 World Cup](https://www.neso.energy/news/neso-ready-record-electricity-demand-during-biggest-ever-fifa-world-cup).
- Telephone tones: [ITU-T E.180](https://www.itu.int/dms_pub/itu-t/opb/sp/T-SP-E.180-2010-PDF-E.pdf). Which orders go by screen and which by voice: [Grid Code, Balancing Code 2](https://neso.energy/document/34106/download).
- Prices next door: [SMARD](https://www.smard.de/page/en/topic-article/217400/219038), [RTE](https://assets.rte-france.com/prod/public/2026-02/Bilan-electrique-2025-principaux-resultats.pdf), [StackPath on Ireland](https://stackpath.ie/insights/why-irish-wholesale-electricity-expensive). Wind output: [WindEurope](https://www.rinnovabili.it/wp-content/uploads/2026/02/WindEurope-European-Stats-2025.pdf).
- Station notes: [Ffestiniog](https://www.engie.co.uk/pumped-hydro-storage-en/first-hydro-refurbishment/), [East Anglia THREE](https://www.offshorewind.biz/2026/12/15/first-power-from-east-anglia-three-reaches-uk-grid), [Dogger Bank B](https://www.sustainableconstruction-now.com/article/564545/british-consumer-goods-company-signs-10year-ppa-for-dogger-bank-b), [Sofia](https://sofiawindfarm.com/construction/), [Inch Cape](https://www.offshorewind.biz/2026/11/02/wind-turbine-installation-starts-at-inch-cape-site-offshore-scotland), [Dinorwig](https://www.newcivilengineer.com/latest/300m-first-phase-of-renewal-at-dinorwig-pumped-storage-plant-moves-forward-31-03-2026/), [Cruachan](https://www.drax.com/wp-content/uploads/2026/07/Drax-Half-Year-Results-RNS-30.07.2026.pdf), [nuclear closure dates](https://www.investegate.co.uk/announcement/rns/centrica--cna/further-life-extensions-for-nuclear-power-stations/9682685).
- 9 August 2019: [National Grid ESO technical report](https://www.ofgem.gov.uk/sites/default/files/docs/eso_technical_report_-_final.pdf).
- 1990 fuel shares: [Hansard, 13 November 1990](https://api.parliament.uk/historic-hansard/written-answers/1990/nov/13/electricity-generation).
- Network geometry, small substations, small generators and mapped roofs: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL, the same data [Open Infrastructure Map](https://openinframap.org/) draws. The data derived from it in `game/data.js`, `game/localdata.js`, `game/lines132.js` and `game/lines33.js` is shared under the same licence.
- Primary substations: Zhou, Essayeh and Morstyn, [Great Britain Primary Substation Datasets](https://zenodo.org/records/10866260), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), from the six network companies. Names are tidied, and each is tied to the nearest matching supply point.
- Solar installations: DESNZ, [Solar photovoltaics deployment](https://www.gov.uk/government/statistics/solar-photovoltaics-deployment), November 2026. Open Government Licence v3.0.
- Inertia: NESO, [Frequency Risk and Control Report 2025](https://www.neso.energy/document/360881/download) and its [supplement](https://www.neso.energy/document/379676/download). Compensators: NESO's stability tender results, phases [1](https://www.neso.energy/document/162081/download), [2](https://www.neso.energy/document/248466/download) and [3](https://www.neso.energy/document/356586/download).
- Abroad: [minimum inertia in the Nordic system](https://www.fingrid.fi/globalassets/dokumentit/fi/tiedotteet/2025---requirements-for-minimum-inertia-in-the-nordic-power-system.pdf), [Irish operating limits](https://www.sem-o.com/sites/semo/files/2026-08/Wk36_2026_Weekly_Operational_Constraints_Update.pdf), [North Sea Link's 1,100 MW limit](https://www.no2nuclearpower.org.uk/news/electricity-supplies-12-12-26/), [how Spain lost its voltage](https://www.powermag.com/anatomy-of-a-blackout-findings-from-the-spain-portugal-grid-collapse-final-report/).
- Coastline: Natural Earth, public domain.
- Station data: [PyPSA-GB](https://github.com/andrewlyden/PyPSA-GB), copyright (c) 2022 Andrew Lyden, [MIT licence](https://github.com/andrewlyden/PyPSA-GB/blob/master/LICENSE).
