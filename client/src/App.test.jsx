import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('./pages/HomePage.jsx', () => ({ default: () => <p>PHONE</p> }));
vi.mock('./pages/DrawPage.jsx', () => ({ default: () => null, ProjectorPage: () => <p>PROJECTOR</p> }));
vi.mock('./pages/BossPage.jsx', () => ({ default: () => null }));
import { Home, DESKTOP_QUERY } from './App.jsx';

function stubWidth(desktop) {
  const listeners = new Set();
  const mql = { matches: desktop, addEventListener: (_e, f) => listeners.add(f), removeEventListener: (_e, f) => listeners.delete(f) };
  vi.stubGlobal('matchMedia', vi.fn((q) => { expect(q).toBe(DESKTOP_QUERY); return mql; }));
  return { mql, fire: () => listeners.forEach((f) => f()) };
}

afterEach(() => vi.unstubAllGlobals());

describe('Home route', () => {
  it('a computer gets the projector screen', () => {
    stubWidth(true);
    render(<Home />);
    expect(screen.getByText('PROJECTOR')).toBeInTheDocument();
  });

  it('a phone gets the winners list', () => {
    stubWidth(false);
    render(<Home />);
    expect(screen.getByText('PHONE')).toBeInTheDocument();
  });

  it('follows window resizes', async () => {
    const m = stubWidth(false);
    render(<Home />);
    m.mql.matches = true;
    const { act } = await import('@testing-library/react');
    act(() => m.fire());
    expect(screen.getByText('PROJECTOR')).toBeInTheDocument();
  });
});
