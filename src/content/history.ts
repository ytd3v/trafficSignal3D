// A short, sourced timeline of US traffic signal history.
// Where sources disagree, the entry says so. See docs/research-notes.md.

export interface HistoryEvent {
  year: string;
  title: string;
  text: string;
  tag?: 'MA' | 'Standard' | 'Tech';
}

export const HISTORY: HistoryEvent[] = [
  {
    year: '1868',
    title: 'A gas-lit semaphore in London',
    text: 'Railway engineer J. P. Knight installs a manually operated semaphore with red and green gas lamps outside the Houses of Parliament. It explodes from a gas leak in January 1869, injuring the constable operating it, and is removed.',
  },
  {
    year: '1912',
    title: 'An electric light in Salt Lake City',
    text: 'Police officer Lester Wire is credited with building one of the first electric traffic lights.',
  },
  {
    year: '1914',
    title: 'Cleveland: the first installed electric signal',
    text: "On August 5, 1914, the American Traffic Signal Company installs red and green electric lights with a warning buzzer at Euclid Avenue and East 105th Street in Cleveland, based on James Hoge's design (patented in 1918). Police and fire stations could control it in an emergency.",
  },
  {
    year: '1917',
    title: 'The first interconnected system',
    text: 'Salt Lake City links signals at six intersections so they can be switched together from one manual control.',
  },
  {
    year: '1920',
    title: 'Detroit adds yellow',
    text: 'Detroit police officer William Potts builds the first four-way, three-color signal, adding an amber light between red and green. By 1921 Detroit has automatic three-color lights in 15 traffic towers.',
  },
  {
    year: '1923',
    title: "Garrett Morgan's patent",
    text: 'Garrett Morgan receives US Patent 1,475,024 (November 20, 1923) for a three-position traffic signal with an "all stop" position, an early idea of a clearance interval.',
  },
  {
    year: '1926',
    title: 'Progressive timing',
    text: "Washington, D.C.'s 16th Street gets one of the first staggered (progressive) systems: signals timed in sequence so drivers at a steady speed hit successive greens.",
  },
  {
    year: '1928',
    title: 'The first traffic-actuated signal',
    text: 'In Baltimore, Charles Adler Jr. installs a signal that changes when drivers sound their horn: the first signal to respond to traffic. In 1929 he adds a pedestrian push button. (Sources give February 21 or 22, 1928.)',
    tag: 'Tech',
  },
  {
    year: '1935',
    title: 'The first MUTCD',
    text: 'The first national Manual on Uniform Traffic Control Devices is published, standardizing signal colors, meanings, and arrangements across the country.',
    tag: 'Standard',
  },
  {
    year: '1952',
    title: 'Computer control arrives',
    text: 'Denver uses a single computer to control 120 signals, fed by pressure-sensitive pavement detectors.',
    tag: 'Tech',
  },
  {
    year: '1960s',
    title: 'Loops, computers, and preemption',
    text: 'Inductive loop detectors begin replacing pressure pads. Toronto builds one of the first large computer-controlled systems (159 signals over phone lines by 1967). Optical emergency-vehicle preemption appears, and 3M acquires its developer in July 1968 (Opticom).',
    tag: 'Tech',
  },
  {
    year: '1970s',
    title: 'Type 170 controllers',
    text: 'California and New York develop the Type 170 controller and cabinet specifications. The hardware follows a public spec and the software comes from independent vendors. Many western and northeastern agencies adopt it.',
    tag: 'Standard',
  },
  {
    year: '1976',
    title: 'NEMA TS 1',
    text: 'The National Electrical Manufacturers Association publishes TS 1 (some sources say 1975), the first industry standard that makes controllers and cabinet equipment from different manufacturers interchangeable.',
    tag: 'Standard',
  },
  {
    year: '1989',
    title: 'LED signals',
    text: 'The first LED main traffic signal goes into service in California. LEDs spread through the 1990s. The Energy Policy Act of 2005 requires new signal modules made on or after January 1, 2006 to meet ENERGY STAR performance.',
    tag: 'Tech',
  },
  {
    year: '1992',
    title: 'NEMA TS 2',
    text: 'TS 2 adds the serial SDLC bus, Bus Interface Units (Type 1 cabinets), and the Malfunction Management Unit. Type 2 controllers keep TS 1-compatible connectors. The current edition is TS 2-2021.',
    tag: 'Standard',
  },
  {
    year: '1990s',
    title: 'The 2070 controller and countdowns',
    text: 'Caltrans develops the Model 2070 as the successor to the 170. Pedestrian countdown timers appear in US cities.',
    tag: 'Tech',
  },
  {
    year: '2006',
    title: 'The ITS cabinet standard',
    text: 'AASHTO, ITE, and NEMA publish the first ITS Standard Specification for Roadside Cabinets (v01, September 2006), the forerunner of the ATC cabinet.',
    tag: 'Standard',
  },
  {
    year: '2009',
    title: 'MUTCD 2009: FYA and countdowns',
    text: 'The 2009 MUTCD adds the flashing yellow arrow for permissive left turns and requires countdown displays on new pedestrian signals where the flashing-hand interval exceeds 7 seconds.',
    tag: 'Standard',
  },
  {
    year: '2019',
    title: 'ATC 5301 v02 (ATCC)',
    text: 'The Advanced Transportation Controller Cabinet standard v02 is published. It is serial-bus based, rack-mounted, built for LEDs, and available in 48 VDC, and it is recommended for all new deployments. The ATC 5201 controller standard runs alongside it, and the Model 2070 standard (ATC 5202) is later rescinded.',
    tag: 'Standard',
  },
  {
    year: '2023',
    title: 'MUTCD 11th Edition',
    text: 'FHWA publishes the 11th Edition of the MUTCD (Federal Register, December 19, 2023; effective January 18, 2024). Revision 1 follows in December 2025.',
    tag: 'Standard',
  },
  {
    year: '2026',
    title: 'Massachusetts adopts the 11th Edition',
    text: 'MassDOT Policy Directive P-26-003 (March 2, 2026) adopts the 11th Edition MUTCD with new Massachusetts Amendments (January 2026), for MassDOT projects advertised after March 7, 2026.',
    tag: 'MA',
  },
];

