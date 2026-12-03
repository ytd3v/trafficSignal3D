# Research notes

Facts used in the model, with where they came from. Gathered December 2026.

## NEMA TS2 cabinet (Louisiana DOTD TCS No. 155, Feb 2025, built to NEMA TS 2-2021)
- Ground-mount: 44–46" W × 67–77" H × 24–26" D; pole-mount: 30–36" W × 52–62" H × 16–18" D.
- Unpainted 0.125" 5052-H32 aluminum; top slopes to the back; two lifting eyes.
- Main door: piano hinge or ≥3 hinges, 3-point latch, No. 2 Corbin lock, doorstop per TS 2 §7.5.3, gasket, louvered intake with washable filter.
- Police door in the main door with its own lock. Police panel: SIGNAL on/off, EVENT FLASH (soft flash through load switches), MANUAL on/off + coiled push-button cord (≥5 ft), EMERGENCY auto/flash (flash via the two-circuit flasher).
- Technician panel (back of police panel): STOP TIMING, TEST (flash with controller running), CONTROLLER on/off, all guarded.
- ≥2 thermostatic fans ≥100 CFM each, thermostat with press-to-test; ≥2 LED lights that switch on with the door.
- Power supply minimums: 12 VDC 5.0 A, 24 VDC 2.0 A, 12 VAC 0.25 A; each output fused with an LED.
- AC power panel (lower right wall): SPD, RFI suppressor (≥50 A), solid-state relay to the load-switch bus, 50 A barrier block, 30 A main + 20 A aux + 20 A spare breakers, GFCI, neutral and ground buses, clear cover.
- Load bay: 16 positions (ground mount) / 12 (pole mount); Type 3 two-circuit flasher, 15 A/circuit; 8 / 6 flash transfer relays; 4 / 3 twelve-position field terminal strips; 2 facility BIUs. Sockets labeled LS1–LS16.
- Preempt/comm panel (upper left): 3 preempt relays + test switches, SYSTEM/FREE switch, 2 twisted-pair comm terminals.
- Detector panel (lower left): 32 loop + 8 ped channels; CALL/AUTO/TEST switches; surge protection per loop pair.
- Two 16-channel TS 2 detector racks, each with a BIU; Type B (no delay/extension) 4-channel loop cards.
- MMU2: 16 channels, LCD, program card, FYA support, Ethernet log upload; cabinet wired for all-red flash.

## ATC cabinet (Caltrans TEES Ch. 7 Rev 2.2; ITE ATC 5301 pages; Econolite ATCC datasheet 2024)
- ATC cabinets per ITS Cabinet Standard ATC 5301 v02.02. v01.02.17b published 9/25/2006; v02 published 2019 and recommended for all new deployments; v02.03 under development.
- Joint AASHTO/ITE/NEMA standard; 120 VAC or 48 VDC versions; purpose-built for LEDs; current monitoring of every output; assemblies replaceable while in flash; alternative to mercury relays.
- Model 352ATC: cage #3; Output Assembly (16-ch); 9 × HDSP 2202; 1 × CMU 2212; FOTA; 2 × Input Assembly (24-ch); 2 × FITA; ADU 2220; Aux I/O; Service Assembly; DC power supply; SB1/SB2, clean AC & DC bus assembly; managed AC power strip; PoE switch + PoE PSU; drawer shelf; 3 × SIU 2218.
- Output assembly front: CMU 2212, SIU 1, 8 HDSPs (Ch 1,2 … 15,16); breakers, covered AUTO/FLASH and STOP TIME switches, momentary 24 VDC bypass. 32-channel option adds SIU 3 and 8 more HDSPs.
- CMU 2212 ships with an extra red Datakey (LCK4000) in the drawer.
- FOTA: red plug + yellow/green plug per channel; field terminals, flash transfer relays, flash programming blocks all rear-facing; default blocks Ch 1–12 red, Ch 13–16 white; labels 1–8, A–D, P2/P4/P6/P8; HDFU outputs serve Ch 1–4, 5–8, 9–12, 13–16.
- Flash transfer relays: 8, hermetically sealed, nitrogen filled, 10 A @ 120 VAC contacts, 48 VDC coil, LED position indicator.
- Input assembly: 12 slots (Ch 1,2 … 23,24) + SIU (addresses 9, 10, optional 11); 4 covered test switches with LEDs.
- FITA: 24 inputs on 12 ten-pin plug-in blocks, surge suppressor per slot.
- Housing interior white; Model 2070 controller standard (ATC 5202) rescinded.
- Econolite: 8 HDSPs = 16 outputs; up to 32 outputs / 120 detector inputs; 2216 supply 1U, 175 W, PFC, −34 to +74 °C; service panel 20 A main, 15 A clean bus, 5 A HDFU, 15 A output, 15 A GFI, 40,000 V plug-in suppressor.

