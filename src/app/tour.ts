// The guided tour: the main parts of the traffic control system, in the order
// a person would naturally explain them, from the street into the cabinet.
export interface Step {
  id: string;
  title: string;
  chapter: 'street' | 'cabinet';
}

const STREET: Step[] = [
  { id: 'intersection', title: 'The big picture', chapter: 'street' },
  { id: 'head-thru-0', title: 'Vehicle signal heads', chapter: 'street' },
  { id: 'head-fya-0', title: 'Flashing yellow arrow', chapter: 'street' },
  { id: 'ped-a-0', title: 'Pedestrian signals', chapter: 'street' },
  { id: 'aps-a-0', title: 'Push buttons (APS)', chapter: 'street' },
  { id: 'loop-0', title: 'Loop detectors', chapter: 'street' },
  { id: 'cam-1', title: 'Video detection', chapter: 'street' },
  { id: 'radar-2', title: 'Radar detection', chapter: 'street' },
  { id: 'evp-0', title: 'Emergency preemption', chapter: 'street' },
  { id: 'service', title: 'Power service', chapter: 'street' },
];

const TS2: Step[] = [
  { id: 'cabinet-ts2', title: 'The controller cabinet', chapter: 'cabinet' },
  { id: 'ts2-controller', title: 'Controller', chapter: 'cabinet' },
  { id: 'ts2-mmu', title: 'Malfunction management unit', chapter: 'cabinet' },
  { id: 'ts2-power-supply', title: 'Cabinet power supply', chapter: 'cabinet' },
  { id: 'ts2-rack-1', title: 'Detector rack', chapter: 'cabinet' },
  { id: 'ts2-comms', title: 'Communications', chapter: 'cabinet' },
  { id: 'ts2-load-bay', title: 'Load bay', chapter: 'cabinet' },
  { id: 'ts2-ls-2', title: 'Load switches', chapter: 'cabinet' },
  { id: 'ts2-flasher', title: 'Flasher', chapter: 'cabinet' },
  { id: 'ts2-ftr', title: 'Flash transfer relays', chapter: 'cabinet' },
  { id: 'ts2-field-terminals', title: 'Field terminals', chapter: 'cabinet' },
  { id: 'ts2-detector-panel', title: 'Detector panel', chapter: 'cabinet' },
  { id: 'ts2-power-panel', title: 'Power panel', chapter: 'cabinet' },
  { id: 'ts2-police', title: 'Police panel', chapter: 'cabinet' },
];

const ATC: Step[] = [
  { id: 'cabinet-atc', title: 'The controller cabinet', chapter: 'cabinet' },
  { id: 'atc-controller', title: 'ATC controller', chapter: 'cabinet' },
  { id: 'atc-cmu', title: 'Cabinet monitor unit', chapter: 'cabinet' },
  { id: 'atc-output', title: 'Output assembly', chapter: 'cabinet' },
  { id: 'atc-hdsp-1', title: 'High-density switch packs', chapter: 'cabinet' },
  { id: 'atc-input-1', title: 'Input assembly', chapter: 'cabinet' },
  { id: 'atc-siu-9', title: 'Serial interface units', chapter: 'cabinet' },
  { id: 'atc-adu', title: 'Auxiliary display unit', chapter: 'cabinet' },
  { id: 'atc-ps', title: 'Cabinet power supply', chapter: 'cabinet' },
  { id: 'atc-service', title: 'Service assembly', chapter: 'cabinet' },
  { id: 'atc-poe', title: 'Network switch', chapter: 'cabinet' },
  { id: 'atc-fota', title: 'Output terminations (rear)', chapter: 'cabinet' },
  { id: 'atc-ftr', title: 'Flash transfer relays', chapter: 'cabinet' },
  { id: 'atc-fita-1', title: 'Input terminations (rear)', chapter: 'cabinet' },
  { id: 'atc-police', title: 'Police panel', chapter: 'cabinet' },
];

export function tourSteps(variant: 'ts2' | 'atc'): Step[] {
  return [...STREET, ...(variant === 'ts2' ? TS2 : ATC)];
}
