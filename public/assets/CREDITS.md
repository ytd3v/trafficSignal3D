# Asset credits

Every file in this folder is **CC0 (public domain)**. No attribution is required, but credit is given
here anyway. The files were downloaded on 2026-12-03 and re-encoded (resized, cropped, or
recompressed) for the web.

## Skies (Poly Haven, https://polyhaven.com)

| Use | Asset | Files |
| --- | --- | --- |
| Day | Kloofendal 38d Partly Cloudy (Pure Sky): Greg Zaal, sky edits by Jarod Guest | `sky/kloofendal_38d_partly_cloudy_puresky.hdr` (1k HDR), `…_sky.jpg` (upper part of the 8k tonemapped JPG) |
| Dusk | Kloppenheim 06 (Pure Sky) | `sky/kloppenheim_06_puresky.hdr`, `…_sky.jpg` |
| Night | Qwantani Night (Pure Sky) | `sky/qwantani_night_puresky.hdr`, `…_sky.jpg` |

## Textures

| Use | Asset | Source |
| --- | --- | --- |
| Road surface (2K) | Road013A | ambientCG |
| Older, crack-sealed asphalt sections | Asphalt026C | ambientCG |
| Sidewalk stains and grit (blended over the broom finish) | Concrete047A | ambientCG |
| Second lawn turf (2K) | Grass007 | ambientCG |
| Fallen leaves (lawns, gutters, sidewalks) | ScatteredLeaves007 (red), ScatteredLeaves001 (brown) | ambientCG |
| Manhole covers | ManholeCover001 | ambientCG |
| Catch-basin grates | Grate002 | ambientCG |
| Sidewalk concrete (control joints added in code) | Brushed Concrete 03 | Poly Haven |
| Forest floor (fallen leaves) | Forest Floor | Poly Haven |
| White pine bark | Pine Bark | Poly Haven |
| Maple/oak bark | Bark Brown 02 | Poly Haven |
| Fieldstone walls (shown until the rock models load) | Lichen Rock | Poly Haven |
| Lawn grass | Grass004 | ambientCG (https://ambientcg.com) |
| Granite curbs | Granite002A (color + normal only; the photo was polished) | ambientCG |
| Cabinet aluminum | Metal009 (brushed metal) | ambientCG |
| Pole powder coat (scratches, sheen) | PaintedMetal004 (normal + remapped roughness only) | ambientCG |

Each texture folder holds `diff.jpg` (color), `nor.jpg` (OpenGL normal map), and/or `rough.jpg` (roughness),
all from the 1k versions.

## Vegetation photo atlases (`vegetation/`)

Cut out of the texture sets of these Poly Haven models (diffuse + alpha merged into WebP), with each
piece's bounding box in `atlas.json`. The app recolors the leaves to fall colors at runtime.

| Atlas | From model |
| --- | --- |
| `leaves_round.webp` (heart-shaped leaves) | Shrub 03 |
| `leaves_long.webp` (elongated leaves) | Island Tree 02 |
| `fir_twigs.webp` | Fir Tree 01 |
| `fern_fronds.webp` | Fern 02 |
| `grass_clumps.webp` | Grass Medium 01 |

## 3D models (`models/`, Poly Haven)

Simplified with glTF-Transform (meshoptimizer) and repacked as `.glb` with 512 px textures:

| Model | Use |
| --- | --- |
| Rock Moss Set 01 and 02 | fieldstone walls (13 rock shapes, ~400 triangles each) |
| Tree Stump 01 | stumps in the woods |
| Dead Tree Trunk | fallen logs |
| Dry Branches Medium 01 | dead branches on the forest floor |
