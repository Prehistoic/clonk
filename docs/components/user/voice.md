# user/voice

> Voice dictation on, in tap mode

[Back to the component catalog](../README.md)

## What it does

Sets voice.enabled to true and voice.mode to "tap" in ~/.claude/settings.json: press the dictation
key to start recording and again to stop and send, instead of holding it down.

## When to use it

Once per machine, if you want to dictate prompts. It needs a claude.ai login and a microphone.

## Trade-offs

Voice dictation requires a claude.ai account (not an API key alone) and a working microphone; on
macOS your terminal needs microphone permission. Audio is captured and transcribed by Claude Code,
not by clonk. A proxy that inspects TLS traffic can make it fail. A voice.mode you already set is
kept; run /voice hold to switch afterwards.

## Requires

Nothing beyond Claude Code itself.

## Included in presets

| Preset | Included |
|---|:---:|
| minimal | – |
| default | – |
| custom | – |

## What it changes in your project

- settings.json (merged: existing entries are kept)