export const MA_NOTES: { title: string; text: string }[] = [
  {
    title: 'The Massachusetts red + yellow',
    text: "For decades many Massachusetts signals showed red and yellow together to mean \"all traffic stopped: pedestrians only\" during an exclusive pedestrian phase. That display is not part of the national MUTCD. Massachusetts discontinued it as a standard (the 2012 MassDOT amendments note the change to WALK/DON'T WALK), but Boston's Traffic Rules and Regulations still define what it means, because some older installations remain.",
  },
  {
    title: 'Exclusive pedestrian phasing',
    text: 'A 2015 Boston MPO memo noted that MassDOT primarily uses exclusive pedestrian phasing (all vehicles stop and every crosswalk gets WALK at once), without a written policy requiring it. Boston\'s 2023 policy calls for weighing concurrent phasing with protections such as leading pedestrian intervals (LPI) and leading through intervals (LTI), and for giving WALK with the parallel green wherever no vehicle movement conflicts, even at intersections that also have an exclusive phase.',
  },
  {
    title: 'Speed limits and clearance timing',
    text: 'Yellow and red clearance intervals in Massachusetts are calculated with the latest MUTCD and MassDOT guidance on calculating clearance intervals. The common ITE kinematic method gives yellow = t + v / (2a + 2Gg), with a 1.0 s reaction time and 10 ft/s² deceleration, and red clearance = (W + L) / v.',
  },
];

export const SOURCES: { label: string; url: string }[] = [
  { label: 'FHWA MUTCD, 11th Edition (2023)', url: 'https://mutcd.fhwa.dot.gov/' },
  { label: 'MassDOT: MUTCD Massachusetts Amendments', url: 'https://www.mass.gov/lists/mutcd-massachusetts-amendments' },
  { label: 'Boston Transportation Dept., Signal Operations Design Policy (May 2023)', url: 'https://www.boston.gov/sites/default/files/file/2023/05/BTD%20Signal%20Policy%205-19-2023.pdf' },
  { label: 'Boston Transportation Dept., Actuated Controller Spec (July 2024)', url: 'https://boston.gov/sites/default/files/file/2024/08/BTD-Actuated-Controller-Spec-7-30-24.pdf' },
  { label: 'Louisiana DOTD TCS No. 155, TS 2 Traffic Signal Cabinet (Feb 2025)', url: 'https://dotd.la.gov/media/4vbbafii/tcs155ts-2trafficsignalcabinet021325.pdf' },
  { label: 'Caltrans TEES Chapter 7, ATC Cabinet', url: 'https://dot.ca.gov/-/media/dot-media/programs/traffic-operations/documents/tees/202606-tees-chap-7-.pdf' },
  { label: 'ITE: ITS Cabinet / ATC 5301 standard', url: 'https://www.ite.org/technical-resources/standards/its-cabinet/' },
  { label: 'Econolite ATCC Standard datasheet (2024)', url: 'https://www.econolite.com/wp-content/uploads/2024/03/ATCC-Standard_4pg_datasheet-2024_digital.pdf' },
  { label: 'FHWA: Backplates with Retroreflective Borders', url: 'https://highways.dot.gov/safety/proven-safety-countermeasures/backplates-retroreflective-borders' },
  { label: 'Wikipedia: History of traffic lights', url: 'https://en.wikipedia.org/wiki/History_of_traffic_lights' },
  { label: 'Wikipedia: Charles Adler Jr.', url: 'https://en.wikipedia.org/wiki/Charles_Adler_Jr.' },
  { label: 'US Access Board: APS and NEMA TS 1 / TS 2 background', url: 'https://www.access-board.gov/research/prow/interfacing-aps/appendix-a/' },
  { label: 'Skies, textures, plant atlases and rock/stump/log models: CC0 assets from Poly Haven', url: 'https://polyhaven.com' },
  { label: 'Lawn, granite, aluminum and painted-metal textures: CC0 assets from ambientCG', url: 'https://ambientcg.com' },
];