## Massachusetts / Boston
- MassDOT P-26-003 (March 2, 2026) adopts the 11th Edition MUTCD + MA Amendments (Jan 2026) for projects advertised after March 7, 2026.
- MassDOT E-16-001: Dec 2015 overhead signal structure standard drawings; standard steel mast arms galvanized; separate ornamental structures standard.
- MassDOT standard drawings: Type I or Type II signal cable only installed above 32 °F.
- Red + yellow together = exclusive pedestrian phase (historic MA practice); 2012 MassDOT amendments note its discontinuance as a standard; Boston's Traffic Rules (2025) still define it.
- Boston MPO memo (2015): MassDOT primarily uses exclusive pedestrian phasing.
- Boston BTD Signal Operations Design Policy (May 2023): FYA for protected+permissive lefts with an exclusive lane on new signals/upgrades; clearance intervals per the latest MUTCD + MassDOT guidance; min green 8 s through / 6 s turns; 3.5 ft/s design walking speed (3.0 ft/s near schools, seniors, parks, libraries, hospitals); LPI generally ≤ 6 s; NTOR where LPI; APS + countdown on all new/upgraded intersections.
- Boston BTD Actuated Controller Spec (July 2024): Linux ATC, TS2 Type 2 (Mode 6) and ATCC 5301 v02 platform; ≥3 Ethernet, ≥2 SDLC ports; FYA and flashing red arrow; 12 preempts, 12 priority; NTCIP 1201/1202 plus BTD UTCS.

## History
- Wikipedia: History of traffic lights, Traffic light, Traffic signal preemption (Knight 1868; Wire 1912; Cleveland Aug 1914 with Hoge's design; Salt Lake 1917 interconnection; Potts 1920; Morgan patent 1923; DC 1926 progressive; Denver 1952; Toronto 1967; LED 1989).
- Charles Adler Jr.: horn-actuated signal, Baltimore, Feb 21/22, 1928; ped push button 1929.
- Access Board appendix: NEMA TS 1 (1976), TS 2 (1992); Type 170 (California/New York), 2070 successor.
- GTT press release: 3M acquired the optical preemption developer in July 1968.
- Federal Register: 11th Edition MUTCD published Dec 19, 2023, effective Jan 18, 2024.

## Model-specific choices (not standards)
- Phase numbering: Φ2 EB thru, Φ6 WB thru, Φ4 NB (all moves), Φ8 SB (all moves), Φ1 WBL, Φ5 EBL (common NEMA convention; agencies vary). Φ3 and Φ7 are unused: Elm St is a two-lane road (one 12 ft lane each way with paved shoulders), so its left turns are permissive from the shared lane on the green ball and have no protected phase.
- Main St is a four-lane arterial (left-turn lane + through/right lane per approach) with protected/permissive FYA lefts.
- Channels 9 and 11 drive the Main St FYAs (10 and 12 are spares); real cabinets map FYA several ways.
- The legs differ on purpose: Main St west bends gently (R ≈ 190 m), Main St east is nearly straight but crosses a crest vertical curve (+5.5 m); Elm St south has a tighter bend (R ≈ 95 m), Elm St north dips through a sag curve (−3.2 m).
- Sun position: Massachusetts is at ~42° N, so the sun is always in the southern sky. Day = late morning in early fall (sun ≈ 38° high, compass bearing ≈165°, south-southeast); dusk = sunset in the west-southwest (bearing ≈245°). Shadows fall toward the north. (Earlier versions had the sun in the north-northwest, which is impossible at this latitude.)
- Street lighting is an approximation of cobra-head (roughly IES Type III) distributions: inverse-square falloff, a wide throw along the road and less light behind the pole. No shadows from street lights.
- Cars follow the Intelligent Driver Model (IDM) for car following, obey the signal states, place detector calls when they reach the loops, and Elm St left turns yield to oncoming traffic. They're illustrative traffic, not a calibrated simulation.
- Timing values are illustrative (yellow from the ITE kinematic formula with t = 1.0 s, a = 10 ft/s²).
