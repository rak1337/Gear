# Gear

Two browser-based 3D explorers built in TypeScript and three.js from the public record: an F-35B viewer and a drone simulator.

**Live:** [gear.rakshak.dev](https://gear.rakshak.dev), with the [F-35B viewer](https://gear.rakshak.dev/f35b/) and the [drone simulator](https://gear.rakshak.dev/drone/)

| F-35B viewer | Drone simulator |
| --- | --- |
| ![The F-35B on a runway with its sourced airframe data](docs/f35b.jpg) | ![The GX-4 drone drawn as an engineering sheet with live flight data](docs/drone.jpg) |

## Quick start

Open [gear.rakshak.dev](https://gear.rakshak.dev) in a browser. Nothing to install.

To run one locally:

```bash
cd drone        # or f35b
pnpm install
pnpm dev
```

## Features

| Folder | What it is |
| --- | --- |
| [`f35b/`](f35b/) | An F-35B Lightning II viewer: exterior, F135 engine and lift system, afterburner plume, and the cockpit, with every figure tagged by source and grade. |
| [`drone/`](drone/) | A multirotor drone simulator drawn as an engineering sheet: a 6-DOF flight model with motors, battery, cascaded PID control, sensors, weather and injectable faults, so you can see why a drone crashes. |

Both adapt to slower machines: quality steps down with the frame rate and climbs back when there is room.

## Usage

| Page | What you can do |
| --- | --- |
| [F-35B viewer](https://gear.rakshak.dev/f35b/) | Orbit the jet, run the F135 from idle to full afterburner, convert to hover mode (lift fan doors, swivel nozzle, roll posts) and peel back the skin. |
| [Engine lab](https://gear.rakshak.dev/f35b/lab) | The F135 and lift system on their own, with the numbers behind them. |
| [Blueprints](https://gear.rakshak.dev/f35b/blueprints) | Three-view drawings checked against the published dimensions. |
| [Drone simulator](https://gear.rakshak.dev/drone/) | Fly a 5 kg-class quadcopter, change weather, inject faults (motor loss, GPS dropout, battery sag) and read the test log. |

Each project's aims and limits are written up in [`f35b/BRIEF.md`](f35b/BRIEF.md) and [`drone/BRIEF.md`](drone/BRIEF.md).

## How it works

Each folder is a separate Vite + TypeScript + three.js app. The production build puts each one under its own path
(`/f35b/`, `/drone/`), adds the landing page from `site/` and writes `/version.json`.

## Accuracy

Every number in `f35b/src/spec/` carries a source id and a grade: **official** (manufacturer or service),
**analyst** (published expert estimate) or **approx** (fitted from public photographs). Anything that is not public
is shown as not public, never invented. No leaked or restricted documents are used.

## Development

Each project is self-contained. Inside `drone/` or `f35b/`:

```bash
pnpm install
pnpm dev        # drone: http://localhost:5174, f35b: http://localhost:5175 (with --port)
pnpm test
pnpm build
```

## Releases and deployment

- The version is in `package.json`; each release is described in [CHANGELOG.md](CHANGELOG.md).
- `gear.rakshak.dev` is a static Cloudflare Worker (`wrangler.toml`). Cloudflare Workers Builds deploys every push to
  `main` by running `./scripts/cloudflare-build.sh`.
- Open pages read `/version.json` and offer a reload when a new version is live.

## Contributing

Issues and pull requests are welcome. Run `pnpm test` and `pnpm build` in the project you changed before opening one.

## License

MIT, see [LICENSE](LICENSE).
