# Binder

Binder works right on your computer, made just for schools. This one app brings together paperless-ngx - an open tool you can check out online - turning it into something smooth and ready to run on Macs without extra setup. Teachers snap pictures of work, students file their notes, both add labels to keep things sorted. Search finds what they need fast, pulling up papers, tasks, anything stored inside. There's no need for a separate machine handling requests behind the scenes. Setting up containers or tech layers? Not here.

- [Features](#features)
- [Installation](#installation)
- [Development](#development)
- [License](#license)
- [Acknowledgements](#acknowledgements)
- [Important Note](#important-note)

## Features

Slide files in place, or wave pages past a scanner - watch them land inside a library that remembers every word. Words wake up fast when you need them. Stuff piles up without clutter. A name tags each piece so finding takes seconds. Paper stops getting lost

- Automatic tagging, OCR, and full-text search powered by paperless-ngx
- One person, one login - keeps things clear when many share a room. Access changes based on who logs in, fitting how schools run day to day. Each student sees only what they should, nothing more, nothing less. Permissions shift quietly, without fuss, matching real classroom needs
- On your device alone it works - needing neither online access nor a remote server.
- A single click kicks off the .dmg install on macOS - works just fine on both Apple Silicon and Intel chips. The setup rolls smoothly without extra steps, fitting how people actually use their machines

## Installation

1. Grab the newest `.dmg` file from the [Releases](../../releases) section.
2. Start by opening the .dmg file. Move Binder to Applications - just drag it there. That setup step finishes quick.
3. Open Binder. When you start it for the very first time, everything - like the local database and background services - gets arranged on its own. The setup happens without any extra steps.

## Development

From time to time, updates appear here based on changes made to [paperless-ngx](https://github.com/paperless-ngx/paperless-ngx). Inside this version sits a folder named electron-app, slipped neatly into place. It takes what already exists - the server part built with Django, the interface shaped in Angular - and tucks both inside an Electron wrapper. The whole setup aims toward one goal: running smoothly on desktop machines without leaning on external servers. Each piece keeps its role. Nothing gets rewritten. Just repackaged, quietly. Ready when needed.

```bash
cd electron-app
npm install
npm run setup-python   # provisions a local Python venv with paperless-ngx's dependencies
npm run build-ui       # prepares the Angular interface found in src-ui
npm run dev            # starts the app in development mode
```

To build a distributable `.dmg`:

```bash
npm run dist
```

## License

Built using paperless-ngx, Binder runs under the GNU General Public License v3.0 (GPLv3) - details in [LICENSE](LICENSE). While it skips traditional paperwork, its rules are fully open through that license file. The project stays free thanks to GPLv3 backing every piece. Though rooted in digital filing, legal terms still apply just the same. Find everything spelled out where licenses go: [LICENSE](LICENSE).

Because of this, using Binder - anywhere from one classroom to a whole district - is allowed. Sharing it with others works too, so long as each copy passed around stays under the GPLv3 license. Changes can be made freely, but those altered versions must also stay open under the same terms. Anyone getting the app needs access to its source code. Full information lives inside the app under Settings, then About.

## Acknowledgements

Without the efforts behind [paperless-ngx](https://github.com/paperless-ngx/paperless-ngx), Binder wouldn't be here. Built from that foundation, it stands apart - no official link to the paperless-ngx group exists. You'll find the source project's original guide still available inside [docs/UPSTREAM_README.md](docs/UPSTREAM_README.md).

## Important Note

> Scanners often grab private files - things like school reports, identification cards, or personal details. What you see here? Data sits unencrypted, out in the open, right where it lands. Just like paperless-ngx before it, nothing hides under lock. Promises about safety? There aren't any. Risk stays yours alone. That machine running this thing? Guard it like keys to a house. Backups matter too - treat them serious. One slip could show everything. No shields built in. No layers between eyes and info. Think twice who touches that screen. Running it means accepting what might go wrong. The file stays bare unless you change how things work outside. Trust only what you control directly. Even then, watch closely.
