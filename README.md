## [Pertermann.de](https://pertermann.de)

[![Next.js Deploy](https://github.com/PrtmPhlp/pertermann.de/actions/workflows/deploy.js.yml/badge.svg)](https://github.com/PrtmPhlp/pertermann.de/actions/workflows/deploy.js.yml)
[![Build and Push Docker image](https://github.com/PrtmPhlp/pertermann.de/actions/workflows/docker-deploy.yml/badge.svg)](https://github.com/PrtmPhlp/pertermann.de/actions/workflows/docker-deploy.yml)
[![Delete old Packages](https://github.com/PrtmPhlp/pertermann.de/actions/workflows/delete-packages.yml/badge.svg)](https://github.com/PrtmPhlp/pertermann.de/actions/workflows/delete-packages.yml)

Minimal design, quirky interactions 💫.

![Pertermann.de Website](https://github.com/user-attachments/assets/c2d6e923-9c97-4809-9f02-4b3624442ee0)

The MIT License is included in the `LICENSE` file in this repository.

## Acknowledgement

This project includes code from Cristian Crețu which is licensed under the MIT License.

## Resume links, tracking and SSH

The resume is private. It can be reached with the shared password on `/resume`
or through personal links, which need no password and record what happens.

```bash
bun run resume links add "Company name"   # prints web, pdf, curl and ssh forms
bun run resume links                      # list
bun run resume links revoke <code|label>
bun run resume stats                      # one line per link
bun run resume stats <code|label>         # every event of one link
```

| How                                  | What                                                |
| ------------------------------------ | --------------------------------------------------- |
| `https://pertermann.de/r/<code>`     | resume in the browser                               |
| `https://pertermann.de/r/<code>/pdf` | PDF export                                          |
| `curl -L pertermann.de`              | business card as text                               |
| `curl -L pertermann.de/r/<code>`     | resume as text                                      |
| `ssh ssh.pertermann.de`              | business card, scrollable; `r` asks for a code      |
| `ssh <code>@ssh.pertermann.de`       | resume in a pager (`pdf` as command writes the PDF) |
| `ssh ssh.pertermann.de stats`        | owner commands, same as `bun run resume …`          |

There is no admin page. Owner commands only run for SSH keys listed in
`RESUME_OWNER_KEYS` or `<data dir>/owner_keys`; everyone else is a guest who can
only see the card and, with a code, the resume. The SSH service has no shell, no
file transfer and no forwarding.

Recorded per link in `<data dir>/events.jsonl`: page loads, confirmed opens (the
browser ran the page, which link-preview bots do not), visible reading time,
how far and to which section the reader got, PDF exports and prints, and curl
and SSH access. Addresses are stored only as a salted hash.

Local development: `bun run dev` for the site, `bun run ssh` for the SSH
service on port 2222 (`ssh -p 2222 localhost`). Data goes to `./.data`.
