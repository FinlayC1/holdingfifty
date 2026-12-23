/* 2027: one shift a season or so through the year the engineers were worried about. In December 2026 it was reported that dozens of them had told NESO's board
   the grid might not be operable by the end of 2027 unless things changed: the forecasts, the software that sends instructions, and the number of people.
   Here you run those shifts, and what you do well earns the money to mend something. What is left unmended gets worse. The troubles are real kinds of trouble; the year itself is made up. No DOM. */
(function () {
'use strict';
const U = Sim.utc, { max, min, round } = Math, FIX = {
  link: ['A new link to the stations', 'Instructions get through. No more mornings on the telephone.'],
  fcst: ['Better forecasts', 'Wind, sun and demand come in half as far from what you were told.'],
  crew: ['More people in the room', 'Assistants trim the small stuff without being asked.'],
  lines: ['Finish the line work', 'The lines out of Scotland carry a quarter more.'],
  guard: ['More batteries on guard', 'They answer in a second, so a trip hurts less.'],
  volts: ['New voltage gear', 'Quiet nights stop running away upwards.'],
  gas: ['Keep two old gas stations', 'More to call on when it’s cold and still.']
};
/* [name, start, hours, what is going on, the weather and so on, what else happens] */
const YEAR = [
  ['January: cold and still', U(2027, 1, 19, 15), 5, 'Two degrees and hardly a breath of wind. The winter everyone was asked about.', { reg: 'blocked', regH: 72, Tm: 2, rate: .25 }, []],
  ['March: a gale and a half-built line', U(2027, 3, 11, 14), 5, 'All the wind you could want, on the wrong side of the roadworks.', { reg: 'zonal', wf: 1.15, Tm: 7, rate: .4 }, []],
  ['May: nobody home', U(2027, 5, 23, 4), 5, 'Sunday, half asleep, sun coming up on nobody. Light lines push the voltage up.', { reg: 'mixed', dm: .82, wf: .95, rate: .35 }, [{ t: 1.4, f: 'ic', a: ['NSL', 5, 1] }, { t: 3, f: 'tripBig', a: [8] }]],
  ['July: heat again', U(2027, 7, 14, 15), 5, 'Thirty-one in the shade. Gas stations wilt and the fans go on.', { reg: 'blocked', regH: 72, Tm: 25, rate: .35 }, [{ t: 1, f: 'derate', a: [.93, '^Gas CCGT', 'Gas stations losing output in the heat'] }]],
  ['August: four tenths of the sun', U(2027, 8, 2, 7, 30), 4, 'A real one: at ten o’clock the moon covers about 42% of the sun over London, more to the west. Solar goes, then comes back twice as fast as you’d like.', { reg: 'blocked', Tm: 19, rate: .3, eclipse: [U(2027, 8, 2, 10), 3480, .42] }, []],
  ['September: Monday morning', U(2027, 9, 20, 6), 5, 'The busiest pick-up of the week. If the link is going to go, it’ll go today.', { reg: 'mixed', Tm: 14, rate: .5 }, [{ t: 1.35, f: 'dem', a: [650, 70, 'Demand well above the forecast'] }, { t: 1.6, f: 'tripBig', a: [9] }], 'link'],
  ['November: grey for a week', U(2027, 11, 24, 14), 6, 'No wind, no sun, and it’s the same in Germany, so nobody has any to sell.', { reg: 'blocked', regH: 90, wf: .5, Tm: 3, rate: .4, fx: { FR: 45, NL: 60, BE: 60, DK: 50, NO: 25 } }, [{ t: 3, f: 'tripBig', a: [10] }]],
  ['December: operable', U(2027, 12, 16, 14), 6, 'The date on the report. Cold, dark, short of plant, and everything you didn’t mend.', { reg: 'blocked', regH: 72, Tm: 0, rate: .6 }, [{ t: 3.2, f: 'tripBig', a: [9] }], 'link']
];
const Y = Sim.y27 = { FIX, YEAR, ON: 50, WELL: 75, fresh: () => ({ k: 0, pts: 0, fix: {}, r: [] }), st: car => car.y27 ??= Y.fresh(), over: q => q.k >= YEAR.length,
  /* what hurts in shift k, given what has been mended */
  sore: (q, k = q.k) => Object.keys(FIX).filter(f => !q.fix[f] && (f != 'link' || k > 1) && (f != 'volts' || k == 2 || k > 3)),
  cfg(car) { const q = Y.st(car), k = min(q.k, YEAR.length - 1), [n, t, h, , c, ev, sure] = YEAR[k], F = q.fix, E = ev.map(e => ({ ...e })), d = new Date(t * 1e3).getUTCMonth();
    if (!F.link && (sure == 'link' || k == 4)) E.push({ t: sure ? 1.1 : 1.9, f: 'edlDown', a: [20 + 5 * k] }); if (!F.link && k > 4) E.push({ t: 3.4, f: 'obpDown', a: [40] });
    if (!F.volts && (k == 2 || k > 3)) E.push({ t: .05, f: 'banksOut', a: [k == 2 ? 14 : 6 + 2 * k, h] }); if (!F.fcst) { E.push({ t: .8, f: 'dem', a: [300 + 90 * k, 80, 'Demand well above the forecast'] }); if (k > 2) E.push({ t: 2.7, f: 'dem', a: [k % 2 ? 250 + 90 * k : -(250 + 90 * k), 80, k % 2 ? 'Demand above the forecast again' : 'Demand well below the forecast'] }); } if (!F.guard && k) E.push({ t: 2.1, f: 'tripBig', a: [8] }); if (!F.link && k == 7) E.push({ t: 4.4, f: 'edlDown', a: [35] }); if (!F.crew && k > 2) for (const [t, f] of [[1.3, 'testsync'], [2.4, 'defect'], [3.1, 'trader']]) E.push({ t, f: 'phone', a: [f] });
    return { ...JSON.parse(JSON.stringify(c)), id: 'y27', name: n, y: k, t, hours: h, seed: 27000 + k * 131, ferr: F.fcst ? .7 : 1.4 + .25 * k, miss: F.gas ? .5 : .75 + .16 * k, outages: (F.gas ? 0 : 4) + round((F.gas ? 1 : 2.4) * k), blim: F.lines ? { B4: 1.25, B6: 1.25 } : { B4: 1 - .05 * k, B6: 1 - .05 * k }, rs: F.guard ? { DC: { lo: 1900, hi: 1800 }, DM: { lo: 500, hi: 500 } } : { DC: { lo: 1000 - 50 * k, hi: 900 - 50 * k } }, team: F.crew ? 1 : 0, auto: { energy: 0 }, ev: E, goals: ['tight', d > 3 && d < 9 ? 'cheap' : 'lights', 'all'] }; },
  /* a shift is done: mark it, pay for it, and move on if it was good enough. Returns what was earned, or null if it counts for nothing */
  mark(car, c, score) { const q = Y.st(car); if (c.y !== q.k || Y.over(q)) return null; const best = max(q.r[q.k] || 0, score); q.r[q.k] = best; if (score < Y.ON) return 0; const won = score >= Y.WELL ? 2 : 1; q.k++; q.pts += won; return won; },
  mend(car, f) { const q = Y.st(car); if (!FIX[f] || q.fix[f] || q.pts < 1) return false; q.pts--; q.fix[f] = q.k || 1; return true; },
  end(q) { const a = Math.round(q.r.reduce((x, y) => x + y, 0) / YEAR.length), l = q.r.at(-1); return `${l >= Y.WELL ? 'It’s the end of 2027. The report said this couldn’t be done, and nobody outside noticed a thing.' : 'It’s the end of 2027 and the lights are on. It was closer than anybody will admit.'} ${a} out of 100 across the year, with ${Object.keys(q.fix).length} of ${Object.keys(FIX).length} things mended.`; } };
})();
