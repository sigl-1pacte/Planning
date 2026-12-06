import { describe, it, expect } from 'vitest';
import { pngScale } from '../../src/ui/exportPng.js';

describe('pngScale', () => {
  it('garde la définition voulue pour une image raisonnable', () => {
    expect(pngScale(2000, 1500, 2)).toBe(2);
  });
  it('réduit pour rester sous les limites de canevas', () => {
    expect(pngScale(12000, 1000, 2) * 12000).toBeLessThanOrEqual(16000);
    const s = pngScale(8000, 8000, 2);
    expect(8000 * s * 8000 * s).toBeLessThanOrEqual(120_000_000 + 1);
  });
});
