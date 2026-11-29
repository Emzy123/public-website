/** @jest-environment node */

import { NextRequest } from 'next/server';
import { DEFAULT_ABOUT_TEAM } from './defaults/about-data';
import { DEFAULT_ABOUT, getDefaultContent } from './defaults';
import { getCmsContent, getCmsContentForAdmin } from './repository';
import { GET as getAdminContent } from '@/app/api/admin/content/[key]/route';
import { getMongoDb } from '@/lib/db/mongodb';

jest.mock('@/lib/db/mongodb', () => ({
  getMongoDb: jest.fn(),
}));

const SEED_TEAM_NAMES = [
  'Joy Ahoyiza Sule',
  'Bamigbade Cornelius',
  'Emmanuel Ocheme',
  'Aishat Abdulaziz',
  'Peter Sule',
  'Blessing Samuel',
  'Emmanuel Omajali',
];

describe('About Team Defaults & Fallback Paths (agent/team-defaults)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('DEFAULT_ABOUT_TEAM and getDefaultContent("about").team are empty while founder defaults remain', () => {
    expect(DEFAULT_ABOUT_TEAM).toEqual([]);
    expect(DEFAULT_ABOUT.team).toEqual([]);
    expect(getDefaultContent('about').team).toEqual([]);
    expect(DEFAULT_ABOUT.founder.name).toBe('Adams Ochekwu');
  });

  it('getCmsContent("about") returns team: [] when cms_content document is missing', async () => {
    (getMongoDb as jest.Mock).mockResolvedValue({
      collection: jest.fn().mockReturnValue({
        findOne: jest.fn().mockResolvedValue(null),
      }),
    });

    const content = await getCmsContent('about');
    expect(content.team).toEqual([]);
    const serialized = JSON.stringify(content.team);
    for (const seedName of SEED_TEAM_NAMES) {
      expect(serialized).not.toContain(seedName);
    }
  });

  it('getCmsContent("about") returns team: [] when MongoDB is unavailable', async () => {
    (getMongoDb as jest.Mock).mockRejectedValue(new Error('Mongo connect ECONNREFUSED'));

    const content = await getCmsContent('about');
    expect(content.team).toEqual([]);
  });

  it('getCmsContent("about", { preview: true }) returns team: [] when doc/draft is missing and honors custom draft when set', async () => {
    (getMongoDb as jest.Mock).mockResolvedValue({
      collection: jest.fn().mockReturnValue({
        findOne: jest.fn().mockResolvedValue(null),
      }),
    });
    const previewEmpty = await getCmsContent('about', { preview: true });
    expect(previewEmpty.team).toEqual([]);

    (getMongoDb as jest.Mock).mockResolvedValue({
      collection: jest.fn().mockReturnValue({
        findOne: jest.fn().mockResolvedValue({
          key: 'about',
          data: { ...DEFAULT_ABOUT, team: [] },
          draft: { ...DEFAULT_ABOUT, team: [] },
        }),
      }),
    });
    const previewDoc = await getCmsContent('about', { preview: true });
    expect(previewDoc.team).toEqual([]);
  });

  it('GET /api/admin/content/about (and getCmsContentForAdmin) return team: [] when doc is missing or Mongo is down', async () => {
    (getMongoDb as jest.Mock).mockResolvedValue({
      collection: jest.fn().mockReturnValue({
        findOne: jest.fn().mockResolvedValue(null),
      }),
    });

    const adminState = await getCmsContentForAdmin('about');
    expect(adminState.data.team).toEqual([]);

    const req = new NextRequest('http://localhost:3000/api/admin/content/about');
    const res = await getAdminContent(req, { params: Promise.resolve({ key: 'about' }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.team).toEqual([]);
  });
});
