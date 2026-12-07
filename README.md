# Gear

Two browser-based 3D explorers, built in TypeScript and three.js from the public record. Live at
**[gear.rakshak.dev](https://gear.rakshak.dev)**: [F-35B](https://gear.rakshak.dev/f35b/) and
[drone](https://gear.rakshak.dev/drone/).

| F-35B viewer | Drone simulator |
| --- | --- |
| ![The F-35B on a runway with its sourced airframe data](docs/f35b.jpg) | ![The GX-4 drone drawn as an engineering sheet with live flight data](docs/drone.jpg) |

| Folder | What it is |
| --- | --- |
| [`f35b/`](f35b/) | An F-35B Lightning II viewer: exterior, F135 engine and lift system, afterburner plume, and the cockpit, with every figure tagged by source and grade. |
| [`drone/`](drone/) | A multirotor drone simulator drawn as an engineering sheet: a 6-DOF flight model with motors, battery, cascaded PID control, sensors, weather and injectable faults, so you can see why a drone crashes. |

## Accuracy

Every number in `f35b/src/spec/` carries a source id and a grade: **official** (manufacturer or
service), **analyst** (published expert estimate) or **approx** (fitted from public photographs).
Anything that is not public is shown as not public, never invented. No leaked or restricted
documents are used.

## Running

Each project is self-contained. Inside `drone/` or `f35b/`:

```bash
pnpm install
pnpm dev        # drone: http://localhost:5174, f35b: http://localhost:5175 (with --port)
pnpm test
pnpm build
```

## Deployment

`gear.rakshak.dev` is a static Cloudflare Worker (`wrangler.toml`). Cloudflare Workers Builds runs
`./scripts/cloudflare-build.sh`, which builds each explorer under its own path (`/f35b/`, `/drone/`),
adds the landing page from `site/` and writes `/version.json`; open pages offer a reload when a new
version is live.

## License

MIT, see [LICENSE](LICENSE).
