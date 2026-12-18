# Security Policy

## Reporting a vulnerability

Please **do not** open a public issue for security problems.

- Use GitHub's private reporting: **Security → Report a vulnerability** on this repository.
- Include what you found, how to reproduce it, and which version or commit you tested.
- You can expect an acknowledgement within a few days. Fixes land on `main`.

## Supported versions

Only the latest commit on `main` is supported.

## Running a server safely

- **First open `http://localhost:5177` on the server PC and claim the administrator** before enabling a tunnel or reverse proxy.
- **Auto-update trusts `origin/main`.** `npm run server` and `npm run share` pull and install whatever is pushed there. Only run them on a clone of a repository you trust, and set `AUTO_UPDATE=0` to turn it off.
- For a permanent public domain, set `PUBLIC_ORIGIN` and `TRUST_PROXY=1`.
- Keep `data/` (accounts, passkeys, leaderboards) out of Git and backed up. It is already in `.gitignore`.
- Never commit `.env` files or API keys.
