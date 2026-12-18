---
name: debug
description: 'Find a root cause before fixing: reproduce, isolate, hypothesise, verify. Use for failing tests or unexpected behaviour.'
---

# Finding a root cause

Do not change code to fix anything until step 1 succeeds.

1. Reproduce: get a reliable failing run (a test or a command) and record the exact error and the
   command. If it cannot be reproduced, say so and gather more information instead of guessing.
2. Isolate: shrink the failing case and narrow the location (bisect with `git bisect` or by
   disabling parts, read the stack trace, check recent changes).
3. Hypothesise: write down one or more candidate causes, each with what you would observe if it
   were true.
4. Verify: test each hypothesis with a targeted check (a log line, a focused test, a debugger).
   Reject the ones the evidence contradicts. Stop at the root cause, not the symptom.
5. Fix the root cause with the smallest change.
6. Add a regression test that fails without the fix and passes with it, then run the full suite,
   lint and type checks.

If the test-runner agent is installed, you may delegate running and summarising the tests to it.
