import { fork } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bestTime, drive, fitTo, STRETCHES } from '../components/game/physics/classDriver.mjs';
import { classFor, formulaPoints, formulaTime, gripOf, pointsFor, powerOf, RIDES } from '../components/game/physics/carPoints.ts';

/** Times every car and setup on three stretches of the climb, in the physics of the game.
 *  node --experimental-strip-types scripts/class-times.mjs            drives the recorded speeds once and says what no longer fits
 *  node --experimental-strip-types scripts/class-times.mjs --record   finds the best speeds again and records them */
const FILE = fileURLToPath(new URL('../components/game/physics/classTimes.recorded.json', import.meta.url));
const PROCESSES = 8;
const nameOf = ({ car, setup }) => `${car} ${setup}`;

if (process.send) {
  process.on('message', async ({ ride, stretch, profile }) => {
    try {
      const run = profile ? await drive(ride, stretch, profile) : await bestTime(ride, stretch);
      process.send(run.lost ? { error: `${nameOf(ride)} is lost at ${run.lost.toFixed(0)} m, from ${stretch.join(' to ')}` } : run);
    } catch (error) { process.send({ error: error.message }); }
  });
} else await main(process.argv.includes('--record'));

/** Shares the jobs out over child processes, first those with much power for their grip: they need the most tries. */
function share(jobs) {
  const results = [], hard = ({ ride }) => powerOf(ride) / gripOf(ride), waiting = [...jobs.keys()].sort((a, b) => hard(jobs[b]) - hard(jobs[a]));
  return Promise.all(Array.from({ length: Math.min(PROCESSES, jobs.length) }, () => new Promise((done, fail) => {
    const child = fork(fileURLToPath(import.meta.url), { execArgv: ['--experimental-strip-types', '--no-warnings'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    let at;
    const give = () => { at = waiting.shift(); if (at !== undefined) child.send(jobs[at]); else child.disconnect(); };
    child.on('message', result => {
      results[at] = result;
      console.log(nameOf(jobs[at].ride).padEnd(13), jobs[at].stretch.join(' to ').padEnd(14), result.error ?? `${result.seconds.toFixed(1)} s`);
      give();
    });
    child.on('error', fail);
    child.on('exit', code => code ? fail(new Error(`A child process ended with ${code}`)) : done());
    give();
  }))).then(() => results);
}

async function main(record) {
  const recorded = record ? [] : JSON.parse(fs.readFileSync(FILE, 'utf8')), before = RIDES.map(ride => recorded.find(one => nameOf(one) === nameOf(ride)));
  const jobs = RIDES.flatMap((ride, r) => STRETCHES.map((stretch, i) => ({ ride, stretch, profile: before[r]?.profiles[i] })));
  const results = await share(jobs), failed = results.filter(({ error }) => error);
  if (failed.length) {
    console.error(`${failed.length} of ${jobs.length} did not finish:\n${failed.map(({ error }) => error).join('\n')}`);
    process.exitCode = 1;
    return;
  }
  console.log(`${results.length} of ${jobs.length} finished.`);
  const times = RIDES.map((ride, i) => ({ ...ride, seconds: results.slice(3 * i, 3 * i + 3).map(({ seconds }) => seconds), profiles: results.slice(3 * i, 3 * i + 3).map(({ profile }) => profile) }));
  if (record) {
    // One line for each profile.
    fs.writeFileSync(FILE, `[\n${times.map(({ profiles, ...rest }) => `${JSON.stringify(rest).slice(0, -1)},"profiles":[\n${profiles.map(profile => JSON.stringify(profile)).join(',\n')}]}`).join(',\n')}\n]\n`);
    console.log('Fitted for carPoints.ts:', fitTo(times));
  }
  const total = ({ seconds }) => seconds.reduce((a, b) => a + b);
  for (const [i, ride] of times.entries()) {
    const measured = total(ride), formula = formulaTime(ride), off = formula / measured - 1, was = before[i] && total(before[i]), say = text => console.log(`${nameOf(ride)}: ${text}`);
    if (was && Math.abs(measured / was - 1) > 0.01) say(`${measured.toFixed(1)} s now, ${was.toFixed(1)} s in the record`);
    if (Math.abs(off) > 0.05) say(`the formula says ${formula.toFixed(1)} s and it takes ${measured.toFixed(1)} s, ${(off * 100).toFixed(1)}% off`);
    const own = classFor(formulaPoints(ride)), other = classFor(pointsFor(measured));
    if (own !== other) say(`class ${own} by the formula, ${other} by its time`);
  }
}
