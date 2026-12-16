export interface LayoutPref {
  timeline: number;
  dock: number;
  focus: boolean;
  tuned: boolean;
}

const KEY = "headbop-layout-v1";

export const PHONE_TIMELINE = 96;
export const PHONE_DOCK = 260;
export const DESK_TIMELINE = 176;

const TOP = 46;
const TRANSPORT = 41;
const SPLIT = 28;

export const LAYOUT_DEFAULT: LayoutPref = {
  timeline: PHONE_TIMELINE,
  dock: PHONE_DOCK,
  focus: false,
  tuned: false,
};

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

export function loadLayout(): LayoutPref {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...LAYOUT_DEFAULT };
    const parsed = JSON.parse(raw) as Partial<LayoutPref>;
    let dock = clamp(Number(parsed.dock) || PHONE_DOCK, 0, 560);
    if (dock === 128 || dock === 150 || dock === 168) dock = PHONE_DOCK;
    return {
      timeline: clamp(Number(parsed.timeline) || PHONE_TIMELINE, 72, 360),
      dock,
      focus: false,
      tuned: Boolean(parsed.tuned),
    };
  } catch {
    return { ...LAYOUT_DEFAULT };
  }
}

export function saveLayout(pref: LayoutPref) {
  const { timeline, dock, tuned } = pref;
  localStorage.setItem(KEY, JSON.stringify({ timeline, dock, tuned }));
}

/** Timeline and dock sizes stay independent. The preview absorbs whatever is left. */
export function fitLayout(pref: LayoutPref, height: number, wide: boolean): LayoutPref {
  if (pref.focus) return pref;
  const base = pref.tuned
    ? pref
    : { ...pref, timeline: wide ? DESK_TIMELINE : PHONE_TIMELINE, dock: wide ? 320 : PHONE_DOCK };

  let timeline = clamp(base.timeline, 72, 340);
  let dock = clamp(base.dock, 0, 560);

  if (wide) {
    const flexible = Math.max(0, height - TOP - TRANSPORT - SPLIT);
    const minPreview = Math.max(220, Math.round(height * 0.42));
    const maxTimeline = Math.max(110, flexible - minPreview);
    return { ...base, timeline: clamp(timeline, 110, Math.max(110, maxTimeline)), dock };
  }

  const flexible = Math.max(0, height - TOP - TRANSPORT - SPLIT * 2);
  const minPreview = Math.max(140, Math.round(height * 0.28));
  let over = timeline + dock - (flexible - minPreview);
  if (over > 0) {
    const cutDock = Math.min(over, dock);
    dock -= cutDock;
    over -= cutDock;
    timeline = Math.max(72, timeline - over);
  }
  return { ...base, timeline, dock };
}

export function displayedLayout(pref: LayoutPref, height: number, wide: boolean) {
  return fitLayout(pref, height, wide);
}

export function nudgePreview(pref: LayoutPref, dy: number, _wide: boolean): LayoutPref {
  return { ...pref, tuned: true, timeline: clamp(pref.timeline - dy, 72, 340) };
}

export function nudgeDock(pref: LayoutPref, dy: number): LayoutPref {
  return { ...pref, tuned: true, dock: clamp(pref.dock - dy, 0, 560) };
}
