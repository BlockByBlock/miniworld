// Long work cut into short steps, so the page can show how far it is while it is being done.
// The work is a generator: every `yield` is a place to pause, and yielding a
// promise waits for it.
export function createJob(work, { now = () => performance.now(), onStep = null } = {}) {
  let waiting = null;
  let isOver = false;
  let settle;
  const done = new Promise((resolve, reject) => { settle = { resolve, reject }; });
  // Whoever needs the result asks for it, and hears then that it failed.
  done.catch(() => {});

  function end(outcome, value) {
    isOver = true;
    waiting = null;
    settle[outcome](value);
  }

  // Works for about this long, but always at least one step.
  function run(milliseconds) {
    const until = now() + milliseconds;
    while (!isOver && !waiting) {
      const from = now();
      let step;
      try {
        step = work.next();
      } catch (error) {
        end('reject', error);
        return;
      }
      onStep?.(now() - from, step.value);
      if (step.done) end('resolve', step.value);
      else if (typeof step.value?.then === 'function') {
        // Whatever arrives soon enough is still used in the same turn.
        waiting = step.value.then(() => {
          waiting = null;
          if (now() < until) run(until - now());
        }, (error) => end('reject', error));
      }
      if (now() >= until) return;
    }
  }

  return {
    done,
    run,
    get isOver() { return isOver; },
    // As fast as it goes, for someone who has to wait. The page still gets a turn
    // between steps to show how far it is.
    async finish() {
      while (!isOver) {
        run(40);
        await (waiting ?? new Promise((resolve) => { setTimeout(resolve); }));
      }
      return done;
    },
  };
}

// Does all of the work at once.
export function runAll(work) {
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}
