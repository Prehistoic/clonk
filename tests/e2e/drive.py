#!/usr/bin/env python3
"""Runs the built clonk CLI inside a pseudo-terminal and feeds it keystrokes.

Usage: drive.py <cli.js> <project-dir> <columns> <key>...   (keys: enter, ctrl-c, down, space)
Environment variables of this process are passed through to the CLI.
Prints one JSON object: {"raw": <everything the terminal showed>, "exit": <exit code>}.
Standard library only, so it runs anywhere python3 does.
"""
import fcntl
import json
import os
import pty
import select
import struct
import sys
import termios
import time

KEYS = {"enter": b"\r", "ctrl-c": b"\x03", "down": b"\x1b[B", "space": b" "}
QUIET = 0.7  # a prompt is "ready" once the terminal has been silent this long


def main() -> int:
    cli, project, columns, *keys = sys.argv[1:]
    pid, fd = pty.fork()
    if pid == 0:
        os.chdir(project)
        os.environ.setdefault("TERM", "xterm-256color")
        os.execvp("node", ["node", cli, "init"])

    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", 40, int(columns), 0, 0))
    chunks = []
    alive = True

    def drain(wait: float) -> None:
        nonlocal alive
        last = time.time()
        while time.time() - last < wait and alive:
            ready, _, _ = select.select([fd], [], [], 0.05)
            if not ready:
                continue
            try:
                data = os.read(fd, 65536)
            except OSError:
                alive = False
                return
            if not data:
                alive = False
                return
            chunks.append(data)
            last = time.time()

    drain(1.5)
    for key in keys:
        if not alive:
            break
        os.write(fd, KEYS[key])
        drain(QUIET)
    drain(QUIET)

    deadline = time.time() + 5
    exit_code = None
    while time.time() < deadline:
        done, status = os.waitpid(pid, os.WNOHANG)
        if done:
            exit_code = os.waitstatus_to_exitcode(status)
            break
        time.sleep(0.05)
    if exit_code is None:
        os.kill(pid, 9)
        os.waitpid(pid, 0)
        exit_code = -9

    print(json.dumps({"raw": b"".join(chunks).decode("utf8", "replace"), "exit": exit_code}))
    return 0


sys.exit(main())
