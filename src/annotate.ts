/**
 * Annotation geometry: pure, DOM-free helpers shared by the popup board and tests.
 *
 * All annotation coordinates are stored in the screenshot's natural pixels
 * (naturalWidth/naturalHeight), never in displayed CSS pixels.
 */

export type Annotation =
  | { type: 'rect'; x: number; y: number; w: number; h: number; color: string }
  | { type: 'arrow'; x1: number; y1: number; x2: number; y2: number; color: string }
  | { type: 'text'; x: number; y: number; text: string; color: string };

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Normalize two corners into a positive-width/height rect. */
export function normalizeRect(x1: number, y1: number, x2: number, y2: number): Rect {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1),
  };
}

export interface ArrowWing {
  hx1: number;
  hy1: number;
  hx2: number;
  hy2: number;
}

/**
 * Compute the two back-wing points of an arrow head at (x2, y2), pointing from
 * (x1, y1). `size` is the head length in natural pixels.
 */
export function arrowWings(x1: number, y1: number, x2: number, y2: number, size: number): ArrowWing {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const wing = Math.PI / 7;
  return {
    hx1: x2 - size * Math.cos(angle - wing),
    hy1: y2 - size * Math.sin(angle - wing),
    hx2: x2 - size * Math.cos(angle + wing),
    hy2: y2 - size * Math.sin(angle + wing),
  };
}

/** Convert a pointer position in CSS pixels to natural pixels. */
export function toNatural(
  clientX: number,
  clientY: number,
  clientW: number,
  clientH: number,
  naturalW: number,
  naturalH: number,
): { x: number; y: number } {
  return {
    x: clientW > 0 ? (clientX / clientW) * naturalW : 0,
    y: clientH > 0 ? (clientY / clientH) * naturalH : 0,
  };
}

/** Round to 1 decimal to keep stored annotations compact. */
export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
