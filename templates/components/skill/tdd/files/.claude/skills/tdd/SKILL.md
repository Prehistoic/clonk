---
name: tdd
description: 'Implement behaviour test-first: failing test, minimal change, refactor. Use for new features and bug fixes.'
---

# Test-first implementation

1. Restate the behaviour as concrete test cases: inputs, expected outputs, edge cases and errors.
2. Write one failing test and run it. Confirm it fails for the right reason, not through a typo or
   a missing import.
3. Make the smallest change that passes. Do not add behaviour no test asks for.
4. Run the whole test suite, not only the new test.
5. Refactor with the tests green, re-running them after each step. Then run lint and type checks.
6. Repeat from step 2 for the next case.

For a bug, the first test reproduces it and must fail before the fix and pass after.
