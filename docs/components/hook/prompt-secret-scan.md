# hook/prompt-secret-scan

> Blocks a prompt that contains an API key, token or private key

[Back to the component catalog](../README.md)

## What it does

Adds a UserPromptSubmit hook, `.claude/hooks/prompt-secret-scan.sh`, that reads each prompt
before it is sent and blocks it when it contains a credential. The message names the kind of
secret found, never the secret itself. The rules live in `.claude/hooks/_secrets.sh` as a list of
`name|regex` lines, so you can add your own. Built in: AWS access keys (`AKIA...`), GitHub tokens
(`ghp_`, `gho_`, `ghu_`, `ghs_`, `ghr_`), Anthropic keys (`sk-ant-`), Slack tokens (`xox...`),
private key blocks (`-----BEGIN ... PRIVATE KEY-----`) and quoted `api_key`, `secret`, `token` or
`password` assignments with a value of 20 characters or more.

## When to use it

When you paste logs, configs or snippets into prompts, which is easy to do with a real key still
in them.

## Trade-offs

It fails open: if the hook input is empty or malformed, the prompt goes through. It is a safety
net for accidents, not a security boundary, and blocking every prompt because of a parsing
problem would be worse than missing one secret. It matches patterns, so it has false positives
(a quoted 20-character `token` placeholder in an example, a documented sample key) and false
negatives (a key with no recognisable prefix, a secret split over several lines, an encoded or
obfuscated value, anything outside the prompt such as an attached file). Adjust the list in
`.claude/hooks/_secrets.sh` to taste. It is a plain bash script using only `sed`, `tr` and
`grep`.

## Requires

- `bash`

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | ✓ |
| custom | ✓ |

## What it changes in your project

- .claude/hooks/_secrets.sh (created)
- .claude/hooks/prompt-secret-scan.sh (created)
- .claude/settings.json (merged: existing entries are kept)
