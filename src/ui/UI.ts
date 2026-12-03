// DOM overlay. Layout (no overlaps):
//   top-left      brand
//   top-right     cabinet switch · light · view menu · history
//   right         guide card: step x of n, contents, details, ← back / next →
//   bottom-left   signal controller (compact; "Try it" expands the controls)
//   bottom-right  zoom + home buttons (left of the guide)
//   bottom-center a one-time hint that fades after the first interaction
import type * as THREE from 'three';
import type { App } from '../app/App';
import type { Entry } from '../app/registry';
import { infoFor } from '../content/components';
import { HISTORY, MA_NOTES, SOURCES } from '../content/history';
import { PHASE_NAMES, SimSnapshot, FaultKind, UNUSED_PHASES } from '../sim/SignalSim';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const ICON = {
  menu: '<svg viewBox="0 0 20 20" width="16" height="16"><path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  hide: '<svg viewBox="0 0 20 20" width="16" height="16"><path d="M8 5l5 5-5 5" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  show: '<svg viewBox="0 0 20 20" width="16" height="16"><path d="M12 5l-5 5 5 5" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  plus: '<svg viewBox="0 0 20 20" width="18" height="18"><path d="M10 4v12M4 10h12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  minus: '<svg viewBox="0 0 20 20" width="18" height="18"><path d="M4 10h12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  home: '<svg viewBox="0 0 20 20" width="18" height="18"><path d="M3 9.5L10 4l7 5.5M5.5 8v8h9V8" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  chevron: '<svg viewBox="0 0 20 20" width="14" height="14"><path d="M5 8l5 5 5-5" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

export class UI {
  guideOpen = false; // hidden until the user opens it or picks a part
  private menus: HTMLElement[] = [];
  private picks: Record<string, (v: string) => void> = {};
  private guide: HTMLDivElement;
  private guideBody: HTMLDivElement;
  private guideHead: HTMLDivElement;
  private guideFoot: HTMLDivElement;
  private contents: HTMLDivElement;
  private guideTab: HTMLButtonElement;
  private statusEl: HTMLDivElement | null = null;
  private tooltip: HTMLDivElement;
  private hint: HTMLDivElement;
  private viewCtl: HTMLDivElement;
  private ctrl: HTMLDivElement;
  private cells: Record<number, HTMLDivElement> = {};
  private pedCells: Record<number, HTMLDivElement> = {};
  private exclCell!: HTMLDivElement;
  private modeEl!: HTMLDivElement;
  private faultEl!: HTMLDivElement;
  private policeBtn!: HTMLButtonElement;
  private offBtn!: HTMLButtonElement;
  private seg: Record<string, HTMLDivElement> = {};
  private uiT = 0;
  private showLabels = true;
  private hotspots: { el: HTMLButtonElement; pos: () => THREE.Vector3 }[] = [];

  constructor(
    private root: HTMLElement,
    private app: App,
  ) {
    root.append(this.buildTopBar());

    // guide card
    this.guide = el('div', 'panel guide');
    this.guideHead = el('div', 'guide-head');
    this.guideBody = el('div', 'guide-body');
    this.guideFoot = el('div', 'guide-foot');
    this.contents = el('div', 'contents');
    this.guide.append(this.guideHead, this.guideBody, this.guideFoot, this.contents);
    root.append(this.guide);
    this.guideTab = el('button', 'guide-tab', `${ICON.show}<span>Guide</span>`);
    this.guideTab.onclick = () => this.setGuideOpen(true);
    root.append(this.guideTab);

    this.ctrl = this.buildController();
    root.append(this.ctrl);

    // one dropdown open at a time; click elsewhere or Esc closes it
    document.addEventListener('click', (ev) => {
      if (!(ev.target as HTMLElement).closest?.('.menu-wrap')) this.closeMenus();
    });
    document.addEventListener('keydown', (ev) => ev.key === 'Escape' && this.closeMenus());

    this.viewCtl = el('div', 'view-ctl');
    const vb = (icon: string, title: string, fn: () => void) => {
      const b = el('button', 'vbtn', icon);
      b.title = title;
      b.setAttribute('aria-label', title);
      b.onclick = fn;
      this.viewCtl.append(b);
    };
    vb(ICON.plus, 'Zoom in', () => this.app.zoom(0.7));
    vb(ICON.minus, 'Zoom out', () => this.app.zoom(1.45));
    vb(ICON.home, 'Back to the overview', () => this.app.overview());
    root.append(this.viewCtl);

    this.hint = el('div', 'hint', 'Drag to look · Scroll to zoom · Click a labeled part');
    root.append(this.hint);
    setTimeout(() => this.dismissHint(), 14000);

    this.tooltip = el('div', 'tooltip');
    root.append(this.tooltip);
    this.layout();
  }

  guideWidth() {
    return this.guide.getBoundingClientRect().width || 380;
  }

  /** The guide's resting box (ignores the slide-in transform, which may still be running). */
  guideRect(): DOMRect {
    const g = this.guide;
    return new DOMRect(g.offsetLeft, g.offsetTop, g.offsetWidth, g.offsetHeight);
  }

  topbarBottom() {
    return this.root.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
  }

  controllerRect(): DOMRect {
    return this.ctrl.getBoundingClientRect();
  }

  dismissHint() {
    this.hint.classList.add('gone');
  }

  setGuideOpen(open: boolean) {
    this.guideOpen = open;
    // on narrower screens the guide and the expanded controller can't both fit
    if (open && window.innerWidth < 1280) this.ctrl.classList.remove('expanded');
    this.layout();
    this.app.updateCenterShift();
    // phone: the guide sheet changes how much screen a close-up has, so re-frame it
    const sel = this.app.selected;
    if (window.innerWidth < window.innerHeight && sel && sel.id !== 'intersection') this.app.rig.flyTo(() => this.app.viewFor(sel), 0.6);
  }

  private closeMenus(except?: HTMLElement) {
    for (const m of this.menus) if (m !== except) m.classList.remove('open');
  }

  /** Compact dropdown: shows the current value; the list opens below. */
  private dropdown(name: string, label: string, options: [string, string][], current: string, onPick: (v: string) => void): HTMLElement {
    const wrap = el('div', 'menu-wrap');
    const btn = el('button', 'btn dd');
    btn.title = label;
    const menu = el('div', 'menu list');
    const render = (v: string) => {
      const o = options.find((x) => x[0] === v) ?? options[0];
      btn.innerHTML = `<small>${label}</small><span>${esc(o[1])}</span>${ICON.chevron}`;
      menu.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    };
    for (const [v, text] of options) {
      const b = el('button', 'opt', esc(text));
      b.dataset.v = v;
      b.onclick = () => {
        render(v);
        menu.classList.remove('open');
        onPick(v);
      };
      menu.append(b);
    }
    btn.onclick = (ev) => {
      ev.stopPropagation();
      const open = !menu.classList.contains('open');
      this.closeMenus();
      menu.classList.toggle('open', open);
    };
    this.menus.push(menu);
    this.picks[name] = render;
    render(current);
    wrap.append(btn, menu);
    return wrap;
  }

  private layout() {
    this.guide.classList.toggle('closed', !this.guideOpen);
    this.guideTab.classList.toggle('show', !this.guideOpen);
    this.root.classList.toggle('guide-closed', !this.guideOpen);
  }

  // ───────────────────────── top bar ─────────────────────────

  private segmented(name: string, options: [string, string][], current: string, onPick: (v: string) => void): HTMLDivElement {
    const wrap = el('div', 'seg');
    for (const [v, label] of options) {
      const b = el('button', v === current ? 'on' : '', label);
      b.dataset.v = v;
      b.onclick = () => {
        wrap.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
        onPick(v);
      };
      wrap.append(b);
    }
    this.seg[name] = wrap;
    return wrap;
  }

  private setSeg(name: string, v: string) {
    this.seg[name]?.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  }

  private buildTopBar(): HTMLElement {
    const bar = el('div', 'topbar');
    const brand = el('button', 'brand', `<span class="logo"><i></i><i></i><i></i></span><span><b>Traffic Signal 3D</b><small>A Massachusetts intersection</small></span>`);
    brand.title = 'Back to the overview';
    brand.onclick = () => this.app.overview();
    bar.append(brand);

    const ctl = el('div', 'controls');
    ctl.append(this.dropdown('cab', 'Cabinet', [['ts2', 'NEMA TS2'], ['atc', 'ATC']], 'ts2', (v) => this.app.setVariant(v as 'ts2' | 'atc')));
    ctl.append(this.dropdown('time', 'Light', [['day', 'Day'], ['dusk', 'Dusk'], ['night', 'Night']], 'day', (v) => this.app.setTime(v as 'day' | 'dusk' | 'night')));

    // view options
    const viewWrap = el('div', 'menu-wrap');
    const viewBtn = el('button', 'btn dd', `<small>View</small><span>Options</span>${ICON.chevron}`);
    const menu = el('div', 'menu list');
    const toggleRow = (label: string, tip: string, on: boolean, fn: (v: boolean) => void) => {
      const row = el('label', 'switch-row', `<b>${label}</b>`);
      row.title = tip;
      const input = el('input');
      input.type = 'checkbox';
      input.checked = on;
      input.onchange = () => fn(input.checked);
      row.append(input, el('span', 'switch'));
      menu.append(row);
    };
    toggleRow('Enlarge equipment', 'Signal heads, cabinet and detectors drawn bigger than real life so they are easy to see', true, (v) => this.app.setEnlarged(v));
    toggleRow('Labels', 'Floating labels on the overview', true, (v) => (this.showLabels = v));
    viewBtn.onclick = (ev) => {
      ev.stopPropagation();
      const open = !menu.classList.contains('open');
      this.closeMenus();
      menu.classList.toggle('open', open);
    };
    this.menus.push(menu);
    viewWrap.append(viewBtn, menu);
    ctl.append(viewWrap);

    const hist = el('button', 'btn', 'History');
    hist.onclick = () => {
      this.closeMenus();
      this.openHistory();
    };
    ctl.append(hist);
    bar.append(ctl);
    return bar;
  }

  syncTime(t: string) {
    this.picks.time?.(t);
  }

  syncVariant() {
    this.picks.cab?.(this.app.variant);
    this.renderContents();
  }

  // ───────────────────────── guide ─────────────────────────

  showInfo(e: Entry) {
    const info = infoFor(e.type);
    const steps = this.app.tour();
    const idx = this.app.stepIndex();
    const step = steps[idx];
    const onStep = step?.id === e.id || this.app.registry.get(step?.id)?.type === e.type;

    // header: chapter + step counter + contents + hide
    this.guideHead.innerHTML = '';
    const where = el('div', 'where');
    const chapter = step?.chapter === 'cabinet' ? (this.app.variant === 'ts2' ? 'Inside the NEMA TS2 cabinet' : 'Inside the ATC cabinet') : 'On the street';
    where.append(el('span', 'chapter', chapter), el('span', 'count', `${String(idx + 1).padStart(2, '0')} / ${steps.length}`));
    const progress = el('div', 'progress');
    progress.append(el('i', '', ''));
    (progress.firstChild as HTMLElement).style.width = `${((idx + 1) / steps.length) * 100}%`;
    progress.style.setProperty('--steps', String(steps.length)); // one tick per step
    const tools = el('div', 'tools');
    const cBtn = el('button', 'icon-btn', ICON.menu);
    cBtn.title = 'Contents';
    cBtn.onclick = () => this.toggleContents();
    const hBtn = el('button', 'icon-btn', ICON.hide);
    hBtn.title = 'Hide the guide';
    hBtn.onclick = () => this.setGuideOpen(false);
    tools.append(cBtn, hBtn);
    this.guideHead.append(where, tools, progress);

    // body
    const body = this.guideBody;
    body.innerHTML = '';
    body.scrollTop = 0;
    body.append(el('h2', '', esc(info.title)));
    if (e.label && e.label !== info.title && e.id !== 'intersection') body.append(el('div', 'instance', esc(e.label)));
    body.append(el('p', 'summary', esc(info.summary)));
    this.statusEl = null;
    if (e.status) {
      this.statusEl = el('div', 'status');
      body.append(this.statusEl);
    }
    if (e.actions?.length) {
      const acts = el('div', 'actions');
      for (const a of e.actions) {
        const b = el('button', 'btn accent', esc(a.label));
        b.onclick = a.run;
        acts.append(b);
      }
      body.append(acts);
    }
    if (e.container) body.append(el('div', 'note', 'Doors open: click any part inside, or press <b>Next</b>.'));
    if (e.id === 'intersection') {
      body.append(
        el(
          'div',
          'start',
          `<b>How to explore</b><ol><li><b>Next</b> walks through the system, or click any labeled part.</li><li>Click the <b>cabinet</b> to open its doors.</li><li>The <b>controller</b> (bottom left) runs live.</li></ol>`,
        ),
      );
    }
    const section = (title: string, cls = '') => {
      const s = el('section', cls);
      s.append(el('h3', '', title));
      body.append(s);
      return s;
    };
    section('What it does').append(el('p', '', esc(info.what)));
    if (info.ma) section('In Massachusetts', 'ma').append(el('p', '', esc(info.ma)));
    // the deeper material folds away so each page starts short
    const fold = (title: string, node: HTMLElement) => {
      const d = el('details', 'more');
      d.append(el('summary', '', title), node);
      body.append(d);
    };
    if (info.details?.length) {
      const ul = el('ul');
      info.details.forEach((d) => ul.append(el('li', '', esc(d))));
      fold('How it works', ul);
    }
    if (info.lookFor?.length) {
      const ul = el('ul');
      info.lookFor.forEach((d) => ul.append(el('li', '', esc(d))));
      fold('What to look for', ul);
    }
    if (info.history) fold('History', el('p', '', esc(info.history)));
    const others = this.app.registry.ofType(e.type).filter((o) => o.variant === undefined || o.variant === this.app.variant);
    if (others.length > 1) {
      const d = el('details', 'more');
      d.append(el('summary', '', `Others in the model (${others.length - 1})`));
      const wrap = el('div', 'chips');
      for (const o of others) {
        const b = el('button', 'chip' + (o.id === e.id ? ' on' : ''), esc(o.label));
        b.onclick = () => this.app.select(o.id);
        wrap.append(b);
      }
      d.append(wrap);
      body.append(d);
    }
    if (info.standards?.length) {
      const d = el('details', 'more');
      d.append(el('summary', '', 'Sources'));
      const ul = el('ul', 'refs');
      info.standards.forEach((s) => ul.append(el('li', '', esc(s))));
      d.append(ul);
      body.append(d);
    }

    // footer: back / next
    this.guideFoot.innerHTML = '';
    const prevStep = idx > 0 ? steps[idx - (onStep ? 1 : 0)] : null;
    const nextStep = idx < steps.length - 1 ? steps[idx + 1] : null;
    const prev = el('button', 'nav prev', prevStep ? `<small>Back</small><span>${esc(prevStep.title)}</span>` : '<small>Back</small><span>Start</span>');
    prev.disabled = !prevStep;
    prev.onclick = () => (prevStep ? this.app.select(prevStep.id) : undefined);
    const next = el('button', 'nav next', nextStep ? `<small>Next</small><span>${esc(nextStep.title)}</span>` : '<small>Done</small><span>Back to overview</span>');
    next.onclick = () => (nextStep ? this.app.select(nextStep.id) : this.app.overview());
    this.guideFoot.append(prev, next);

    this.contents.classList.remove('open');
    this.renderContents();
    if (!this.guideOpen && e.id !== 'intersection') this.setGuideOpen(true);
  }

  private toggleContents() {
    this.renderContents();
    this.contents.classList.toggle('open');
  }

  private renderContents() {
    const steps = this.app.tour();
    const cur = this.app.stepIndex();
    this.contents.innerHTML = '';
    const head = el('div', 'contents-head', '<b>Contents</b>');
    const close = el('button', 'icon-btn', '×');
    close.onclick = () => this.contents.classList.remove('open');
    head.append(close);
    this.contents.append(head);
    const list = el('div', 'contents-list');
    let lastChapter = '';
    steps.forEach((s, i) => {
      if (s.chapter !== lastChapter) {
        lastChapter = s.chapter;
        list.append(el('div', 'contents-cat', s.chapter === 'street' ? 'On the street' : this.app.variant === 'ts2' ? 'Inside the NEMA TS2 cabinet' : 'Inside the ATC cabinet'));
      }
      const b = el('button', 'contents-item' + (i === cur ? ' on' : ''), `<span class="t">${esc(s.title)}</span><span class="lead"></span><span class="n">${i + 1}</span>`);
      b.onclick = () => this.app.select(s.id);
      list.append(b);
    });
    this.contents.append(list);
  }

  // ───────────────────────── hotspots ─────────────────────────

  addHotspot(text: string, sub: string | null, id: () => string, pos: () => THREE.Vector3) {
    const b = el('button', 'hotspot', `<span class="pin"></span><span class="txt">${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>`);
    b.onclick = () => this.app.select(id());
    this.root.append(b);
    this.hotspots.push({ el: b, pos });
  }

  updateHotspots(camera: THREE.PerspectiveCamera) {
    const show = this.showLabels && this.app.selected?.id === 'intersection' && !this.app.rig.flying;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const rightLimit = W - (this.guideOpen ? this.guideWidth() + 24 : 0);
    const ctrlRect = this.ctrl.getBoundingClientRect();
    for (const h of this.hotspots) {
      if (!show) {
        h.el.classList.remove('show');
        continue;
      }
      const p = h.pos().project(camera);
      const x = ((p.x + 1) / 2) * W;
      const y = ((1 - p.y) / 2) * H;
      const underCtrl = x < ctrlRect.right && y > ctrlRect.top;
      const visible = p.z < 1 && x > 10 && x < rightLimit - 120 && y > 70 && y < H - 10 && !underCtrl;
      h.el.classList.toggle('show', visible);
      if (visible) h.el.style.transform = `translate(${x}px, ${y}px)`;
    }
  }

  // ───────────────────────── signal controller panel ─────────────────────────

  private buildController(): HTMLDivElement {
    const p = el('div', 'panel ctrl minimized');
    const head = el('div', 'ctrl-head');
    this.modeEl = el('div', 'mode');
    const title = el('div', 'ctrl-title', '<b>Signal controller</b><span class="live">LIVE</span>');
    const min = el('button', 'icon-btn small', ICON.plus);
    min.title = 'Expand';
    min.setAttribute('aria-label', 'Minimize the signal controller');
    min.onclick = () => {
      const m = p.classList.toggle('minimized');
      min.innerHTML = m ? ICON.plus : ICON.minus;
      min.title = m ? 'Expand' : 'Minimize';
      this.app.updateCenterShift();
    };
    head.append(title, this.modeEl, min);
    p.append(head);

    const grid = el('div', 'rb');
    grid.append(el('div', 'rb-label'), el('div', 'rb-side', 'Main St'), el('div', 'rb-bar'), el('div', 'rb-side', 'Elm St'));
    for (const [name, phases] of [
      ['Ring 1', [1, 2, 3, 4]],
      ['Ring 2', [5, 6, 7, 8]],
    ] as [string, number[]][]) {
      grid.append(el('div', 'rb-label', name));
      const left = el('div', 'rb-pair');
      const right = el('div', 'rb-pair');
      phases.forEach((ph, i) => {
        const unused = UNUSED_PHASES.has(ph);
        const short = PHASE_NAMES[ph].replace('through', 'thru').replace(' (all moves)', ' all');
        const c = el('div', 'phase', `<b>Φ${ph}</b><small>${unused ? 'not used' : short}</small><em></em>`);
        c.title = unused ? `Phase ${ph} is not used: Elm St has no left-turn lane, so its left turns yield on the green ball` : `Phase ${ph}: ${PHASE_NAMES[ph]}`;
        this.cells[ph] = c;
        (i < 2 ? left : right).append(c);
      });
      grid.append(left, el('div', 'rb-bar'), right);
    }
    p.append(grid);
    const peds = el('div', 'peds');
    peds.append(el('span', 'peds-label', 'Walk'));
    for (const ph of [2, 6, 4, 8]) {
      const c = el('div', 'ped', `P${ph}`);
      c.title = `Pedestrian phase ${ph}`;
      this.pedCells[ph] = c;
      peds.append(c);
    }
    this.exclCell = el('div', 'ped excl', 'All-walk');
    peds.append(this.exclCell);
    p.append(peds);
    this.faultEl = el('div', 'fault');
    p.append(this.faultEl);

    // "Try it" expander
    const tryBtn = el('button', 'try', `<span>Try it</span>${ICON.chevron}`);
    const body = el('div', 'try-body');
    tryBtn.onclick = () => {
      const open = p.classList.toggle('expanded');
      if (open && window.innerWidth < 1280 && this.guideOpen) this.setGuideOpen(false);
      this.app.updateCenterShift();
    };
    p.append(tryBtn, body);

    const sim = this.app.sim;
    const row = (label: string) => {
      const r = el('div', 'trow');
      r.append(el('span', 'tlabel', label));
      body.append(r);
      return r;
    };
    const btn = (r: HTMLElement, label: string, fn: () => void, cls = 'btn small') => {
      const b = el('button', cls, label);
      b.onclick = fn;
      r.append(b);
      return b;
    };
    const rPed = row('Walk');
    rPed.append(
      this.segmented('ped', [['concurrent', 'With traffic'], ['exclusive', 'All-walk']], 'concurrent', (v) => sim.setPedMode(v as 'concurrent' | 'exclusive')),
    );
    this.seg['ped'].classList.add('small');
    const r2 = row('Call');
    btn(r2, 'Ped button', () => sim.pushButton([2, 4, 6, 8][Math.floor(Math.random() * 4)]));
    btn(r2, 'Elm St car', () => sim.placeCall(Math.random() < 0.5 ? 4 : 8));
    btn(r2, 'Left-turn car', () => sim.placeCall(Math.random() < 0.5 ? 1 : 5));
    const r3 = row('Police');
    this.policeBtn = btn(r3, 'Flash', () => sim.policeFlash(sim.mode !== 'police-flash'));
    this.offBtn = btn(r3, 'Signals off', () => sim.signalsOff(sim.mode !== 'signals-off'));
    const fp = this.segmented('flash', [['all-red', 'All red'], ['yellow-main', 'Yellow Main']], 'all-red', (v) => (sim.flashPattern = v as 'all-red' | 'yellow-main'));
    fp.classList.add('small');
    r3.append(fp);
    const r4 = row('Faults');
    const fault = (k: FaultKind, label: string) => btn(r4, label, () => sim.injectFault(k), 'btn small warn');
    fault('conflict', 'Conflict');
    fault('red-fail', 'Red out');
    fault('short-yellow', 'Short yellow');
    btn(r4, 'Reset', () => sim.resetMonitor());
    const r1 = row('Clock');
    const pause = btn(r1, 'Pause', () => {
      this.app.paused = !this.app.paused;
      pause.textContent = this.app.paused ? 'Play' : 'Pause';
    });
    const speeds = el('div', 'seg small');
    for (const s of [1, 2, 5]) {
      const b = el('button', s === 1 ? 'on' : '', `${s}×`);
      b.onclick = () => {
        sim.speed = s;
        speeds.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      };
      speeds.append(b);
    }
    r1.append(speeds);
    const auto = btn(r1, 'Walkers on', () => {
      sim.autoDemand = !sim.autoDemand;
      auto.textContent = `Walkers ${sim.autoDemand ? 'on' : 'off'}`;
    });
    body.append(el('p', 'legend', 'Blue dot = a car or walker waiting. Main and Elm never share a green.'));
    return p;
  }

  update(snap: SimSnapshot) {
    if (this.statusEl && this.app.selected?.status) {
      const s = this.app.selected.status();
      if (s !== null && this.statusEl.textContent !== s) this.statusEl.textContent = s;
    }
    if (--this.uiT > 0) return;
    this.uiT = 3;
    for (let ph = 1; ph <= 8; ph++) {
      const c = this.cells[ph];
      const iv = snap.phases[ph];
      if (UNUSED_PHASES.has(ph)) {
        c.dataset.iv = 'unused';
        continue;
      }
      const fya = ph % 2 === 1 && snap.fyaActive[ph];
      c.dataset.iv = snap.mode !== 'normal' ? (snap.mode === 'signals-off' ? 'off' : 'flash') : fya ? 'fya' : iv;
      c.classList.toggle('call', !!snap.calls[ph] && iv === 'R' && snap.mode === 'normal');
      c.querySelector('em')!.textContent = iv === 'G' || iv === 'Y' ? `${snap.phaseTimer[ph].toFixed(0)}s` : fya ? 'FYA' : '';
    }
    for (const ph of [2, 4, 6, 8]) {
      const c = this.pedCells[ph];
      const iv = snap.peds[ph];
      c.dataset.iv = iv;
      c.textContent = iv === 'FDW' ? `P${ph} · ${snap.pedCountdown[ph]}` : `P${ph}`;
      c.classList.toggle('call', !!snap.pedCalls[ph]);
    }
    const ex = snap.group === 'X' && snap.mode === 'normal';
    this.exclCell.style.display = snap.pedMode === 'exclusive' ? '' : 'none';
    this.exclCell.dataset.iv = ex ? snap.peds[2] : 'DW';
    this.exclCell.textContent = ex ? (snap.peds[2] === 'WALK' ? 'ALL WALK' : snap.peds[2] === 'FDW' ? `All-walk · ${snap.pedCountdown[2]}` : 'All-walk ending') : snap.exclusiveCall ? 'All-walk: requested' : 'All-walk';
    this.exclCell.classList.toggle('call', snap.exclusiveCall);
    const label: Record<string, string> = {
      normal: snap.group === 'X' ? 'All-walk: every car has red' : snap.group === 'A' ? 'Main St has the green' : 'Elm St has the green',
      'mmu-flash': 'Flashing: the monitor caught a fault',
      'police-flash': 'Flashing: police switch',
      'startup-flash': 'Starting up (flash)',
      'signals-off': 'Signals off (police switch)',
    };
    this.modeEl.innerHTML = `<span class="dot ${snap.mode}"></span>${label[snap.mode]}`;
    this.faultEl.innerHTML = snap.fault
      ? `<b>${esc(snap.fault.split(':')[0])}</b> ${esc((snap.fault.split(':')[1] ?? '').trim())}. Flashing until reset. <button class="link" data-go>Monitor →</button>`
      : '';
    this.faultEl.classList.toggle('on', !!snap.fault);
    const go = this.faultEl.querySelector<HTMLButtonElement>('[data-go]');
    if (go) go.onclick = () => this.app.select(this.app.variant === 'ts2' ? 'ts2-mmu' : 'atc-cmu');
    this.policeBtn.classList.toggle('on', snap.mode === 'police-flash');
    this.offBtn.classList.toggle('on', snap.mode === 'signals-off');
    this.setSeg('ped', snap.pedMode);
  }

  // ───────────────────────── tooltip ─────────────────────────

  setTooltip(text: string | null) {
    this.tooltip.textContent = text ?? '';
    this.tooltip.classList.toggle('show', !!text);
  }
  moveTooltip(x: number, y: number) {
    this.tooltip.style.transform = `translate(${x + 16}px, ${y + 14}px)`;
  }

  // ───────────────────────── history modal ─────────────────────────

  private openHistory() {
    const overlay = el('div', 'modal-bg');
    const m = el('div', 'modal');
    const close = el('button', 'icon-btn close', '×');
    const shut = () => {
      overlay.remove();
      document.removeEventListener('keydown', onKey);
    };
    const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && shut();
    document.addEventListener('keydown', onKey);
    close.onclick = shut;
    overlay.onclick = (ev) => ev.target === overlay && shut();
    m.append(close, el('h2', '', 'A short history of the traffic signal'));
    const tl = el('div', 'timeline');
    for (const h of HISTORY) {
      const item = el('div', `tl-item ${h.tag ? 'tag-' + h.tag.toLowerCase() : ''}`);
      item.append(el('div', 'tl-year', esc(h.year)), el('div', 'tl-text', `<b>${esc(h.title)}</b><p>${esc(h.text)}</p>`));
      tl.append(item);
    }
    m.append(tl, el('h2', '', 'Massachusetts notes'));
    for (const n of MA_NOTES) m.append(el('div', 'ma-note', `<b>${esc(n.title)}</b><p>${esc(n.text)}</p>`));
    m.append(el('h2', '', 'Sources'));
    const ul = el('ul', 'refs');
    for (const s of SOURCES) ul.append(el('li', '', `<a href="${s.url}" target="_blank" rel="noopener">${esc(s.label)}</a>`));
    m.append(ul, el('p', 'fineprint', "Where a number comes from one agency's specification rather than a national standard, the fact sheets say so. Agencies vary; always check the governing spec for a real project."));
    overlay.append(m);
    this.root.append(overlay);
  }
}
