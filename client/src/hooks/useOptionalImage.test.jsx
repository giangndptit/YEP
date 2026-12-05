import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useOptionalImage } from './useOptionalImage.js';

function stubImage(ok) {
  vi.stubGlobal('Image', class {
    set src(v) {
      this._src = v;
      this.naturalWidth = ok ? 120 : 0;
      setTimeout(() => (ok ? this.onload() : this.onerror()));
    }
  });
}

describe('useOptionalImage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is true only once the image really loads', async () => {
    stubImage(true);
    const { result } = renderHook(() => useOptionalImage('/assets/logo.png'));
    expect(result.current).toBe(false);
    await waitFor(() => expect(result.current).toBe(true));
  });

  it('stays false when the file is missing', async () => {
    stubImage(false);
    const { result } = renderHook(() => useOptionalImage('/assets/logo.png'));
    await new Promise((r) => setTimeout(r, 10));
    expect(result.current).toBe(false);
  });
});
