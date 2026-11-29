/**
 * @jest-environment jsdom
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { getDefaultContent } from '@admin/lib/cms/defaults';
import AdminTeamPage from './page';

jest.mock('next/navigation', () => ({
  usePathname: () => '/admin/team',
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
}));

jest.mock('@admin/components/AdminShell', () => ({
  AdminShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@admin/components/ui/ImageUploadField', () => ({
  ImageUploadField: () => <div data-testid="image-upload-field" />,
}));

describe('/admin/team ordering & persistence', () => {
  const baseAbout = getDefaultContent('about');
  const memberTemplate = {
    photo: '/images/team/joy-ahoyiza-sule.jpg',
    title: 'Team Lead',
    empire: 'Agriculture',
    empireEmoji: '🌾',
    brief: 'Short brief',
    quote: 'Short quote',
    achievement: 'Short achievement',
    bio: 'Long bio',
    hideContact: false,
  };
  const initialAbout = {
    ...baseAbout,
    team: [
      { ...memberTemplate, id: 'm1', name: 'Alice First' },
      { ...memberTemplate, id: 'm2', name: 'Bob Second' },
      { ...memberTemplate, id: 'm3', name: 'Charlie Third' },
    ],
  };

  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('allows keyboard-accessible reordering via Move up/down and persists new order on Publish', async () => {
    const savedBodies: any[] = [];
    let currentData = initialAbout;

    const jsonResponse = (payload: unknown, csrf?: string) => ({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) => (name.toLowerCase() === 'x-csrf-token' ? csrf ?? null : null),
      },
      json: async () => payload,
    });

    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/admin/content/about' && (!init?.method || init.method === 'GET')) {
        return jsonResponse(
          {
            key: 'about',
            data: currentData,
            meta: { hasDraft: false, hasUnpublishedChanges: false },
            previewPath: '/about',
          },
          'test-csrf-token'
        );
      }

      if (url === '/api/admin/content/about' && init?.method === 'PUT') {
        const parsed = JSON.parse(String(init.body));
        savedBodies.push(parsed.data);
        currentData = parsed.data;
        return jsonResponse({
          success: true,
          key: 'about',
          data: currentData,
          meta: { hasDraft: true, hasUnpublishedChanges: true },
          previewPath: '/about',
        });
      }

      if (url === '/api/admin/content/about/publish' && init?.method === 'POST') {
        return jsonResponse({
          success: true,
          key: 'about',
          data: currentData,
          meta: { hasDraft: false, hasUnpublishedChanges: false },
          previewPath: '/about',
        });
      }

      return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
    }) as jest.Mock;

    render(<AdminTeamPage />);

    await waitFor(() => {
      expect(screen.getByText('Alice First')).toBeInTheDocument();
    });

    const moveAliceUp = screen.getByRole('button', { name: 'Move Alice First up' });
    const moveBobUp = screen.getByRole('button', { name: 'Move Bob Second up' });
    const moveCharlieDown = screen.getByRole('button', { name: 'Move Charlie Third down' });

    expect(moveAliceUp).toBeDisabled();
    expect(moveCharlieDown).toBeDisabled();
    expect(moveBobUp).not.toBeDisabled();

    // Reorder: move Bob Second above Alice First
    fireEvent.click(moveBobUp);

    const cardHeadings = screen.getAllByRole('heading', { level: 3 }).map((el) => el.textContent);
    expect(cardHeadings).toEqual(['Bob Second', 'Alice First', 'Charlie Third']);

    // Publish persists the new array order through saveDraft -> publish
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

    await waitFor(() => {
      expect(savedBodies.length).toBe(1);
    });
    expect(savedBodies[0].team.map((m: { id: string }) => m.id)).toEqual(['m2', 'm1', 'm3']);
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/admin/content/about/publish',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('omits Reset to defaults and Load default team buttons for populated and empty teams', async () => {
    const mockGet = (teamData: typeof initialAbout.team) =>
      jest.fn(async () => ({
        ok: true,
        status: 200,
        headers: { get: () => 'test-csrf-token' },
        json: async () => ({
          key: 'about',
          data: { ...baseAbout, team: teamData },
          meta: { hasDraft: false, hasUnpublishedChanges: false },
          previewPath: '/about',
        }),
      })) as jest.Mock;

    global.fetch = mockGet(initialAbout.team);
    const { unmount } = render(<AdminTeamPage />);
    await waitFor(() => expect(screen.getByText('Alice First')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /Reset to defaults/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Load default team/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ Add team member' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Remove' }).length).toBe(3);
    unmount();

    global.fetch = mockGet([]);
    render(<AdminTeamPage />);
    await waitFor(() => expect(screen.getByText('No team members yet')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /Reset to defaults/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Load default team/i })).not.toBeInTheDocument();
  });
});
