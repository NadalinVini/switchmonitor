/** Códigos MCCS de seleção de entrada (VCP 0x60). */
const LABELS: Record<number, string> = {
  0x01: 'VGA 1',
  0x02: 'VGA 2',
  0x03: 'DVI 1',
  0x04: 'DVI 2',
  0x0f: 'DisplayPort 1',
  0x10: 'DisplayPort 2',
  0x11: 'HDMI 1',
  0x12: 'HDMI 2',
  0x1b: 'USB-C',
};

export const DEFAULT_INPUTS = [0x0f, 0x10, 0x11, 0x12];

export function inputLabel(code: number | null | undefined): string {
  if (code === null || code === undefined) return '—';
  return LABELS[code] ?? `0x${code.toString(16).toUpperCase().padStart(2, '0')}`;
}

export function inputShort(code: number): string {
  return inputLabel(code).replace('DisplayPort', 'DP');
}
