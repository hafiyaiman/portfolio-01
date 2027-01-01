import { fork } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bestTime, drive, fitTo, STRETCHES } from '../components/game/physics/classDriver.mjs';
import { classFor, RIDES } from '../components/game/garage/carClass.ts';
import { formulaPoints, formulaTime, gripOf, pointsFor, powerOf } from '../components/game/physics/carPoints.ts';

/** Times every car and setup on three stretches of the climb, in the physics of the game.
 *  node --experimental-strip-types scripts/class-times.mjs            drives the recorded speeds once and only warns of what no longer fits
 *  node --experimental-strip-types scripts/class-times.mjs --record   finds the best speeds again and records them
 *  node --experimental-strip-types scripts/class-times.mjs --add      does that only for rides without a record, and keeps the others and FIT */
const FILE = fileURLToPath(new URL('../components/game/physics/classTimes.recorded.json', import.meta.url));
const PROCESSES = 8;
/** Points of the best ride, which set the scale. */
const BEST = 891;
const nameOf = ({ car, setup }) => `${car} ${setup}`;

if (process.send) {
  process.on('message', async ({ ride, stretch, profile }) => {
    const way = `${nameOf(ride)}, ${stretch.join(' to ')}`;
    let warning;
    try {
      let run = profile ? await drive(ride, stretch, profile) : await bestTime(ride, stretch);
      if (run.lost !== null && profile) {
        warning = `${way}: the recorded speeds no longer hold, ${run.late ? 'too slow' : 'lost'} at ${run.lost.toFixed(0)} m. Searched again`;
        run = await bestTime(ride, stretch);
      }
      process.send({ ...run, warning });
    } catch (error) { process.send({ warning, error: `${way}: ${error.message}` }); }
  });
} else await main(process.argv.includes('--record'), process.argv.includes('--add'));

/** Shares the jobs out over child processes, first those with much power for their grip: they need the most tries.
 *  Every job gets a result, which has an `error` when the job did not finish. `broken` names processes that failed with no job left. */
async function share(jobs) {
  const results = [], broken = [], hard = ({ ride }) => powerOf(ride) / gripOf(ride), waiting = [...jobs.keys()].sort((a, b) => hard(jobs[b]) - hard(jobs[a]));
  await Promise.all(Array.from({ length: Math.min(PROCESSES, jobs.length) }, () => new Promise(done => {
    const child = fork(fileURLToPath(import.meta.url), { execArgv: ['--experimental-strip-types', '--no-warnings'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    let at;
    const give = () => { at = waiting.shift(); if (at !== undefined) child.send(jobs[at]); else child.disconnect(); };
    const fail = why => {
      const text = `its process ended with ${why}`;
      if (at === undefined) broken.push(`All jobs done, but ${text}`);
      else results[at] = { error: `${nameOf(jobs[at].ride)}, ${jobs[at].stretch.join(' to ')}: ${text}` };
      done();
    };
    child.on('message', result => {
      results[at] = result;
      if (result.warning) console.log(result.warning);
      console.log(nameOf(jobs[at].ride).padEnd(13), jobs[at].stretch.join(' to ').padEnd(14), result.error ? 'not finished' : `${result.seconds.toFixed(1)} s`);
      give();
    });
    child.on('error', error => fail(error.message));
    // A process ended by a signal has no code.
    child.on('exit', (code, signal) => code === 0 ? done() : fail(signal ?? code));
    give();
  })));
  return { broken, results: jobs.map(({ ride, stretch }, i) => results[i] ?? { error: `${nameOf(ride)}, ${stretch.join(' to ')}: not driven, no process was left` }) };
}

async function main(record, add) {
  const recorded = record ? [] : JSON.parse(fs.readFileSync(FILE, 'utf8')), before = RIDES.map(ride => recorded.find(one => nameOf(one) === nameOf(ride)));
  const rides = RIDES.map((ride, r) => ({ ride, was: before[r] })).filter(({ was }) => !add || !was);
  const jobs = rides.flatMap(({ ride, was }) => STRETCHES.map((stretch, i) => ({ ride, stretch, profile: was?.profiles[i] })));
  const { results, broken } = await share(jobs), failed = results.filter(({ error }) => error);
  console.log(`${results.length - failed.length} of ${jobs.length} finished.`);
  for (const text of [...failed.map(({ error }) => error), ...broken]) console.log(text);
  if ((record || add) && failed.length + broken.length) {
    console.log('Nothing is recorded.');
    process.exitCode = 1;
    return;
  }
  const times = rides.map(({ ride, was }, r) => ({ ...ride, was, runs: results.slice(3 * r, 3 * r + 3) }));
  const found = times.map(({ car, setup, runs }) => ({ car, setup, seconds: runs.map(({ seconds }) => seconds), profiles: runs.map(({ profile }) => profile) }));
  if (record || add) {
    const lines = RIDES.map((ride, r) => found.find(one => nameOf(one) === nameOf(ride)) ?? before[r]);
    // One line for each profile.
    fs.writeFileSync(FILE, `[\n${lines.map(({ profiles, ...rest }) => `${JSON.stringify(rest).slice(0, -1)},"profiles":[\n${profiles.map(profile => JSON.stringify(profile)).join(',\n')}]}`).join(',\n')}\n]\n`);
  }
  if (record) {
    const fit = fitTo(found), scale = Math.min(...RIDES.map(ride => formulaTime(ride, fit))) * Math.sqrt(BEST / 1000);
    console.log('FIT for carPoints.ts:', { scale: Number(scale.toFixed(2)), ...fit });
    console.log('What follows still uses the FIT that is in carPoints.ts now:');
  }
  const total = seconds => seconds.reduce((a, b) => a + b);
  for (const { runs, was: old, ...ride } of times) {
    const say = text => console.log(`${nameOf(ride)}: ${text}`);
    if (runs.some(({ error }) => error)) { say('not compared, it did not finish every stretch'); continue; }
    const measured = total(runs.map(({ seconds }) => seconds)), formula = formulaTime(ride), off = formula / measured - 1, was = old && total(old.seconds);
    if (was && Math.abs(measured / was - 1) > 0.01) say(`${measured.toFixed(1)} s now, ${was.toFixed(1)} s in the record`);
    if (Math.abs(off) > 0.05) say(`the formula says ${formula.toFixed(1)} s and it takes ${measured.toFixed(1)} s, ${(off * 100).toFixed(1)}% off`);
    const own = classFor(formulaPoints(ride)), other = classFor(pointsFor(measured));
    if (own !== other) say(`class ${own} by the formula, ${other} by its time`);
  }
}
