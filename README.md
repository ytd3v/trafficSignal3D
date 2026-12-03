# Traffic Signal 3D

**Live:** https://ytraiba.github.io/trafficSignal3D/ (deployed to GitHub Pages on every push to `main`)

An interactive 3D model of a Massachusetts-style signalized intersection (Main St & Elm St) built with
[Three.js](https://threejs.org). A step-by-step guide walks through the traffic control system, from the
street into the cabinet (Back / Next, or jump around with Contents). You can also click any highlighted part
to fly to it and read what it is, how it works, what Massachusetts does, and which standard governs it. Click
the controller cabinet and its doors open. Switch between a **NEMA TS2** cabinet and an **ATC (ATC 5301)** cabinet.

**Setting.** A New England crossroads cut through woods in early fall. **Main St** is a four-lane arterial with
left-turn lanes and flashing-yellow-arrow heads; **Elm St** is a two-lane road. Each leg has its own geometry:
gentle and tight horizontal bends, a crest curve on Main St east and a sag curve on Elm St north. Around the
corners are mown park lawns, fieldstone walls, and a forest edge of young maples, birches and shrubs that
thickens into maples, oaks, birches and white pines (wind-blown, with sun shining through the leaves). Wood
utility poles carry wires and cobra-head street lights that light the roads realistically at night. Pavement
shows wheel-path polish, oil drips, crack sealant, and worn paint.

**Traffic.** Sedans, SUVs, hatchbacks and pickups (sculpted bodies, wheel arches, Massachusetts plates)
drive the approaches. They follow each other with the Intelligent Driver Model, stop for red and yellow,
call the controller when they reach the loops, and Elm St left turns wait for a gap in oncoming traffic.
Headlights and tail/brake lights come on at night.

**Interface.** The UI borrows its look from the subject instead of a generic app kit: a green guide sign for the
title, a signal-cabinet faceplate with square keys and amber LED indicators for the controls, a field-manual page
with a yellow warning-sign header for the guide (Massachusetts notes on green guide signs, live status on a green
LCD), a controller front panel with red/amber/green phase lamps, and a variable-message sign for hints. DIN
(macOS) / Bahnschrift (Windows) set the signage text; no web fonts are downloaded.

**Visual style.** The signal system is the hero: dark poles, full-color equipment, and live lamps. Signal heads,
the cabinet, and the detectors are drawn about 1.3–1.7× real size so they're easy to see. Turn that off
under **View → Enlarge equipment** for true scale. Only the main system components are clickable.

## Run it

```bash
npm install
npm run dev        # http://localhost:5185
npm run build      # static site in dist/ (deploy anywhere: GitHub Pages, Netlify, Cloudflare Pages)
```

## What's in the model

| Area | Components |
| --- | --- |
| Signals | 3-section through heads (overhead + pole-mounted second face), 4-section flashing-yellow-arrow heads, backplates with retroreflective borders, visors |
| Pedestrians | 16" countdown heads (live), APS push buttons (pedestal and pole-mounted) with R10-3e-style signs, curb ramps with detectable warnings |
| Detection | Stop-bar loops (6×6 and 6×40 quadrupole), advance loops, video detection cameras, advance radar, optical preemption detectors |
| Structures | Galvanized mast arms on foundations, luminaires, street name signs, FYA signs, pull boxes, service/meter pedestal |
| NEMA TS2 cabinet | Controller, MMU2 (live LEDs + LCD), cabinet power supply, 2 detector racks (BIU, loop cards, video card, preempt card, radar card), comms, drawer, 16 load switches (live LEDs), Type 3 flasher, 8 flash transfer relays, T&F BIUs, field terminals, detector panel, power panel, preempt panel, police panel, technician panel, fans/thermostat, GPS |
| ATC cabinet | ATC 5201 controller, ADU 2220, 2 input assemblies (SIU 9/10, sensor units, EVP), output assembly (CMU 2212 + Datakey, SIU 1, 8 HDSP 2202 with live LEDs), power supply 2216, PoE switch, service assembly + HDFU, rear-facing FOTA (flash transfer relays, flash programming blocks) and 2 FITAs |

The **signal controller panel** runs a teaching-grade NEMA dual-ring, 8-phase actuated controller:
barrier logic, dual entry, skipped left turns, rest-in-green on Main St, concurrent or **exclusive (MA-style)**
pedestrian phasing, WALK/flashing DON'T WALK with countdowns, flashing yellow arrows driven by the opposing
through phase, and a malfunction monitor that trips on conflicts, red fails, and short yellows, then latches
the cabinet into flash until reset. Everything in the 3D scene (lamps, load-switch LEDs, MMU LEDs, detector LEDs,
controller LCD) follows it.

## Code map

```
src/
  app/        Stage (renderer, sky, lights, post-processing), CameraRig, App (picking, selection), tour, registry
  world/      layout constants, Ground, Roads (bends, crest/sag), Nature (terrain, forest, grass, walls), Utilities (poles, wires, street lights), Cars, Traffic (IDM), MastArm, SignalHeads, Devices, Intersection (assembly)
  materials/  procedural textures, material library, streetLights (shader street lighting), natureShaders (wind, translucency, terrain blend)
  world/cabinet/  Housing (doors, fans, light), CabinetTS2, CabinetATC, equipment parts, LCD text
  sim/        SignalSim: controller + MMU/CMU + flasher
  content/    components.ts (fact sheets), history.ts (timeline, MA notes, sources)
  ui/         UI.ts (top bar, guide card with Back/Next + contents, controller panel, zoom buttons, history)
```

Most geometry is procedural (generated in code). Surfaces use **CC0 photo-scanned textures** (asphalt,
broom-finished concrete, granite curbs, lawn, forest floor, bark, brushed aluminum, pole paint) and **CC0 HDRI
skies** for day, dusk and night. Leaves, pine boughs, ferns and grass are built from **photographed leaves,
twigs, fronds and grass clumps** cut out of Poly Haven plant models and recolored to fall colors, and the stone
walls, stumps, logs and branches are **photo-scanned 3D models** simplified for the web. All from Poly Haven and
ambientCG; they live in `public/assets/` (credits in `public/assets/CREDITS.md`, about 18 MB in total).
The ground uses custom surface shaders (`materials/ground.ts`): anti-tiling sampling so photo textures
never show a repeat grid, and layers that real streets have. Roads get older crack-sealed sections, polished
wheel paths, utility-cut patches with tar seams, sand and leaves along the gutters, and cast-iron manhole
covers and catch-basin grates. Sidewalk panels each cure to their own shade, with stains, grit and saw-cut
joints. Lawns mix two turfs, with dry spots, drifts of fallen leaves, and leaf litter under the trees.
The full Poly Haven tree models (2 to 17 million triangles each) are far too heavy to instance hundreds of
times in a browser, which is why the trees use photo-leaf cards on lightweight crowns instead.
The scene first appears with procedural textures and an analytic sky, then swaps the photos in, so it still works
if the asset files are missing. Each HDRI is rotated so its photographed sun lines up with the shadow-casting
light, and the sun is clamped out of the image-based lighting so it isn't counted twice.
Units are meters. The scene is built in a "canonical" corner/approach frame and rotated into place.

## Roadmap to "GTA-style" realism

The model is now at a clean, stylized-realistic stage. Getting to GTA V/VI-level realism is mostly an
**asset** problem, not a code problem. Each step below is independent:

1. **Photo-scanned materials.** Done for the ground, curbs, bark, walls, cabinet aluminum and pole paint
   (`materials/photo.ts`), and the vegetation (`textures.ts` → `redrawVegetation`). Next candidates: the
   galvanized metals and the cabinet interior.
2. **HDRI sky.** Done: CC0 pure-sky HDRIs for day, dusk and night (`app/Stage.ts`).
3. **Hero models.** Model the signal head, ped head, APS, and cabinet in Blender (bevels, screws, decals),
   export them as `.glb`, and load them in place of the procedural builders. The registry and the
   simulation don't change.
4. **People.** Pedestrians who push the button and cross on WALK (cars are in: they stop at the stop bar,
   trip the loops, and go on green).
5. **Effects.** Ambient occlusion (GTAO), wet-road reflections, rain and snow, and an APS audio locator tone.
6. **Performance.** Already done: the closed cabinet skips its interior, utility poles are merged, the far
   forest is chunked and casts no shadows, and the renderer lowers its resolution automatically on slow
   machines. Next: instance repeated cabinet parts (load switches, terminals).

## Facts and sources

See [docs/research-notes.md](docs/research-notes.md). In the app, the History button lists the sources.
Where a number comes from one agency's spec (for example Louisiana DOTD's TS2 cabinet spec or Caltrans
TEES Chapter 7) rather than a national standard, the fact sheet says so.
