# Security

This repo is plugin code only.

- No API keys
- No tokens
- No passwords
- No SSH hosts or private IPs
- No chat transcripts
- No session logs

Default paths use os.homedir(). Nothing is hardcoded to a username.

Open Skydive reads keys from DSH credential records or env.

zcode-bridge opens ZCode SQLite read-only.

ax-ssh never stores passwords — the real ssh process in the PTY handles auth.

If you find a secret, stop. Do not commit it. Open an issue.
