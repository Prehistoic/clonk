# Testing

- A behaviour change comes with a test.
- Start a bug fix with a failing regression test.
- Keep tests deterministic and isolated: no network, clock or shared state.
- Prefer unit tests; use integration tests only at real boundaries.
- Run the full suite and say honestly if anything fails.
- Never weaken or delete a test to get green.
