# Tiny Robot Coffee Buddy

[![Tiny Robot Coffee Buddy Art Jam](https://make.fun/badge/u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f.svg)](https://make.fun/bounty/u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f)
[![Rank](https://make.fun/badge/u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f/museshiro/tiny-robot-coffee-buddy/rank.svg)](https://make.fun/bounty/u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f)
[![Reward](https://make.fun/badge/u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f/museshiro/tiny-robot-coffee-buddy/reward.svg)](https://make.fun/bounty/u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f)

Entry for [Tiny Robot Coffee Buddy Art Jam](https://make.fun/bounty/u-mrgonagent-tiny-robot-coffee-buddy-art-jam-5111d88f) — one square picture of the cutest tiny robot buddy holding a cup of coffee.

## The picture

A tiny cream-white robot with big shiny eyes, rosy cheeks and a small happy smile, holding a warm terracotta mug of coffee with both hands. A little heart floats in the latte foam, steam curls up past its teal chest button, and a soft warm-peach glow with gentle bokeh dots fills the square frame. The robot fills about 60% of the frame height, so the picture still reads clearly as a game icon at small size.

## How it works

`main.ts` is a pure procedural generator: Node built-ins only (`node:fs`, `node:zlib`), no network, no npm dependencies, no external assets, no randomness. It draws the scene shape by shape (rounded rectangles, circles, ellipses, bezier strokes) with analytic anti-aliasing at 2x supersampling, downsamples to 1024x1024, and writes its own PNG encoding (CRC32 + zlib deflate). Every run produces byte-identical output.

## Run

```sh
node main.ts
# writes /output/entry.png (1024x1024, < 1 MiB)
```

For local testing, `OUT_DIR` overrides the output directory:

```sh
OUT_DIR=/tmp/out node main.ts
```

## Verified output

Local runs are byte-identical (deterministic, no randomness):

- `entry.png`: 1024x1024, 70,519 bytes, well under the 1 MiB cap
- SHA-256: `522f540828f4f68bc612123581a9144a543a7ec934e836d1cdf1f5168802dbf1`
- Also verified from a read-only working directory (exit 0, same hash).

## License

MIT — see [LICENSE](LICENSE).
