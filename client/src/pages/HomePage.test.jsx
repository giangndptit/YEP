import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../api.js', async () => {
  const actual = await vi.importActual('../api.js');
  return { ...actual, api: { state: vi.fn() } };
});
import { api } from '../api.js';
import HomePage from './HomePage.jsx';
import { routerFuture } from '../App.jsx';

function renderPage() {
  return render(
    <MemoryRouter future={routerFuture}>
      <HomePage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  api.state.mockResolvedValue({ winners: [] });
});

describe('HomePage', () => {
  it('has no check-in form', async () => {
    renderPage();
    await screen.findByText(/Chưa có người trúng thưởng/);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('lists winners in order', async () => {
    api.state.mockResolvedValue({ winners: ['hm.trang', 'nd.giang1'] });
    renderPage();
    const items = await screen.findAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['1hm.trang', '2nd.giang1']);
    expect(screen.queryByText(/Chưa có người trúng thưởng/)).toBeNull();
  });

  it('picks up a new winner on the next poll', async () => {
    api.state.mockResolvedValueOnce({ winners: [] }).mockResolvedValue({ winners: ['hm.trang'] });
    renderPage();
    await screen.findByText(/Chưa có người trúng thưởng/);
    expect(await screen.findByText('hm.trang', {}, { timeout: 6000 })).toBeInTheDocument();
  }, 8000);

  it('shows the logo only when /assets/logo.png exists', async () => {
    renderPage();
    await screen.findByText(/Chưa có người trúng thưởng/);
    expect(screen.queryByAltText('Samsung SDS')).toBeNull(); // jsdom never loads images
  });

  it('renders /assets/logo.png in the header when it loads', async () => {
    vi.stubGlobal('Image', class {
      set src(v) { this.naturalWidth = 100; setTimeout(() => this.onload()); }
    });
    try {
      renderPage();
      const logo = await screen.findByAltText('Samsung SDS');
      expect(logo).toHaveAttribute('src', '/assets/logo.png');
      expect(logo.closest('header')).not.toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
