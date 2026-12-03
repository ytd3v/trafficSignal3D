// Fact sheets for every clickable component.
// Each entry is keyed by component *type*; the 3D model can contain several
// instances of one type (e.g. eight vehicle signal heads).
//
// Sources are listed in docs/research-notes.md. Where a number comes from one
// agency's specification rather than a national standard, the text says so.

export interface Info {
  title: string;
  category: string;
  summary: string;
  what: string;
  details?: string[];
  lookFor?: string[];
  ma?: string;
  history?: string;
  standards?: string[];
}

export const INFO: Record<string, Info> = {
  // ───────────────────────────── Overview ─────────────────────────────
  intersection: {
    title: 'Signalized intersection',
    category: 'Overview',
    summary: 'Four approaches, eight vehicle phases, four crosswalks, and one cabinet running it all.',
    what:
      'A traffic signal is a system, not just a light. Detectors tell the controller who is waiting. The controller decides who gets the right-of-way and for how long. Load switches in the cabinet turn 120 V on and off to each lamp. An independent monitor (the MMU or CMU) watches the actual field voltages and puts the intersection into flash if anything unsafe appears.',
    details: [
      'The controller uses the standard NEMA dual-ring, 8-phase structure. Even phases (2, 4, 6, 8) are through movements; odd phases are protected left turns.',
      'Main St (east–west) is a four-lane arterial: each approach has a left-turn lane with a flashing yellow arrow (phases 1 and 5) and a through/right lane (phases 2 and 6).',
      'Elm St (north–south) is a two-lane street: one shared lane each way (phases 4 and 8). With no left-turn lane, Elm St drivers turn left on the green ball after yielding, so phases 3 and 7 are simply not used. That is very common where a side street meets an arterial.',
      'Cars are modeled too: they queue on red, decide whether to stop on yellow, turn left on the flashing yellow arrow only when there is a gap, and place calls in the controller through the loops and cameras.',
      'Signal heads go on the far side of the intersection, on a mast arm that rises from the far-right corner of the approach it serves.',
      'The controller cabinet sits on the northeast corner, set back from the sidewalk. Its door faces away from the intersection, so a technician standing at the open door looks past the cabinet at the signals.',
      'Signal cable runs underground in conduit, through pull boxes at each corner, up inside each pole, and out along the mast arm to every head.',
      'To keep the system easy to see, the equipment is drawn about 1.3–1.7× real size (turn this off under View), and the poles have a dark finish. MassDOT’s standard steel mast arms are galvanized; many downtowns use painted ornamental poles.',
    ],
    ma:
      'Massachusetts formally adopted the 11th Edition MUTCD, with state amendments, through MassDOT Policy Directive P-26-003 (March 2026). Exclusive pedestrian phases, where all traffic stops and every crosswalk gets WALK, are far more common in Massachusetts than in most states. Use the Pedestrian mode switch to compare both.',
    standards: [
      'FHWA MUTCD, 11th Edition (2023), Part 4: Highway Traffic Signals',
      'Massachusetts Amendments to the MUTCD (January 2026)',
    ],
  },

  // ───────────────────────────── Signals ─────────────────────────────
  'signal-head-3': {
    title: 'Vehicle signal head (3-section)',
    category: 'Signals',
    summary: 'Red, yellow, green: 12-inch LED indications in a weatherproof housing.',
    what:
      'Shows the right-of-way to one approach. Red is always on top (or on the left of a horizontal head), yellow in the middle, green at the bottom. Each section holds an LED module, and each section is wired back to its own load switch output in the cabinet.',
    details: [
      'New vehicle indications use 12-inch lenses. 8-inch lenses survive on older installations.',
      'The MUTCD requires at least two signal faces for the major through movement on each approach, so one failed or hidden head never leaves drivers without a signal. This model puts one face over the lane and one on the pole.',
      'Overhead heads must clear the roadway by at least 15 ft. Here the housings hang about 16.5 ft up.',
      'Visors shade each lens so low sun does not make an unlit lens look lit (a "sun phantom") and so drivers on other approaches cannot see it.',
      'The black backplate with a 1- to 3-inch yellow retroreflective border makes the head stand out against the sky by day and stay visible at night, even during a power outage. FHWA lists it as a Proven Safety Countermeasure and cites about a 15% reduction in total crashes.',
      'An overhead street name sign and, over left-turn lanes, a "Left turn yield on flashing yellow arrow" sign often share the mast arm.',
      'LED modules use a small fraction of the power of the old 135–150 W incandescent lamps. Since January 1, 2006, federal law (the Energy Policy Act of 2005) has required new signal modules to meet ENERGY STAR performance, which in practice meant LEDs.',
    ],
    lookFor: ['A backplate with a yellow retroreflective border', 'Visors on each section', 'Rigid brackets clamping the head to the mast arm'],
    ma:
      'Housing color varies by owner: black and yellow are both common in Massachusetts. This model shows black housings with yellow-bordered backplates.',
    standards: ['MUTCD Part 4: signal faces, lens size, and mounting height', 'ITE VTCSH LED circular signal supplement'],
  },

  'signal-head-fya': {
    title: 'Flashing yellow arrow head (4-section)',
    category: 'Signals',
    summary: 'Controls a left-turn lane: red arrow, yellow arrow, flashing yellow arrow, green arrow.',
    what:
      'From top to bottom: steady red arrow (stop), steady yellow arrow (the turn is ending), flashing yellow arrow (turn permitted, but yield to oncoming traffic and pedestrians), and green arrow (protected turn; oncoming traffic is stopped).',
    details: [
      'Added to the MUTCD in the 2009 edition, after national research (NCHRP Report 493, 2003) found drivers understood a flashing yellow arrow better than a green ball for permissive left turns.',
      "The flashing yellow arrow is normally driven by the opposing through phase, not the turner's own through phase. That eliminates the \"yellow trap\", where a left-turner's own green ball turns yellow while oncoming traffic still has green.",
      'FYA needs an extra output, so cabinets map it to an extra channel (this model uses overlap channels 9 and 11 for the two Main St left turns), and the MMU or CMU must be programmed for FYA to monitor it.',
    ],
    ma:
      "Boston's 2023 Signal Operations Design Policy says a flashing yellow arrow should be installed wherever protected-plus-permissive left-turn phasing runs with an exclusive turn lane, on all new signals and equipment upgrades. MassDOT has published its own study of FYA safety at Massachusetts intersections.",
    standards: ['MUTCD Part 4: left-turn signal faces', 'NCHRP Report 493 (2003)'],
  },

  backplate: {
    title: 'Backplate with retroreflective border',
    category: 'Signals',
    summary: 'A black frame that makes the signal stand out, day and night.',
    what:
      'A flat plate framing the signal head. It blocks bright sky and background clutter behind the lenses so the indication stands out. A 1- to 3-inch yellow retroreflective border keeps the head visible at night, even during a power outage when the signal is dark.',
    details: [
      'FHWA lists backplates with retroreflective borders as a Proven Safety Countermeasure and cites about a 15% reduction in total crashes.',
      'Louvered or vented backplates reduce wind load on the mast arm.',
    ],
    standards: ['FHWA Proven Safety Countermeasures: Backplates with Retroreflective Borders'],
  },

  'mast-arm': {
    title: 'Mast arm signal structure',
    category: 'Structures',
    summary: 'A steel pole and cantilever arm holding the signal heads over the lanes.',
    what:
      'A steel pole with a cantilevered arm that holds signal heads over the lanes they control. The pole bolts to a reinforced-concrete foundation. Signal cable runs from the cabinet through underground conduit and pull boxes, up inside the pole, and out along the arm to each head.',
    details: [
      'Heads go on the far side of the intersection, so a mast arm usually rises from the far-right corner of the approach it serves.',
      'A handhole near the base gives access to the wiring and the grounding connection.',
      'Combination poles also carry a street light (luminaire) on an arm at the top, and often the pedestrian signals and push buttons.',
      'Older or rural installations often hang heads from span wire strung between poles instead.',
    ],
    lookFor: ['Anchor bolts and leveling nuts at the base', 'The handhole cover', 'The arm-to-pole flange connection'],
    ma:
      'MassDOT publishes standard drawings for mast arms, span-wire structures, and their foundations. Engineering Directive E-16-001 put the December 2015 overhead signal structure drawings into use. A separate standard covers ornamental (often black-painted) signal and lighting structures. Standard steel mast arms are galvanized.',
    standards: [
      'MassDOT Overhead Signal Structure and Foundation Standard Drawings',
      'AASHTO LRFD Specifications for Structural Supports for Highway Signs, Luminaires, and Traffic Signals',
    ],
  },

  luminaire: {
    title: 'Street light (luminaire)',
    category: 'Structures',
    summary: 'An LED street light sharing the signal pole.',
    what:
      'Lights the intersection and crosswalks at night, so drivers can see pedestrians and the pavement markings. Combining the light with the signal pole cuts down on poles at the corner.',
    details: [
      'Modern fixtures are LED "cobra-head" or flat-panel luminaires, often with a photocell or networked controller.',
      'Lighting is often owned by a different party than the signal (the city or town, or the electric utility).',
    ],
  },

  'street-name-sign': {
    title: 'Overhead street name sign',
    category: 'Signs & markings',
    summary: 'Tells drivers which cross street they are approaching.',
    what:
      'Mounted on the mast arm so it is readable from a distance. MUTCD street name signs (D3-1) are white retroreflective letters on a green background (other colors like blue, brown, or white-on-black are allowed in some cases).',
    details: [
      'Starting with the 2009 MUTCD, new street name signs use mixed-case (upper- and lower-case) lettering, which is easier to read.',
    ],
  },

  'fya-sign': {
    title: '"Left turn yield on flashing yellow arrow" sign',
    category: 'Signs & markings',
    summary: 'Explains the flashing yellow arrow next to the left-turn head.',
    what:
      'A regulatory sign mounted beside the FYA head that spells out its meaning. Agencies use it especially in the first years after introducing flashing yellow arrows.',
  },

  // ───────────────────────────── Pedestrians ─────────────────────────────
  'ped-signal': {
    title: 'Pedestrian signal head (countdown)',
    category: 'Pedestrians',
    summary: 'WALKING PERSON, flashing hand with countdown, steady hand.',
    what:
      "Tells people on foot when to cross. The white WALKING PERSON means start crossing. The flashing orange UPRAISED HAND with a countdown means don't start, but finish crossing. The steady hand means don't cross.",
    details: [
      'Since the 2009 MUTCD, new pedestrian signals must include a countdown wherever the pedestrian change (flashing hand) interval is longer than 7 seconds. The countdown runs only during the flashing hand.',
      'The WALK interval is normally at least 7 seconds. It can be as short as 4 seconds where few people cross.',
      'Clearance (flashing hand) time comes from the crossing distance at a walking speed of 3.5 ft/s. WALK plus clearance should also let someone walking 3.0 ft/s get from the push button to the far curb.',
      'The flashing hand must end at least 3 seconds before conflicting traffic is released. That buffer is usually covered by the vehicle yellow plus red clearance.',
      'Pedestrian heads go dark when the intersection is in flash.',
    ],
    ma:
      'Boston designs for 3.5 ft/s, and 3.0 ft/s near schools, senior facilities, parks, playgrounds, libraries, and hospitals. It installs countdown timers and accessible signals at all new and upgraded intersections. Leading pedestrian intervals (WALK starts a few seconds before parallel traffic gets green) protect walkers from turning cars, and Boston generally keeps them to 6 seconds or less.',
    standards: ['MUTCD Part 4: pedestrian control features', "Boston Transportation Department Signal Operations Design Policy (2023)"],
  },

  aps: {
    title: 'Accessible pedestrian signal (APS) push button',
    category: 'Pedestrians',
    summary: 'A push button that also speaks, ticks, and vibrates.',
    what:
      "Gives people who are blind or have low vision the same information the visual signal gives: a locator tone to find the button, a raised tactile arrow pointing along the crosswalk, and an audible and vibrating WALK indication.",
    details: [
      'Pressing the button places a pedestrian call in the controller. Try it: press "Push the button" above and watch the call light up in the signal controller panel.',
      'The locator tone repeats about once per second and adjusts its volume to the street noise.',
      'In actuated operation, if no one pushes the button the WALK may never come up. With pedestrian recall, often used where a crossing runs alongside a coordinated phase, WALK comes every cycle anyway.',
      'Buttons should sit next to the crosswalk they serve, at a reachable height, on a level landing. Two buttons on one pole are separated so it is clear which crosswalk each serves.',
    ],
    ma:
      "Boston requires APS and countdown signals at all new intersections, at upgraded ones, wherever a leading pedestrian interval is added, and on development-related projects. The US Access Board's Public Right-of-Way Accessibility Guidelines (PROWAG, final rule 2023) include APS requirements for new and altered pedestrian signals.",
  },

  'curb-ramp': {
    title: 'Curb ramp with detectable warning',
    category: 'Pedestrians',
    summary: 'A ramp to street level, edged with raised truncated domes.',
    what:
      'Lets wheelchair users, people with strollers, and others get from the sidewalk to the crosswalk. The bumpy truncated-dome panel at the bottom, in a contrasting color, tells someone who cannot see the curb that they are at the edge of the street.',
    details: ['Detectable warning surfaces run about 2 ft deep across the full width of the ramp opening.'],
  },

  crosswalk: {
    title: 'High-visibility crosswalk and stop line',
    category: 'Signs & markings',
    summary: 'Continental (ladder) crosswalk bars, with a stop line set back from them.',
    what:
      'Marks where pedestrians cross. Wide bars running parallel to traffic are much more visible to approaching drivers than two thin transverse lines. The white stop line shows drivers where to stop, set back so stopped vehicles stay out of the crosswalk.',
    details: [
      'FHWA lists crosswalk visibility enhancements as a Proven Safety Countermeasure.',
      'The bars can be spaced to keep tires off them, which reduces wear.',
      'Stop lines (12 to 24 inches wide) should be at least 4 ft in advance of the nearest crosswalk line.',
    ],
  },

  'lane-markings': {
    title: 'Lane-use markings',
    category: 'Signs & markings',
    summary: 'Arrows, lane lines, and the double yellow centerline.',
    what:
      'Lane-use arrows show which lane is for left turns. Solid white lane lines near the intersection discourage last-second lane changes. The double yellow centerline separates opposing traffic.',
  },

  // ───────────────────────────── Detection ─────────────────────────────
  'loop-stopbar': {
    title: 'Inductive loop detector (stop bar)',
    category: 'Detection',
    summary: 'A coil of wire in the pavement that senses metal above it.',
    what:
      "A loop of insulated wire laid in a saw cut in the pavement, sealed with epoxy or polyurethane, and connected by a lead-in cable to a detector card in the cabinet. The card drives a small AC current through the loop. A car's metal body lowers the loop's inductance; the card senses that as a frequency shift and sends a call to the controller.",
    details: [
      'Stop-bar loops (often 6 ft × 6 ft, or long 6 ft × 40 ft "quadrupole" loops in turn lanes) detect waiting vehicles in presence mode, so the controller knows to serve that phase.',
      'Bicycles and motorcycles contain less metal. Stopping directly over the saw-cut lines gives the best chance of detection, and agencies can raise the sensitivity.',
      'Advance (setback) loops farther upstream extend the green for approaching cars, so drivers aren’t caught in the "dilemma zone" when the yellow comes on.',
      'If a loop fails, the detector or controller usually places a constant call (fail-safe), so the phase behaves as if it were on recall. That is one answer to "why am I sitting at a red with no one coming?"',
    ],
    lookFor: ['Thin, sealed rectangular saw cuts in the lane', 'A saw cut leading from the loop to the curb and a pull box (the lead-in)'],
    ma:
      'Loops are destroyed whenever a road is milled and repaved, and freeze–thaw pavement cracking can break them. That is a common reason agencies in cold climates like New England choose above-ground video or radar detection.',
  },

  'loop-advance': {
    title: 'Advance (setback) loop',
    category: 'Detection',
    summary: 'A loop well upstream of the stop line that extends the green.',
    what:
      'Detects vehicles approaching the intersection rather than waiting at it. Each detection can extend the green a little so an approaching car is not caught in the "dilemma zone": too close to stop comfortably when the yellow appears, but too far to clear before red.',
  },

  'video-detection': {
    title: 'Video detection camera',
    category: 'Detection',
    summary: 'A camera that draws virtual loops on its picture of the road.',
    what:
      'A camera mounted high on the mast arm or luminaire arm watches the approach. Software draws virtual detection zones on the image, and when a vehicle enters a zone the video processor (a card in the detector rack or input assembly) places a call, just like a loop.',
    details: [
      'No pavement cuts, and zones can be redrawn from a laptop when lanes change.',
      'Performance can suffer from sun glare at sunrise and sunset, heavy snow, fog, or a dirty lens. Thermal cameras avoid some of these problems.',
      'Many systems also count vehicles and send images to a traffic management center.',
      'Some intersections use a single 360° fisheye camera over the middle of the intersection to watch every approach.',
    ],
  },

  'radar-detection': {
    title: 'Radar detector',
    category: 'Detection',
    summary: 'Microwave radar that tracks vehicles and their speeds.',
    what:
      "A radar unit aimed down the approach tracks each vehicle's distance and speed. It places calls for stop-bar presence or for advance (dilemma zone) detection.",
    details: [
      'Works in darkness, rain, snow, and fog better than video.',
      'Advance radar can extend the green for a vehicle that would otherwise be caught in the dilemma zone.',
      'No pavement work, so it survives repaving.',
    ],
  },

  'evp-detector': {
    title: 'Emergency vehicle preemption detector',
    category: 'Detection',
    summary: 'Watches for the coded strobe on an approaching fire truck.',
    what:
      "An optical detector on the mast arm watches for a coded strobe from an emitter on an approaching fire truck or ambulance. It feeds a phase selector card in the cabinet, which asks the controller to end the current phase safely and give green to the emergency vehicle's approach.",
    details: [
      'Preemption never skips clearance: conflicting traffic always gets its yellow and red first.',
      'The same equipment can give transit signal priority, a gentler request that only extends or advances a green. Buses use a different code than fire apparatus.',
      'Other systems use GPS with radio or cellular links (and increasingly connected-vehicle radios) instead of line-of-sight light.',
      'Flashing your headlights does nothing. The detector responds only to authorized coded emitters.',
    ],
    history: 'Optical preemption dates to the 1960s and spread widely after 3M acquired its developer in July 1968 (the Opticom system).',
  },

  'pull-box': {
    title: 'Pull box (handhole)',
    category: 'Structures',
    summary: 'An underground box where signal cables are pulled and spliced.',
    what:
      'Signal cables and loop lead-ins run in underground conduit between the cabinet and each pole. Pull boxes at each pole and corner let crews pull new cable without digging up the sidewalk.',
    ma:
      "MassDOT's standard drawings cover signal conduit, pull boxes, and cable. They even specify that Type I or Type II signal cable may be installed only when the air temperature is above 32 °F.",
  },

  'service-pedestal': {
    title: 'Electrical service and meter pedestal',
    category: 'Structures',
    summary: 'Where utility power enters the signal system.',
    what:
      "A meter socket and a service disconnect feed 120 VAC to the cabinet's power panel through underground conduit.",
    details: [
      'Some utilities bill signals at a flat (unmetered) rate based on the connected load; others meter them.',
      'A battery backup system (BBS) can keep LED signals running for hours during an outage. It sits between the service and the cabinet, often in its own small cabinet.',
    ],
  },

  // ───────────────────────────── NEMA TS2 cabinet ─────────────────────────────
  'cabinet-ts2': {
    title: 'NEMA TS2 controller cabinet',
    category: 'Cabinet',
    summary: 'The base-mounted aluminum cabinet that houses the brain, the safety monitor, and the power switching.',
    what:
      'Everything that runs the intersection lives in here: the controller, the malfunction management unit (MMU), detector amplifiers, communications gear, the cabinet power supply, and the load bay full of load switches that send 120 VAC to every signal indication. Click any component inside to learn what it does.',
    details: [
      'A typical base-mount TS2 cabinet is about 44 in wide, 5 to 6.5 ft tall, and 2 ft deep. It is built from unpainted 0.125-in 5052-H32 aluminum, with a top that slopes to the back to shed water.',
      'The main door has a 3-point latch, a No. 2 Corbin lock, a gasket, and a louvered air intake with a washable filter. Thermostatically controlled fans exhaust hot air at the top.',
      'NEMA TS 2 (first published in 1992) comes in two types. Type 1 talks to the cabinet over a high-speed serial link (SDLC) through Bus Interface Units (BIUs). Type 2 uses the older TS 1-style MS-A/B/C/D connector harnesses, so it can drop into existing TS 1 cabinets.',
      'Interior LED lights switch on automatically when the door opens.',
      'Cabinets are usually placed so a technician at the door can see the signal indications.',
    ],
    ma:
      "Massachusetts signals have long used NEMA-style controllers and cabinets. Boston's current controller specification calls for ATC controllers configured for a NEMA TS2 Type 2 (Mode 6) platform and for ATCC 5301 v02 cabinets, so both platforms coexist during the transition.",
    standards: ['NEMA TS 2-2021, Traffic Controller Assemblies with NTCIP Requirements', 'Example specification: Louisiana DOTD TCS No. 155 (2025), TS 2 Traffic Signal Cabinet'],
  },

  'police-panel': {
    title: 'Police panel',
    category: 'Cabinet: door',
    summary: 'A small locked door that gives police manual control without opening the cabinet.',
    what:
      'A separate door set into the main door, keyed differently from the main lock (the standard "police key"). It lets police and fire control the intersection without access to the electronics.',
    details: [
      'SIGNALS ON/OFF: cuts power to the signal heads while the controller keeps running.',
      'FLASH/AUTO (emergency flash): puts the intersection into flash through the flasher, bypassing the controller.',
      'MANUAL ON/OFF with a hand-cord push button: an officer advances the signal one interval at a time, for example after a stadium event.',
      'Some cabinets add an EVENT FLASH switch that has the controller run a programmed ("soft") flash through the load switches.',
      'Behind it, on the inside of the main door, a technician panel has guarded STOP TIMING, TEST FLASH, and CONTROLLER ON/OFF switches that only someone with the main-door key can reach.',
    ],
  },

  'tech-panel': {
    title: 'Technician switch panel',
    category: 'Cabinet: door',
    summary: 'Guarded switches on the inside of the door for maintenance.',
    what: 'Switches only a technician with the main-door key can reach. Each has a guard so it cannot be flipped by accident.',
    details: [
      'STOP TIMING: freezes the controller in its current interval.',
      'TEST (AUTO/FLASH): puts the cabinet in flash while the controller keeps running, so a tech can watch it cycle safely.',
      'CONTROLLER ON/OFF: removes power from the controller for replacement.',
    ],
  },

  'cabinet-fans': {
    title: 'Ventilation fans and thermostat',
    category: 'Cabinet: housing',
    summary: 'Keeps the electronics inside their rated temperature range.',
    what:
      'Thermostatically controlled fans at the top of the cabinet pull fresh air in through the filtered louvers at the bottom of the door and push hot air out through a screened vent under the roof overhang.',
    details: [
      'Example TS2 spec: at least two fans of 100 CFM or more each, and a thermostat with a press-to-test switch.',
      'NEMA equipment is rated for −34 °C to +74 °C (−29 °F to +165 °F). A sun-baked cabinet can get far hotter inside than the outdoor air.',
    ],
  },

  'controller-ts2': {
    title: 'Traffic signal controller',
    category: 'Cabinet: controller shelf',
    summary: 'The brain: runs the timing plan and decides who gets green.',
    what:
      'Runs the timing plan: which phases may run together, in what order, and for how long (minimum green, maximum green, yellow, red clearance, WALK, flashing DON\'T WALK). It answers calls from detectors and push buttons, follows time-of-day coordination plans (cycle, splits, offsets), handles preemption and transit priority, logs events, and reports to central over NTCIP.',
    details: [
      'In a TS2 Type 1 cabinet it never drives lamps directly. It sends serial (SDLC) messages to the BIUs, and the load switches do the switching.',
      'The front-panel display on this model is live: it shows the ring status from the simulation.',
      'Many modern units are ATC controllers (Linux-based, ATC 5201) running a NEMA-compatible application, so the same box can sit in a TS2 cabinet or an ATC cabinet.',
    ],
    ma:
      "Boston's 2024 controller spec requires a Linux-based ATC with at least three Ethernet ports and two SDLC ports, 12 preemption and 12 priority operations, flashing yellow and flashing red arrow support, and NTCIP 1201/1202 plus Boston's own central-system protocol.",
  },

  mmu: {
    title: 'Malfunction Management Unit (MMU2)',
    category: 'Cabinet: controller shelf',
    summary: "The intersection's safety net. If the light is flashing red, the MMU probably did its job.",
    what:
      "An independent safety monitor that doesn't trust the controller. It measures the actual voltages on every signal channel and checks them against a program card listing which channels may be green together. If anything unsafe appears, it drops its output relay: the cabinet goes to flash, the controller is told to stop timing, and the fault latches until a technician resets it.",
    details: [
      'Conflict: two channels that should never be green or yellow together. The program card has a jumper for every allowed pair, so any pair without a jumper is a conflict. The MMU must react within about half a second.',
      'Red fail: a channel showing no indication at all (a dark approach).',
      'Dual indication: green and yellow, or green and red, lit at the same time on one channel.',
      'Yellow/clearance fail: a yellow change interval shorter than the 2.7-second minimum.',
      'Watchdog and power: the controller stops reporting, +24 VDC sags, or AC power browns out.',
      "The 16-channel MMU2 has an LCD that shows every channel's status and supports flashing-yellow-arrow monitoring. Try the fault buttons in the signal panel.",
    ],
  },

  'power-supply-ts2': {
    title: 'Cabinet power supply',
    category: 'Cabinet: shelf',
    summary: 'Turns 120 VAC into the low voltages the electronics run on.',
    what:
      "Converts 120 VAC into the cabinet's low-voltage power: +12 VDC for detector cards, +24 VDC for load-switch drive and logic, and a 12 VAC line-frequency reference that equipment uses as a timing reference.",
    details: [
      'Example TS2 spec minimum continuous ratings: 12 VDC at 5.0 A, 24 VDC at 2.0 A, 12 VAC at 0.25 A.',
      'Each output is individually fused and has an indicator LED.',
      'Note: some course slides say this unit makes "24 VAC". The 24 V output is DC.',
    ],
  },

  'detector-rack': {
    title: 'Detector rack (TS2)',
    category: 'Cabinet: shelf',
    summary: 'The card cage for loop amplifiers, preemption cards, and a BIU.',
    what:
      'A card cage on the detector shelf. Loop amplifier cards, video or radar interface cards, and preemption phase selectors plug into it, and a Bus Interface Unit (BIU) in the same rack sends all their calls to the controller over the SDLC serial bus.',
    details: [
      'Example spec: two 16-channel racks in a ground-mount cabinet, each with four 4-channel detector slots, four emergency preemption channels, and one BIU.',
      'Cards are edge-connector modules that slide between card guides and can be swapped in the field.',
    ],
  },

  'loop-card': {
    title: 'Loop detector amplifier card',
    category: 'Cabinet: detector rack',
    summary: 'Powers the pavement loops and turns a frequency shift into a call.',
    what:
      "Drives each loop as part of a tuned circuit and watches its resonant frequency. When a vehicle's metal lowers the inductance, the frequency shifts. If the shift passes the sensitivity threshold, the card turns on that channel's output and the call goes to the controller.",
    details: [
      'Each 4-channel card serves four loops. Its front LEDs light while a vehicle is detected; here they follow the live simulation.',
      'Each channel has its own settings: sensitivity, frequency (so neighboring loops do not crosstalk), and presence or pulse mode.',
      'TS2 "Type B" cards have no delay or extension timing; the controller does that.',
      'The card also reports loop faults such as an open or shorted wire.',
    ],
  },

  'preempt-card': {
    title: 'Preemption phase selector card',
    category: 'Cabinet: detector rack',
    summary: 'Decodes emergency-vehicle requests and passes them to the controller.',
    what:
      'Receives the signal from the optical preemption detectors on the mast arms and decodes which approach is asking and at what priority (emergency or transit). It then sets the matching preempt or priority input on the controller.',
  },

  biu: {
    title: 'Bus Interface Unit (BIU)',
    category: 'Cabinet: TS2 Type 1',
    summary: "Translates between the cabinet's wires and the controller's serial bus.",
    what:
      "A TS2 Type 1 module that converts between parallel cabinet wiring and the controller's SDLC serial bus. Detector-rack BIUs send detector calls in. Terminal and facilities BIUs on the load bay send load-switch commands out and read switch inputs (police panel, flash status) back.",
    details: [
      "A BIU's address comes from pins in the slot it plugs into, so any BIU can be swapped for any other.",
      "Serial communication is why a Type 1 cabinet has far less wiring harness than a TS 1 cabinet.",
    ],
  },

  comms: {
    title: 'Communications equipment',
    category: 'Cabinet: shelf',
    summary: 'Ethernet switch and fiber, cellular, or radio modem.',
    what:
      'Connects the controller to the outside world. The link carries NTCIP data to the traffic management center (timing changes, alarms, detector counts) and keeps the clock synchronized for coordination.',
    details: [
      'Coordination depends on a shared clock: every signal on a corridor must agree on the time so the green bands line up. Sources include GPS, the central system, and network time.',
      'Older systems used twisted-pair copper interconnect and FSK modems. The example TS2 spec still includes protected terminals for two twisted-pair lines.',
    ],
  },

  'load-bay': {
    title: 'Load bay (back panel)',
    category: 'Cabinet: load bay',
    summary: 'Where 120 VAC is switched to every signal indication.',
    what:
      'The back panel where the high-power switching happens. It holds 16 load-switch sockets (12 in smaller cabinets), the flasher, the flash transfer relays, two terminal and facilities BIUs, and the field terminal strips along the bottom. In many cabinets the whole panel folds down for access to the wiring behind it.',
  },

  'load-switch': {
    title: 'Solid-state load switch',
    category: 'Cabinet: load bay',
    summary: 'Switches 120 VAC to the red, yellow, and green of one signal channel.',
    what:
      'A plug-in switch with no moving parts. It takes low-voltage (24 VDC) commands from the controller via the BIU and switches 120 VAC to the red, yellow, and green field wires of one signal channel. Each NEMA load switch has three circuits.',
    details: [
      'In this model, channels 1–8 drive vehicle phases 1–8, channels 9 and 11 drive Main St\u2019s flashing yellow arrows (overlaps A and C), and channels 13–16 drive the pedestrian signals for phases 2, 4, 6, and 8. Channels 3, 7, 10 and 12 are spares because Elm St has no left-turn lanes.',
      "On a pedestrian channel, the red circuit drives DON'T WALK and the green circuit drives WALK.",
      'The front LEDs show what each output is doing. On this model they follow the live simulation.',
      'A failed load switch can stick on or go dark. The MMU catches either one.',
    ],
  },

  flasher: {
    title: 'Flasher (Type 3, two-circuit)',
    category: 'Cabinet: load bay',
    summary: 'Makes the signals flash when the cabinet is in flash.',
    what:
      "A solid-state unit that alternately energizes two output circuits. In flash, the flash transfer relays connect each signal's red (or yellow) wires to one of the flasher's two circuits.",
    details: [
      'The MUTCD requires flashing indications to flash 50 to 60 times per minute.',
      'Two alternating circuits let different approaches flash in opposite halves of the cycle, which balances the electrical load.',
      'Example spec: 15 A per circuit.',
    ],
  },

  ftr: {
    title: 'Flash transfer relays',
    category: 'Cabinet: load bay',
    summary: 'Switch the signal wires from the load switches to the flasher.',
    what:
      "Heavy-duty plug-in relays that act like railroad switch points for the signal wires. Normally they connect each signal's field wires to its load switch. When the MMU trips or someone flips the FLASH switch, they transfer the red (or yellow) wires to the flasher and disconnect the load switches.",
    details: [
      'Example spec: 8 relays in a 16-position cabinet and 6 in a 12-position cabinet, so each relay serves two channels.',
      'The cabinet wiring sets which indications flash red and which flash yellow. Many agencies flash all red; others flash yellow on the main street and red on the side street.',
    ],
  },

  'field-terminals': {
    title: 'Field terminals',
    category: 'Cabinet: load bay',
    summary: 'Where the cables from every signal head land.',
    what:
      'Where the field wiring lands: the multi-conductor signal cables from every vehicle and pedestrian head. Each load-switch output passes through a surge suppressor to a numbered, color-coded terminal (red, yellow, green). The cables leave through conduits in the cabinet floor.',
    details: [
      'Example spec: four 12-position strips across the bottom of a 16-position load bay, mounted horizontally with terminals facing down.',
      'The AC neutral (white) returns to a copper neutral bus. The equipment ground (green) goes to a separate chassis ground bus, and the two are bonded.',
    ],
  },

  'detector-panel': {
    title: 'Detector panel',
    category: 'Cabinet: panels',
    summary: 'Where loop lead-ins and push-button wires land, with test switches.',
    what:
      'Where the field wires for loops and pedestrian push buttons land. Each loop lead-in pair has a lightning/surge suppressor. A row of three-position test switches lets a technician force or simulate a call on each channel.',
    details: [
      'Example spec: connections for 32 loop channels and 8 pedestrian channels in a ground-mount cabinet.',
      'Test switch positions: CALL (constant call), AUTO (normal detection), and TEST (momentary call while held).',
    ],
  },

  'power-panel': {
    title: 'Power panel',
    category: 'Cabinet: panels',
    summary: 'Breakers, surge protection, filtering, and a GFCI outlet.',
    what: 'Where utility power enters the cabinet and is protected, filtered, and distributed.',
    details: [
      'Surge protection device (SPD): clamps lightning and switching surges before they reach the electronics.',
      'RFI/EMI filter: blocks electrical noise that could disturb the controller and detectors.',
      'Main breaker (example spec: 30 A) protects the signal load, controller, MMU, flasher, and power supply. A 20 A breaker feeds auxiliary equipment and the GFCI outlet, and another 20 A breaker is a spare.',
      'Signal bus relay: a solid-state relay (older cabinets used a mercury contactor) between the filter and the load-switch power bus, so the cabinet can cut power to the signal load.',
      'Copper neutral and chassis-ground buses, all under a clear plastic cover.',
    ],
  },

  'preempt-panel': {
    title: 'Preempt and communications panel',
    category: 'Cabinet: panels',
    summary: 'Preemption input relays, test switches, and the SYSTEM/FREE switch.',
    what:
      'Isolates incoming preemption commands (such as a railroad crossing or a fire station push button) from the controller with input relays, each with a test switch. The SYSTEM/FREE switch releases the controller from coordination so it runs fully actuated on its own.',
  },

  drawer: {
    title: 'Cabinet drawer and prints',
    category: 'Cabinet: shelf',
    summary: 'Where the wiring diagrams, timing sheets, and logbook live.',
    what:
      'A pull-out drawer under the detector shelf holds the cabinet wiring diagrams ("prints"), timing sheets, and the maintenance log. Technicians are expected to update the log at every visit. The example spec requires a drawer that holds 50 lb fully extended.',
  },

  'gps-antenna': {
    title: 'GPS clock antenna',
    category: 'Cabinet: housing',
    summary: 'Keeps the controller clock exact for coordination.',
    what:
      'A GPS receiver on the roof gives the controller precise time. Coordinated signals along a corridor only stay in step if their clocks agree within a fraction of a second.',
  },

  // ───────────────────────────── ATC cabinet ─────────────────────────────
  'cabinet-atc': {
    title: 'ATC cabinet (ATC 5301 / ATCC)',
    category: 'Cabinet',
    summary: 'The newer national standard: rack-mounted plug-in assemblies on serial buses.',
    what:
      'The Advanced Transportation Controller Cabinet (ATCC) standard was developed jointly by AASHTO, ITE, and NEMA. Instead of a wiring harness and a back-panel load bay, it uses plug-in assemblies on a 19-inch EIA rack, connected by serial buses. The output switch packs report the voltage and current on every signal circuit.',
    details: [
      'The first version, the ITS Cabinet standard v01, was published in 2006. ATC 5301 v02 (the ATCC) was published in 2019 and is recommended for all new deployments and upgrades.',
      'Field wiring lands on rear-facing termination assemblies, so this housing has a front door and a rear door.',
      'Available in 120 VAC or 48 VDC low-voltage versions. Low voltage removes shock and arc-flash hazards.',
      'Assemblies can be swapped while the signals stay in flash.',
      'Designed from the start for LED signals. Current monitoring can spot a single failed head or broken wire.',
      'This model uses a narrow Caltrans-style housing (24 in wide, 66 in tall, 30 in deep). The same assemblies also fit wider NEMA-style housings.',
    ],
    ma: "Boston's 2024 controller specification requires ATC controllers that run Linux, support NTCIP 1201/1202, and work in ATCC 5301 v02 cabinets.",
    standards: ['ATC 5301 v02, Advanced Transportation Controller Cabinet standard (AASHTO/ITE/NEMA)', 'Caltrans TEES Chapter 7, ATC Cabinet (Models 352ATC and 362ATC)'],
  },

  'atc-controller': {
    title: 'ATC controller (ATC 5201)',
    category: 'Cabinet: rack',
    summary: 'A Linux field computer that runs the signal application.',
    what:
      'An open-architecture field computer that runs Linux. It runs the signal application, and because the platform is open it can host more than one application, for example signal timing alongside connected-vehicle or data-logging software. It talks to the cabinet assemblies over serial buses (SB1/SB2) and to the outside world over Ethernet.',
    details: [
      'Built to the ATC 5201 controller standard (AASHTO/ITE/NEMA).',
      'The older Model 2070 controller standard (ATC 5202) has been rescinded.',
      'The same controller can run in a TS2 or an ATC cabinet, depending on how its I/O is configured.',
    ],
    ma: "Boston's controller spec requires the Linux board support package source code to be delivered with the controller.",
  },

  adu: {
    title: 'Auxiliary Display Unit (ADU, Model 2220)',
    category: 'Cabinet: rack',
    summary: "The ATC cabinet's diagnostic screen.",
    what:
      'Shows the status of every switch pack and the measured voltage and current on each output, and provides an interface to the Cabinet Monitor Unit. It takes the place of the NEMA MMU front-panel display, adding a diagnostic wizard.',
  },

  'input-assembly': {
    title: 'Input assembly (24-channel)',
    category: 'Cabinet: rack',
    summary: 'The ATC version of the detector rack.',
    what:
      'Twelve slots take 2-channel sensor units (loop amplifiers, video, preemption), for 24 detector channels. An SIU (Model 2218) in the same assembly sends every call to the controller over the serial bus.',
    details: [
      'Caltrans Model 352ATC cabinets get two 24-channel input assemblies (SIU addresses 9 and 10), and a third is optional.',
      "The front includes four covered test switches with LEDs, wired to the SIU's optically isolated inputs.",
      "One manufacturer's ATCC design reaches 120 detector channels by combining 24- and 48-channel racks.",
    ],
  },

  siu: {
    title: 'Serial Interface Unit (SIU, Model 2218)',
    category: 'Cabinet: rack',
    summary: 'The ATC equivalent of a TS2 BIU.',
    what:
      "Translates between the controller's serial bus and the parallel I/O of one assembly: detector inputs in an input assembly, or switch-pack drive in the output assembly. Its address is set by the slot it plugs into. A Caltrans 352ATC has three: SIU 1 in the output assembly, and SIUs 9 and 10 in the input assemblies.",
  },

  'output-assembly': {
    title: 'Output assembly (16-channel)',
    category: 'Cabinet: rack',
    summary: 'The ATC replacement for the load bay.',
    what:
      'Holds the Cabinet Monitor Unit, one SIU, and eight dual-channel High-Density Switch Packs, for 16 output channels. A 32-channel version adds a second SIU and eight more switch packs.',
    details: [
      'Front panel: circuit breakers for the switch-pack outputs, a covered AUTO/FLASH switch, a covered STOP TIME switch, and a momentary 24 VDC bypass switch.',
      'Switch-pack slots are labeled Ch 1,2; Ch 3,4; through Ch 15,16.',
    ],
  },

  hdsp: {
    title: 'High-Density Switch Pack (HDSP, Model 2202)',
    category: 'Cabinet: rack',
    summary: 'A dual-channel switch pack that also measures current.',
    what:
      'Each HDSP switches red, yellow, and green for two signal channels, so 8 HDSPs replace 16 NEMA load switches in half the space. Unlike a NEMA load switch, it measures voltage and current on each output, so the cabinet can tell a burned-out LED module from a healthy one.',
    details: [
      'Available in 120 VAC and 48 VDC versions.',
      'The same Model 2202 form factor serves as the High-Density Flasher Unit (HDFU) in the service assembly, so a Caltrans cabinet ships with nine 2202s.',
      'Each output is individually fused on the field output termination assembly.',
    ],
  },

  cmu: {
    title: 'Cabinet Monitor Unit (CMU, Model 2212)',
    category: 'Cabinet: rack',
    summary: 'The ATC version of the MMU, configured by a Datakey.',
    what:
      'An independent monitor that checks every output for conflicts, red failures, dual indications, and short clearances, and forces the cabinet into flash on a fault. Its configuration lives on a Datakey (a small serial memory key) instead of a jumpered program card.',
    details: [
      'Because the switch packs measure current as well as voltage, the CMU can catch problems a voltage-only monitor might miss, such as a dark LED module that still receives voltage.',
      'Caltrans requires a spare red Datakey (LCK4000) in the cabinet drawer.',
    ],
  },

  'atc-power-supply': {
    title: 'Cabinet power supply (Model 2216)',
    category: 'Cabinet: rack',
    summary: 'A 1U rack supply for +24 and +12 VDC (and +48 VDC in some models).',
    what:
      "Produces the cabinet's DC power: isolated +24 VDC and +12 VDC outputs, plus +48 VDC in some models for low-voltage signal heads.",
    details: [
      "Example: one manufacturer's 2216 provides 175 W total, is power-factor corrected, and is rated from −34 °C to +74 °C.",
      'Caltrans changed its specified model from 2216-2412 to 2216-24 in its current revision.',
    ],
  },

  'service-assembly': {
    title: 'Service assembly',
    category: 'Cabinet: rack',
    summary: 'Main breaker, surge protection, filtering, and the flasher.',
    what:
      'Where utility power enters an ATC cabinet. It holds the main and branch breakers, surge suppression, EMI/RFI filtering, terminal blocks for utility power and an external battery backup, and the plug-in flasher unit (HDFU).',
    details: [
      "Example (one manufacturer): 20 A main, 15 A clean-power bus, 5 A HDFU, 15 A output assembly, and 15 A GFCI breakers, plus a plug-in 40,000-volt transient suppressor with a health indicator.",
      'Caltrans ATC cabinets use magnetic or hydraulic-magnetic breakers.',
    ],
  },

  hdfu: {
    title: 'High-Density Flasher Unit (HDFU)',
    category: 'Cabinet: rack',
    summary: 'The ATC flasher, in the same form factor as a switch pack.',
    what:
      'Generates the flashing power used in flash. In Caltrans cabinets its four flasher outputs serve channels 1–4, 5–8, 9–12, and 13–16.',
  },

  fota: {
    title: 'Field output termination assembly (FOTA)',
    category: 'Cabinet: rear',
    summary: 'Rear-facing terminals for every signal head cable, plus the flash relays.',
    what:
      'At the back of the cabinet, where the signal head cables land. Every channel has a pluggable red terminal and a separate yellow/green terminal, so one channel can be unplugged without disturbing its neighbors. The flash transfer relays and flash programming blocks are here too, all facing the rear door.',
    details: [
      'Flash programming blocks are small plug-ins that set each channel\'s flash color. In the Caltrans default, channels 1–12 get red blocks and the pedestrian channels 13–16 get white blocks (pedestrian heads go dark in flash).',
      'Field output labels: channels 1–8 are phases 1–8, channels 9–12 are overlaps A–D, and channels 13–16 are pedestrian P2, P4, P6, and P8.',
      'Every switch-pack output is individually fused, and every HDSP has a plug-in surge suppressor.',
    ],
  },

  'ftr-atc': {
    title: 'Flash transfer relays (ATC)',
    category: 'Cabinet: rear',
    summary: 'Sealed relays with LEDs that show normal or flash position.',
    what:
      'Eight hermetically sealed relays on the FOTA, filled with dry nitrogen to prevent contact corrosion and condensation. Each has an LED that shows whether it is in the normal or flash position.',
    details: ['Caltrans spec: contacts rated 10 A at 120 VAC, coil rated 48 VDC.'],
  },

  fita: {
    title: 'Field input termination assembly (FITA)',
    category: 'Cabinet: rear',
    summary: 'Rear-facing terminals for loop lead-ins and push-button wires.',
    what:
      'Where loop lead-ins and pedestrian push-button wires land. Each FITA breaks out 24 detector inputs onto twelve pluggable 10-pin terminal blocks, with a plug-in surge suppressor for each input slot.',
  },

  'network-switch': {
    title: 'Network switch (PoE)',
    category: 'Cabinet: rack',
    summary: 'Connects the controller, cameras, and backhaul.',
    what:
      'A managed Ethernet switch, often with Power over Ethernet, that connects the controller, the ADU, detection processors, and cameras to each other and to the fiber or cellular backhaul. Caltrans ATC cabinets include a PoE switch and a PoE power supply.',
  },

  'police-panel-atc': {
    title: 'Police panel (ATC)',
    category: 'Cabinet: door',
    summary: 'Same job as the NEMA police panel, plus a manual-advance jack.',
    what:
      'Gives police the same control as on a NEMA cabinet, wired through the ATC Cabinet Control interface. Caltrans adds a MANUAL CONTROL ENABLE switch (AUTO/MANUAL) and an "Int. Adv." jack for a waterproof hand push button on a 6-ft cord, which advances the signal one interval at a time.',
  },
};

export function infoFor(type: string): Info {
  return (
    INFO[type] ?? {
      title: type,
      category: 'Component',
      summary: '',
      what: 'Description coming soon.',
    }
  );
}
