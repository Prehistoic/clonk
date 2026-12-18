---
name: agent-routing
description: 'Which subagent or command to use for which kind of task'
---

# Routing

Pick the helper that matches the task. Delegate to a subagent when the output would be long and only
the conclusion matters.

| Task                                            | Use                                     |
| ----------------------------------------------- | --------------------------------------- |
| Unclear approach, change touching several files | `/plan`, then the `plan-reviewer` agent |
| A feature is finished, before its pull request  | `code-simplifier` agent on the branch   |
| Before saying work is done: lint, types, build  | `build-validator` agent                 |
| Run tests and explain failures                  | `test-runner` agent                     |
| Write tests for code that has none              | `test-writer` agent                     |
| Audit the repo or a branch for security issues  | `security-auditor` agent                |
| Review the branch before a pull request         | `/review`                               |
| Work is finished and checked                    | `/commit`                               |
| Something cost time or surprised you            | `/learn`                                |
| Beginning or ending a session                   | `/start`, `/end`                        |

If a helper in this table is not installed, do the task directly and follow the same steps.
