import { strict as assert } from 'node:assert';
import test from 'node:test';
import { createJob, runAll } from '../src/in-steps.js';

// Every step takes ten milliseconds of a clock that only the work moves.
function countTo(last) {
  const clock = { time: 0 };
  const steps = [];
  const job = createJob((function* count() {
    for (let step = 1; step <= last; step += 1) {
      clock.time += 10;
      steps.push(step);
      yield;
    }
    return 'counted';
  }()), { now: () => clock.time });
  return { job, steps };
}

test('a job does as much as fits into the time it gets', async () => {
  const { job, steps } = countTo(5);
  job.run(25);
  assert.equal(steps.length, 3);
  job.run(1);
  assert.equal(steps.length, 4, 'and always at least one step');
  assert.equal(job.isOver, false);
  job.run(100);
  assert.equal(job.isOver, true);
  assert.equal(await job.done, 'counted');
  job.run(100);
  assert.equal(steps.length, 5);
});

test('a job waits for what it asked for, and can be hurried', async () => {
  let arrive;
  const log = [];
  const job = createJob((function* fetchAndBuild() {
    log.push('asked');
    yield new Promise((resolve) => { arrive = resolve; });
    log.push('built');
  }()));
  job.run(1000);
  job.run(1000);
  assert.deepEqual(log, ['asked']);
  const finished = job.finish();
  arrive();
  await finished;
  assert.deepEqual([log, job.isOver], [['asked', 'built'], true]);
});

test('a job that fails says so to whoever waits for it', async () => {
  const thrown = createJob((function* broken() { yield; throw new Error('no such model'); }()));
  await assert.rejects(thrown.finish(), /no such model/);
  const lost = createJob((function* offline() { yield Promise.reject(new Error('offline')); }()));
  await assert.rejects(lost.finish(), /offline/);
  assert.equal(lost.isOver, true);
  lost.run(10);
});

test('the same work can also be done at once', () => {
  assert.equal(runAll((function* sum() { yield; yield; return 3; }())), 3);
});
