# wylnn-games

Games for [Wylnn](https://wylnn.com). Each folder is an independent project, with its own dependencies, tests and
version. There is no shared workspace.

| Folder | Game |
| --- | --- |
| `alpenglow` | Snowboarding down ten runs in the Alps, in 3D (three.js) |
| `alpenski` | The skiing version of Alpenglow: freestyle in a snow park, in 3D (three.js). GPL-3.0-or-later, after a game by Max Lindberg |
| `crosswords` | Daily crosswords with a Word of the Day |
| `dawnhold` | A real-time strategy game (Skia) |
| `driftwood-dunes` | Eighteen holes of golf by the sea, in 3D (three.js) |
| `fall-line` | Downhill ski racing against the clock and your own ghost, in 3D (three.js) |
| `gorilla-vs-100-men` | One silverback against a hundred men in a jungle clearing, in 3D (three.js) |

```sh
cd alpenglow
npm install
npm run dev        # play it on a phone
npm test
npm run typecheck
npm run build      # the pack, in .wylnn/
npm run publish    # submit it for review
```
