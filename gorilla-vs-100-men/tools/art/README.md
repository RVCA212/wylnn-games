# The art tools

They make everything in `assets`. Nobody needs them to play, to test or to build the game, only to change how it looks or sounds.

```sh
pip install bpy==5.3.1 numpy scipy scikit-image pillow fonttools brotli     # Python 3.13. bpy is Blender as a Python module
export WYLNN_ART=~/wylnn-art      # the sources, see below
export WYLNN_WORK=~/wylnn-work    # where the tools put what they need again later
```

`sounds.py` also needs `ffmpeg`. `icon.py` and the small picture in `letters.py` need pictures that `tools/shot.mjs` takes of the game first. Their commands are at the top of `icon.py`, and here:

```sh
node tools/shot.mjs gorilla $WYLNN_WORK/portrait_raw.png width=512,height=512,turn=-24,far=2.3,aim=2.2,high=2.0,fov=23,roar=1,dark=1,layers=16,pixels=1
```

| Tool | Takes | |
|---|---|---|
| `gorilla.py` | some minutes | `--keep-skin` leaves the pictures as they are and takes 10 seconds |
| `men.py kind 0` … `men.py kind 9`, then `men.py pack` | some minutes each | one kind of man each, so several can run at once |
| `moves.py` | seconds | |
| `jungle.py` | more than an hour | `jungle.py leaves` renders one card only, `--pack` only puts the cards together again |
| `pictures.py`, `letters.py`, `sounds.py`, `icon.py` | seconds | |

The others are parts of these: `human.py` reads the MakeHuman data, `gorilla_shape.py` and `gorilla_body.py` are the head and the body of the gorilla, `mesh_tools.py`, `blend.py` and `noise.py` help, and
`pack.py` writes the lists of numbers that `src/world/pack.ts` reads.

## The sources

All of them are CC0: free for everything, without a name. Here are the names anyway. Each goes into its own folder in `$WYLNN_ART`.

| Folder | What | From |
|---|---|---|
| `anny/wheel` | The body of MakeHuman, its shapes, bones and weights. Of the package only `anny/data/mpfb2` is used, which is CC0 | `pip download anny==0.6.2 --no-deps`, unpacked |
| `mh/system` | Skins, eyes, tongue, hair, clothes and shoes: the system assets of MakeHuman | files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip |
| `ph/models/<name>` | `anthurium_botany_01`, `bananas`, `calathea_orbifolia_01`, `fern_02`, `nettle_plant`, `pachira_aquatica_01`, as glTF with 1k pictures | polyhaven.com |
| `ph/tex/<name>` | `brown_mud_03`, `leafy_grass`, `bark_brown_02`, 2k, as `Diffuse.jpg`, `nor_gl.jpg`, `AO.jpg`, `Displacement.jpg`, `Rough.jpg` | polyhaven.com |
| `anim/ual1`, `anim/ual2` | Universal Animation Library 1 and 2, Standard, by Quaternius | opengameart.org/content/universal-animation-library and …/universal-animation-library-2 |
| `sfx/gorilla` | Gorilla Sounds. The roar is by J0ck0, the others are from mediacollege.com | opengameart.org/content/gorilla-sounds |
| `sfx/yelling` | Male Grunt/Yelling sounds | opengameart.org/content/male-gruntyelling-sounds |
| `sfx/un/independent_nu_ljudbank-hits_and_punches` | 37 hits/punches | opengameart.org/content/37-hitspunches |
| `sfx/un/qubodupPunch` | Punch, by qubodup | opengameart.org/content/punch |
| `sfx/un/wet_towel_on_floor` | 12 wet towel hitting/falling/punching floor sounds, by qubodup | opengameart.org/content/12-wet-towel-hittingfallingpunching-floor-sounds |
| `sfx/un/80-CC0-creature-SFX_0` | 80 CC0 creature SFX | opengameart.org/content/80-cc0-creature-sfx |
| `sfx/dl/crowd_shouting.ogg` | Crowd Shouting/Speaking Ambience | opengameart.org/content/crowd-shoutingspeaking-ambience |

The fonts are not CC0 but under the SIL Open Font License, whose text is in `tools/letters`: Anton and Barlow Condensed, from the npm packages `@fontsource/anton` and `@fontsource/barlow-condensed`, both 6.0.3, unpacked
as `fonts/fontsource-anton-6.0.3` and `fonts/fontsource-barlow-condensed-6.0.3`.
