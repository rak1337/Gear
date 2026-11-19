# Gear

Two browser-based 3D explorers, built in TypeScript and three.js from the public record.

| Folder | What it is |
| --- | --- |
| [`drone/`](drone/) | A multirotor drone simulator drawn as an engineering sheet: a 6-DOF flight model with motors, battery, cascaded PID control, sensors, weather and injectable faults, so you can see why a drone crashes. |
| [`f35b/`](f35b/) | An F-35B Lightning II viewer: exterior, F135 engine and lift system, afterburner plume, and the cockpit, with every figure tagged by source and grade. |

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

## License

MIT, see [LICENSE](LICENSE).
