---
name: refactor
description: 'Restructure code in small, behaviour-preserving steps with tests green. Use for cleanup and restructuring, not for new behaviour.'
---

# Behaviour-preserving refactoring

1. Define the goal and the scope: what structure should change and what must stay the same.
2. Check that tests cover the area. If not, write characterization tests that pin the current
   behaviour, including its quirks, and commit them first.
3. Run the tests and confirm they are green before touching the structure.
4. Make one small step (rename, extract, move, inline) and run the tests again. If they fail, undo
   the step rather than patching forward.
5. Commit each step on its own with a `refactor:` message.
6. Change no behaviour and no public interface in a refactoring commit. Put fixes and new features
   in separate commits.
7. Finish with the full suite, lint and type checks.

For read-only suggestions on a diff, use the code-simplifier agent, which does not edit files.
