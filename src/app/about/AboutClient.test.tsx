/**
 * @jest-environment jsdom
 */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { getDefaultContent } from '@admin/lib/cms/defaults';
import AboutClient from './AboutClient';

jest.mock('next/image', () => ({
  __esModule: true,
  default: (props: React.ImgHTMLAttributes<HTMLImageElement> & { fill?: boolean }) => {
    const { fill: _fill, ...imgProps } = props;
    // eslint-disable-next-line @next/next/no-img-element
    return <img {...imgProps} alt={props.alt ?? ''} />;
  },
}));

describe('AboutClient — Team Cards & Modal (agent/team-cards)', () => {
  const baseAbout = getDefaultContent('about');

  it('hides empty or whitespace-only Quote, Brief, Achievement, Bio, and Focus tags on card and modal', () => {
    const about = {
      ...baseAbout,
      team: [
        {
          id: 'blank-member',
          photo: '/images/team/joy-ahoyiza-sule.jpg',
          name: 'Blank Fields Tester',
          title: 'Coordinator',
          empire: '   ',
          empireEmoji: '  ',
          brief: '   ',
          quote: '   ',
          achievement: '   ',
          bio: '   ',
          hideContact: false,
        },
        {
          id: 'full-member',
          photo: '/images/team/peter-sule.jpg',
          name: 'Populated Tester',
          title: 'Director',
          empire: 'Food & Processing',
          empireEmoji: '🌾',
          brief: 'Short populated brief.',
          quote: 'Populated leadership quote.',
          achievement: 'Populated key achievement.',
          bio: 'Populated full bio text.',
          hideContact: false,
        },
      ],
    };

    render(
      <AboutClient
        content={about}
        whatsappUrl="https://wa.me/2348000000000"
        whatsappDisplay="+234 800 000 0000"
      />
    );

    const blankCard = screen.getByText('Blank Fields Tester').closest('button')!;
    expect(blankCard).toBeInTheDocument();
    // No empty quotation marks or empty tags on card
    expect(blankCard.textContent).not.toContain('\u201c\u201d');
    expect(blankCard.textContent).not.toContain('“”');
    expect(blankCard.querySelector('.line-clamp-2')).toBeNull();
    // Hover brief paragraph is omitted when brief is blank after trim
    const hoverTextEls = blankCard.querySelectorAll('.group-hover\\:opacity-100 p');
    expect(hoverTextEls).toHaveLength(1); // only "View Profile"

    // Open full profile modal for Blank Fields Tester (scope assertions to dialog so Founder section doesn't collide)
    fireEvent.click(blankCard);
    const blankDialog = screen.getByRole('dialog', { name: 'Blank Fields Tester profile' });
    expect(within(blankDialog).queryByRole('heading', { name: 'About' })).not.toBeInTheDocument();
    expect(within(blankDialog).queryByRole('heading', { name: 'Key Achievement' })).not.toBeInTheDocument();
    expect(blankDialog.textContent).not.toContain('“”');

    // Close modal and open Populated Tester to verify non-empty fields still render
    fireEvent.click(within(blankDialog).getByRole('button', { name: 'Close' }));
    const fullCard = screen.getByText('Populated Tester').closest('button')!;
    expect(fullCard.textContent).toContain('Short populated brief.');
    expect(fullCard.textContent).toContain('“Populated leadership quote.”');
    fireEvent.click(fullCard);
    const fullDialog = screen.getByRole('dialog', { name: 'Populated Tester profile' });
    expect(within(fullDialog).getByRole('heading', { name: 'About' })).toBeInTheDocument();
    expect(within(fullDialog).getByText('Populated full bio text.')).toBeInTheDocument();
    expect(within(fullDialog).getByRole('heading', { name: 'Key Achievement' })).toBeInTheDocument();
    expect(within(fullDialog).getByText('Populated key achievement.')).toBeInTheDocument();
  });

  it('renders custom focus area "Media & Design" as-is without substituting Cross-Pillar: Social Impact', () => {
    const about = {
      ...baseAbout,
      team: [
        {
          id: 'media-member',
          photo: '/images/team/aishat-abdulaziz.jpeg',
          name: 'Media Designer',
          title: 'Visual Lead',
          empire: 'Media & Design',
          empireEmoji: '🎬',
          brief: 'Designs visual campaigns.',
          quote: '',
          achievement: '',
          bio: '',
          hideContact: false,
        },
        {
          id: 'pillar-member',
          photo: '/images/team/joy-ahoyiza-sule.jpg',
          name: 'Pillar Lead',
          title: 'Ops Lead',
          empire: 'Food & Processing',
          empireEmoji: '🌾',
          brief: 'Agro ops.',
          quote: '',
          achievement: '',
          bio: '',
          hideContact: false,
        },
      ],
    };

    render(
      <AboutClient
        content={about}
        whatsappUrl="https://wa.me/2348000000000"
        whatsappDisplay="+234 800 000 0000"
      />
    );

    const mediaCard = screen.getByText('Media Designer').closest('button')!;
    expect(within(mediaCard).getByText('Media & Design')).toBeInTheDocument();
    expect(mediaCard.textContent).not.toContain('Cross-Pillar: Social Impact');

    // Modal also shows Media & Design verbatim
    fireEvent.click(mediaCard);
    const mediaDialog = screen.getByRole('dialog', { name: 'Media Designer profile' });
    expect(within(mediaDialog).getByText('Media & Design')).toBeInTheDocument();
    expect(mediaDialog.textContent).not.toContain('Cross-Pillar: Social Impact');
    fireEvent.click(within(mediaDialog).getByRole('button', { name: 'Close' }));

    // Known pillar mapping behavior unchanged
    const pillarCard = screen.getByText('Pillar Lead').closest('button')!;
    expect(within(pillarCard).getByText('Agriculture')).toBeInTheDocument();
  });

  it('renders team cards strictly in configured CMS array order', () => {
    const templateMember = {
      photo: '/images/team/joy-ahoyiza-sule.jpg',
      title: 'Lead',
      empire: 'Agriculture',
      empireEmoji: '🌾',
      brief: 'Brief.',
      quote: 'Quote.',
      achievement: 'Achievement.',
      bio: 'Bio.',
      hideContact: false,
    };
    const about = {
      ...baseAbout,
      team: [
        { ...templateMember, id: 'first-in-order', name: 'Ordered First Member' },
        { ...templateMember, id: 'second-in-order', name: 'Ordered Second Member' },
        { ...templateMember, id: 'third-in-order', name: 'Ordered Third Member' },
      ],
    };

    render(
      <AboutClient
        content={about}
        whatsappUrl="https://wa.me/2348000000000"
        whatsappDisplay="+234 800 000 0000"
      />
    );

    const cardNames = screen
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent)
      .filter((t) => t?.startsWith('Ordered '));

    expect(cardNames).toEqual([
      'Ordered First Member',
      'Ordered Second Member',
      'Ordered Third Member',
    ]);
  });

  it('hides the entire Leadership Team section (including headings) when team is empty', () => {
    const emptyTeamAbout = {
      ...baseAbout,
      team: [],
    };

    render(
      <AboutClient
        content={emptyTeamAbout}
        whatsappUrl="https://wa.me/2348000000000"
        whatsappDisplay="+234 800 000 0000"
      />
    );

    expect(screen.queryByText('The Builders')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Leadership Team' })).not.toBeInTheDocument();
    expect(screen.queryByText('Click any card to read the full profile.')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Meet Our Founder' })).toBeInTheDocument();
  });
});
