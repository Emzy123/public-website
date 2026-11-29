/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { GET as getVerify } from '@/app/api/verify/[memberId]/route';
import MemberVerificationPage, { generateMetadata } from './[memberId]/page';
import * as memberIdModule from '@/lib/members/member-id';
import * as rateLimit from '@/lib/security/rate-limit-unified';
import { HeadersAdapter } from 'next/dist/server/web/spec-extension/adapters/headers';
import { headers } from 'next/headers';

const mockPermanentRedirect = jest.fn();
jest.mock('next/navigation', () => ({
  permanentRedirect: (...args: any[]) => mockPermanentRedirect(...args),
}));

jest.mock('next/headers', () => ({
  headers: jest.fn(),
}));
jest.mock('@/lib/members/member-id');
jest.mock('@/lib/security/rate-limit-unified', () => {
  const actual = jest.requireActual('@/lib/security/rate-limit-unified');
  return {
    ...actual,
    enforceRateLimit: jest.fn().mockResolvedValue({ ok: true, headers: {} }),
  };
});

describe('GET /api/verify/[memberId] public payload (B2)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (headers as jest.Mock).mockReturnValue(
      HeadersAdapter.seal(HeadersAdapter.from({ 'x-real-ip': '127.0.0.1' }))
    );
    (rateLimit.enforceRateLimit as jest.Mock).mockResolvedValue({ ok: true, headers: {} });
  });

  it('returns name, role, chapter, status only — never email or phone', async () => {
    (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue({
      fullMemberId: 'SIN-FULOKOJA-24-0001',
      userId: 'user-1',
      isMinted: true,
      fullName: 'Ada Lovelace',
      avatarUrl: null,
      campusCode: 'FULOKOJA',
      universityName: 'Federal University Lokoja',
      chapterName: 'FULOKOJA Chapter',
      division: 'student_finance',
      programme: 'Economics',
      level: '300',
      status: 'active',
      issuedAt: new Date('2024-01-15'),
      userEmail: 'ada@example.com',
      userPhone: '+2348012345678',
    });
    (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(true);

    const req = new NextRequest('http://localhost:3000/api/verify/SIN-FULOKOJA-24-0001?sig=abc');
    const res = await getVerify(req, { params: Promise.resolve({ memberId: 'SIN-FULOKOJA-24-0001' }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.valid).toBe(true);
    expect(body.member.fullName).toBe('Ada Lovelace');
    expect(body.member.role).toBe('student_finance');
    expect(body.member.chapterName).toBe('FULOKOJA Chapter');
    expect(body.member.credential).toBe('valid');
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain('ada@example.com');
    expect(serialized).not.toContain('+2348012345678');
    expect(serialized).not.toContain('userEmail');
    expect(serialized).not.toContain('userPhone');
    expect(body.member).not.toHaveProperty('email');
    expect(body.member).not.toHaveProperty('phone');
  });

  it('marks suspended members as revoked', async () => {
    (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue({
      fullMemberId: 'SIN-FULOKOJA-24-0002',
      userId: 'user-2',
      isMinted: true,
      fullName: 'Revoked Member',
      campusCode: 'FULOKOJA',
      universityName: 'Federal University Lokoja',
      chapterName: 'FULOKOJA Chapter',
      division: 'student_enterprise',
      programme: null,
      level: null,
      status: 'suspended',
      issuedAt: new Date('2024-01-15'),
    });

    const req = new NextRequest('http://localhost:3000/api/verify/SIN-FULOKOJA-24-0002');
    const res = await getVerify(req, { params: Promise.resolve({ memberId: 'SIN-FULOKOJA-24-0002' }) });
    const body = await res.json();

    expect(body.valid).toBe(false);
    expect(body.revoked).toBe(true);
    expect(body.member.credential).toBe('revoked');
  });

  it('rate-limits verification requests and fails closed (429) with friendly message', async () => {
    (rateLimit.enforceRateLimit as jest.Mock).mockResolvedValue({
      ok: false,
      retryAfterSec: 60,
      headers: { 'Retry-After': '60' },
    });

    const req = new NextRequest('http://localhost:3000/api/verify/SIN-FULOKOJA-24-0001');
    const res = await getVerify(req, { params: Promise.resolve({ memberId: 'SIN-FULOKOJA-24-0001' }) });
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.valid).toBe(false);
    expect(body.error).toBe('Too many verification requests. Please slow down.');
  });

  it('resolves legacy doubled-prefix member ID and verifies successfully', async () => {
    (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue({
      fullMemberId: 'SIN-UEPX3B',
      userId: 'user-legacy',
      isMinted: true,
      fullName: 'Legacy Member',
      campusCode: 'KOGI',
      universityName: 'Federal University Lokoja',
      chapterName: 'Kogi Chapter',
      division: 'student_finance',
      programme: 'Computer Science',
      level: '200',
      status: 'active',
      issuedAt: new Date('2026-01-01'),
    });
    (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(true);

    const req = new NextRequest('http://localhost:3000/api/verify/SIN-SINUEPX3B?sig=legacysig');
    const res = await getVerify(req, { params: Promise.resolve({ memberId: 'SIN-SINUEPX3B' }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.valid).toBe(true);
    expect(body.member.memberId).toBe('SIN-UEPX3B');
    expect(body.member.fullName).toBe('Legacy Member');
    expect(body.signatureValid).toBe(true);
  });

  it('resolves lowercase member ID and verifies successfully', async () => {
    (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue({
      fullMemberId: 'SIN-FULOKOJA-24-0001',
      userId: 'user-1',
      isMinted: true,
      fullName: 'Ada Lovelace',
      campusCode: 'FULOKOJA',
      universityName: 'Federal University Lokoja',
      chapterName: 'FULOKOJA Chapter',
      division: 'student_finance',
      programme: 'Economics',
      level: '300',
      status: 'active',
      issuedAt: new Date('2024-01-15'),
    });
    (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(true);

    const req = new NextRequest('http://localhost:3000/api/verify/sin-fulokoja-24-0001?sig=abc');
    const res = await getVerify(req, { params: Promise.resolve({ memberId: 'sin-fulokoja-24-0001' }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.valid).toBe(true);
    expect(body.member.memberId).toBe('SIN-FULOKOJA-24-0001');
  });

  it('rejects tampered signature with signatureValid: false', async () => {
    (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue({
      fullMemberId: 'SIN-FULOKOJA-24-0001',
      userId: 'user-1',
      isMinted: true,
      fullName: 'Ada Lovelace',
      campusCode: 'FULOKOJA',
      universityName: 'Federal University Lokoja',
      chapterName: 'FULOKOJA Chapter',
      division: 'student_finance',
      programme: 'Economics',
      level: '300',
      status: 'active',
      issuedAt: new Date('2024-01-15'),
    });
    (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(false);

    const req = new NextRequest('http://localhost:3000/api/verify/SIN-FULOKOJA-24-0001?sig=tampered_signature_hex_value_here');
    const res = await getVerify(req, { params: Promise.resolve({ memberId: 'SIN-FULOKOJA-24-0001' }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.signatureValid).toBe(false);
  });

  it('missing signature sets signatureValid to null', async () => {
    (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue({
      fullMemberId: 'SIN-FULOKOJA-24-0001',
      userId: 'user-1',
      isMinted: true,
      fullName: 'Ada Lovelace',
      campusCode: 'FULOKOJA',
      universityName: 'Federal University Lokoja',
      chapterName: 'FULOKOJA Chapter',
      division: 'student_finance',
      programme: 'Economics',
      level: '300',
      status: 'active',
      issuedAt: new Date('2024-01-15'),
    });

    const req = new NextRequest('http://localhost:3000/api/verify/SIN-FULOKOJA-24-0001');
    const res = await getVerify(req, { params: Promise.resolve({ memberId: 'SIN-FULOKOJA-24-0001' }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.signatureValid).toBeNull();
  });

  it('returns 404 for unknown Member ID (never 500)', async () => {
    (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(null);

    const req = new NextRequest('http://localhost:3000/api/verify/SIN-UNKNOWN-99-9999');
    const res = await getVerify(req, { params: Promise.resolve({ memberId: 'SIN-UNKNOWN-99-9999' }) });
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.valid).toBe(false);
    expect(body.error).toContain('Member ID not found');
  });

  it('renders a friendly user-facing page message when rate limit is exceeded, not a raw error', async () => {
    (rateLimit.enforceRateLimit as jest.Mock).mockResolvedValue({
      ok: false,
      retryAfterSec: 60,
      headers: { 'Retry-After': '60' },
    });

    const jsx = await MemberVerificationPage({
      params: Promise.resolve({ memberId: 'SIN-FULOKOJA-24-0001' }),
      searchParams: Promise.resolve({}),
    });

    const text = extractText(jsx);
    expect(text).toContain('Too Many Verification Requests');
    expect(text).toContain('Request Limit Exceeded');
    expect(text).toContain('Retry Verification');
    expect(text).not.toContain('ECONNREFUSED');
    expect(text).not.toContain('stack');
  });

  describe('/verify/[memberId] page rendering with Next HeadersAdapter and signature gating (Hotfix)', () => {
    const mockMember = {
      fullMemberId: 'SIN-FULOKOJA-24-0001',
      userId: 'user-1',
      isMinted: true,
      fullName: 'Ada Lovelace',
      avatarUrl: null,
      campusCode: 'FULOKOJA',
      universityName: 'Federal University Lokoja',
      chapterName: 'FULOKOJA Chapter',
      division: 'student_finance',
      programme: 'Economics',
      level: '300',
      status: 'active',
      issuedAt: new Date('2024-01-15'),
    };

    it('renders with Next HeadersAdapter with x-real-ip set without throwing', async () => {
      (headers as jest.Mock).mockReturnValue(
        HeadersAdapter.seal(HeadersAdapter.from({ 'x-real-ip': '203.0.113.50' }))
      );
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(mockMember);

      const jsx = await MemberVerificationPage({
        params: Promise.resolve({ memberId: 'SIN-FULOKOJA-24-0001' }),
        searchParams: Promise.resolve({}),
      });

      expect(jsx).toBeDefined();
      const text = extractText(jsx);
      expect(text).toContain('SIN-FULOKOJA-24-0001');
      expect(text).toContain('Valid');
    });

    it('without sig: shows status and member ID only, omitting name, chapter, institution, programme, and trust seal', async () => {
      (headers as jest.Mock).mockReturnValue(
        HeadersAdapter.seal(HeadersAdapter.from({ 'x-real-ip': '203.0.113.50' }))
      );
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(mockMember);
      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(false);

      const jsx = await MemberVerificationPage({
        params: Promise.resolve({ memberId: 'SIN-FULOKOJA-24-0001' }),
        searchParams: Promise.resolve({}),
      });

      const text = extractText(jsx);
      expect(text).toContain('SIN-FULOKOJA-24-0001');
      expect(text).toContain('Valid');
      expect(text).toContain("Status only. Scan the member's QR code for full details.");
      // Initials are allowed in the avatar: "AD"
      expect(text).toContain('AD');
      // Full name, chapter, institution, programme, trust seal MUST NOT appear
      expect(text).not.toContain('Ada Lovelace');
      expect(text).not.toContain('FULOKOJA Chapter');
      expect(text).not.toContain('Federal University Lokoja');
      expect(text).not.toContain('Economics');
      expect(text).not.toContain('Authentic Digital Credential Verified');
    });

    it('with invalid sig: shows status and member ID only, omitting name, chapter, institution, programme, and trust seal', async () => {
      (headers as jest.Mock).mockReturnValue(
        HeadersAdapter.seal(HeadersAdapter.from({ 'x-real-ip': '203.0.113.50' }))
      );
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(mockMember);
      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(false);

      const jsx = await MemberVerificationPage({
        params: Promise.resolve({ memberId: 'SIN-FULOKOJA-24-0001' }),
        searchParams: Promise.resolve({ sig: 'invalid_signature_hex' }),
      });

      const text = extractText(jsx);
      expect(text).toContain('SIN-FULOKOJA-24-0001');
      expect(text).toContain('Valid');
      expect(text).toContain("Status only. Scan the member's QR code for full details.");
      expect(text).not.toContain('Ada Lovelace');
      expect(text).not.toContain('FULOKOJA Chapter');
      expect(text).not.toContain('Federal University Lokoja');
      expect(text).not.toContain('Economics');
      expect(text).not.toContain('Authentic Digital Credential Verified');
    });

    it('with valid sig: shows all details (full name, chapter, institution, programme, and trust seal)', async () => {
      (headers as jest.Mock).mockReturnValue(
        HeadersAdapter.seal(HeadersAdapter.from({ 'x-real-ip': '203.0.113.50' }))
      );
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(mockMember);
      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(true);

      const jsx = await MemberVerificationPage({
        params: Promise.resolve({ memberId: 'SIN-FULOKOJA-24-0001' }),
        searchParams: Promise.resolve({ sig: 'valid_signature_hex' }),
      });

      const text = extractText(jsx);
      expect(text).toContain('Ada Lovelace');
      expect(text).toContain('FULOKOJA Chapter');
      expect(text).toContain('Federal University Lokoja');
      expect(text).toContain('Economics');
      expect(text).toContain('Authentic Digital Credential Verified');
      expect(text).toContain('SIN-FULOKOJA-24-0001');
      expect(text).toContain('Valid');
      expect(text).not.toContain("Status only. Scan the member's QR code for full details.");
    });

    it('generateMetadata omits fullName when sig is missing or invalid', async () => {
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(mockMember);
      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(false);

      const metaNoSig = await generateMetadata({
        params: Promise.resolve({ memberId: 'SIN-FULOKOJA-24-0001' }),
        searchParams: Promise.resolve({}),
      });
      expect(metaNoSig.title).toBe('Credential Verification — SINet');
      expect(metaNoSig.description).not.toContain('Ada Lovelace');
      expect(metaNoSig.description).toContain('SIN-FULOKOJA-24-0001');

      const metaInvalidSig = await generateMetadata({
        params: Promise.resolve({ memberId: 'SIN-FULOKOJA-24-0001' }),
        searchParams: Promise.resolve({ sig: 'wrong_sig' }),
      });
      expect(metaInvalidSig.title).toBe('Credential Verification — SINet');
      expect(metaInvalidSig.description).not.toContain('Ada Lovelace');
      expect(metaInvalidSig.description).toContain('SIN-FULOKOJA-24-0001');

      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(true);
      const metaValidSig = await generateMetadata({
        params: Promise.resolve({ memberId: 'SIN-FULOKOJA-24-0001' }),
        searchParams: Promise.resolve({ sig: 'correct_sig' }),
      });
      expect(metaValidSig.title).toContain('Ada Lovelace');
      expect(metaValidSig.description).toContain('Ada Lovelace');
    });

    it('redirects (308) legacy doubled-prefix URL to canonical URL when signature is valid', async () => {
      (headers as jest.Mock).mockReturnValue(
        HeadersAdapter.seal(HeadersAdapter.from({ 'x-real-ip': '203.0.113.50' }))
      );
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue({
        ...mockMember,
        fullMemberId: 'SIN-UEPX3B',
      });
      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(true);

      await MemberVerificationPage({
        params: Promise.resolve({ memberId: 'SIN-SINUEPX3B' }),
        searchParams: Promise.resolve({ sig: 'valid_sig_32_chars_hex_value' }),
      });

      expect(mockPermanentRedirect).toHaveBeenCalledWith(
        '/verify/SIN-UEPX3B?sig=valid_sig_32_chars_hex_value'
      );
    });

    it('returns graceful 200 Member ID Not Found page for unknown ID without throwing 500', async () => {
      (headers as jest.Mock).mockReturnValue(
        HeadersAdapter.seal(HeadersAdapter.from({ 'x-real-ip': '203.0.113.50' }))
      );
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(null);

      const jsx = await MemberVerificationPage({
        params: Promise.resolve({ memberId: 'SIN-TEST' }),
        searchParams: Promise.resolve({}),
      });

      expect(jsx).toBeDefined();
      const text = extractText(jsx);
      expect(text).toContain('Member ID Not Found');
      expect(text).toContain('SIN-TEST');
      expect(text).toContain('Invalid Credential');
    });

    it('renders neutral person icon (no "SI" fallback) when no real name on verified credential', async () => {
      (headers as jest.Mock).mockReturnValue(
        HeadersAdapter.seal(HeadersAdapter.from({ 'x-real-ip': '203.0.113.50' }))
      );
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue({
        ...mockMember,
        fullName: '',
        userEmail: 'anon@example.com',
      });
      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(true);

      const jsx = await MemberVerificationPage({
        params: Promise.resolve({ memberId: 'SIN-FULOKOJA-24-0001' }),
        searchParams: Promise.resolve({ sig: 'valid_sig' }),
      });

      const html = renderToStaticMarkup(jsx);
      expect(html).toContain('data-testid="verify-avatar"');
      expect(html).toContain('data-testid="person-icon"');
      expect(html).not.toMatch(/data-testid="verify-avatar"[^>]*>SI</);
    });
  });

  describe('Verification Oracle Prevention for referral-derived IDs (Fix 1)', () => {
    const referralDerivedMember = {
      fullMemberId: 'SIN-UEPX3B',
      userId: 'user-referral-only',
      isMinted: false,
      fullName: 'Referral Member',
      avatarUrl: null,
      campusCode: 'KOGI',
      universityName: 'Federal University Lokoja',
      chapterName: 'Kogi Chapter',
      division: 'student_finance',
      programme: 'Accounting',
      level: '200',
      status: 'active',
      issuedAt: new Date('2026-01-01'),
    };

    it('API: referral-derived + no sig and + tampered sig return byte-identical 404 body to unknown ID', async () => {
      // Unknown ID baseline
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(null);
      const resUnknown = await getVerify(
        new NextRequest('http://localhost:3000/api/verify/SIN-UNKNOWN99'),
        { params: Promise.resolve({ memberId: 'SIN-UNKNOWN99' }) }
      );
      const unknownBody = await resUnknown.text();
      expect(resUnknown.status).toBe(404);

      // Referral-derived + NO sig
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(referralDerivedMember);
      const resNoSig = await getVerify(
        new NextRequest('http://localhost:3000/api/verify/SIN-UEPX3B'),
        { params: Promise.resolve({ memberId: 'SIN-UEPX3B' }) }
      );
      const noSigBody = await resNoSig.text();
      expect(resNoSig.status).toBe(404);
      expect(noSigBody).toBe(unknownBody);
      expect(noSigBody).not.toContain('Referral Member');
      expect(noSigBody).not.toContain('valid":true');

      // Referral-derived + TAMPERED sig
      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(false);
      const resTampered = await getVerify(
        new NextRequest('http://localhost:3000/api/verify/SIN-UEPX3B?sig=tampered_sig_hex'),
        { params: Promise.resolve({ memberId: 'SIN-UEPX3B' }) }
      );
      const tamperedBody = await resTampered.text();
      expect(resTampered.status).toBe(404);
      expect(tamperedBody).toBe(unknownBody);
      expect(tamperedBody).not.toContain('Referral Member');
    });

    it('API: referral-derived + valid sig returns 200 with member payload', async () => {
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(referralDerivedMember);
      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(true);

      const res = await getVerify(
        new NextRequest('http://localhost:3000/api/verify/SIN-UEPX3B?sig=valid_sig_hex'),
        { params: Promise.resolve({ memberId: 'SIN-UEPX3B' }) }
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.valid).toBe(true);
      expect(body.signatureValid).toBe(true);
      expect(body.member.fullName).toBe('Referral Member');
      expect(body.member.memberId).toBe('SIN-UEPX3B');
    });

    it('Page: referral-derived + no sig and + tampered sig render "Member ID Not Found" identical to unknown ID', async () => {
      (headers as jest.Mock).mockReturnValue(
        HeadersAdapter.seal(HeadersAdapter.from({ 'x-real-ip': '203.0.113.50' }))
      );

      // Unknown ID baseline
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(null);
      const unknownJsx = await MemberVerificationPage({
        params: Promise.resolve({ memberId: 'SIN-UEPX3B' }),
        searchParams: Promise.resolve({}),
      });
      const unknownHtml = renderToStaticMarkup(unknownJsx);

      // Referral-derived + no sig
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(referralDerivedMember);
      const noSigJsx = await MemberVerificationPage({
        params: Promise.resolve({ memberId: 'SIN-UEPX3B' }),
        searchParams: Promise.resolve({}),
      });
      expect(renderToStaticMarkup(noSigJsx)).toBe(unknownHtml);
      expect(extractText(noSigJsx)).toContain('Member ID Not Found');
      expect(extractText(noSigJsx)).not.toContain('Referral Member');

      // Referral-derived + tampered sig
      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(false);
      const tamperedJsx = await MemberVerificationPage({
        params: Promise.resolve({ memberId: 'SIN-UEPX3B' }),
        searchParams: Promise.resolve({ sig: 'tampered_sig' }),
      });
      expect(renderToStaticMarkup(tamperedJsx)).toBe(unknownHtml);
      expect(extractText(tamperedJsx)).toContain('Member ID Not Found');
      expect(extractText(tamperedJsx)).not.toContain('Referral Member');

      // Referral-derived + valid sig
      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(true);
      const validJsx = await MemberVerificationPage({
        params: Promise.resolve({ memberId: 'SIN-UEPX3B' }),
        searchParams: Promise.resolve({ sig: 'valid_sig' }),
      });
      const validText = extractText(validJsx);
      expect(validText).toContain('Referral Member');
      expect(validText).toContain('Authentic Digital Credential Verified');
      expect(validText).toContain(
        'This credential was signed by SINet. The member is active as of the time checked.'
      );
      expect(validText).not.toContain('minted by the SINet authority');
      expect(validText).not.toContain('central institutional registry');
    });

    it('renders Time Checked in WAT on every Valid result (minted status-only, minted signed, referral-derived signed)', async () => {
      (headers as jest.Mock).mockReturnValue(
        HeadersAdapter.seal(HeadersAdapter.from({ 'x-real-ip': '203.0.113.50' }))
      );
      const mintedActive = {
        fullMemberId: 'SIN-FULOKOJA-24-0001',
        userId: 'user-1',
        isMinted: true,
        fullName: 'Ada Lovelace',
        avatarUrl: null,
        campusCode: 'FULOKOJA',
        universityName: 'Federal University Lokoja',
        chapterName: 'FULOKOJA Chapter',
        division: 'student_finance',
        programme: 'Economics',
        level: '300',
        status: 'active',
        issuedAt: new Date('2024-01-15'),
      };

      // 1. Minted status-only (no sig)
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(mintedActive);
      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(false);
      const statusOnlyHtml = renderToStaticMarkup(
        await MemberVerificationPage({
          params: Promise.resolve({ memberId: 'SIN-FULOKOJA-24-0001' }),
          searchParams: Promise.resolve({}),
        })
      );
      expect(statusOnlyHtml).toContain('data-testid="verify-time-checked"');
      expect(statusOnlyHtml).toMatch(/Time Checked.*?\d{1,2}\s[A-Z][a-z]{2}\s\d{4},\s\d{2}:\d{2}\sWAT/);

      // 2. Minted signed (keeps original minted wording + WAT time checked)
      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(true);
      const mintedSignedHtml = renderToStaticMarkup(
        await MemberVerificationPage({
          params: Promise.resolve({ memberId: 'SIN-FULOKOJA-24-0001' }),
          searchParams: Promise.resolve({ sig: 'valid_sig' }),
        })
      );
      expect(mintedSignedHtml).toContain(
        'This digital identity card was minted by the SINet authority. The cryptographic token matches the records stored in the central institutional registry.'
      );
      expect(mintedSignedHtml).toContain('data-testid="verify-time-checked"');
      expect(mintedSignedHtml).toMatch(/\d{1,2}\s[A-Z][a-z]{2}\s\d{4},\s\d{2}:\d{2}\sWAT/);

      // 3. Referral-derived signed + active
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(referralDerivedMember);
      const referralSignedHtml = renderToStaticMarkup(
        await MemberVerificationPage({
          params: Promise.resolve({ memberId: 'SIN-UEPX3B' }),
          searchParams: Promise.resolve({ sig: 'valid_sig' }),
        })
      );
      expect(referralSignedHtml).toContain(
        'This credential was signed by SINet. The member is active as of the time checked.'
      );
      expect(referralSignedHtml).toContain('data-testid="verify-time-checked"');
      expect(referralSignedHtml).toMatch(/\d{1,2}\s[A-Z][a-z]{2}\s\d{4},\s\d{2}:\d{2}\sWAT/);
    });

    it('omits Campus Chapter, Institution, Role rows and returns nulls (no placeholders) when missing', async () => {
      const noOrgMember = {
        fullMemberId: 'SIN-UEPX3B',
        userId: 'user-no-org',
        isMinted: false,
        fullName: 'Unassigned Member',
        avatarUrl: null,
        campusCode: null,
        universityName: null,
        chapterName: null,
        division: null,
        programme: null,
        level: null,
        status: 'active',
        issuedAt: new Date('2026-01-01'),
      };
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(noOrgMember);
      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(true);

      // API check
      const apiRes = await getVerify(
        new NextRequest('http://localhost:3000/api/verify/SIN-UEPX3B?sig=valid_sig'),
        { params: Promise.resolve({ memberId: 'SIN-UEPX3B' }) }
      );
      const apiBody = await apiRes.json();
      expect(apiRes.status).toBe(200);
      expect(apiBody.member.campusCode).toBeNull();
      expect(apiBody.member.chapterName).toBeNull();
      expect(apiBody.member.universityName).toBeNull();

      // Page check
      (headers as jest.Mock).mockReturnValue(
        HeadersAdapter.seal(HeadersAdapter.from({ 'x-real-ip': '203.0.113.50' }))
      );
      const html = renderToStaticMarkup(
        await MemberVerificationPage({
          params: Promise.resolve({ memberId: 'SIN-UEPX3B' }),
          searchParams: Promise.resolve({ sig: 'valid_sig' }),
        })
      );
      expect(html).not.toContain('National Chapter');
      expect(html).not.toContain('Accredited Tertiary Institution');
      expect(html).not.toContain('Community Member');
      expect(html).not.toContain('Campus Chapter');
      expect(html).not.toContain('Institution');
      expect(html).not.toContain('Role');
      expect(html).not.toContain('N/A');
    });

    it('matches exact Not Found snapshot output against master baseline for unknown, tampered, and pending IDs', async () => {
      const expectedNotFoundApi = JSON.stringify({
        valid: false,
        error: 'Member ID not found. This credential may be invalid or unissued.',
      });
      const expectedNotFoundHtml =
        '<main class="flex min-h-screen flex-col items-center justify-center bg-[#071026] px-4 py-16 text-center text-white">' +
        '<div class="mx-auto max-w-md rounded-3xl border border-white/10 bg-white/[0.03] p-8 shadow-2xl backdrop-blur-md">' +
        '<div class="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-400">' +
        '<svg class="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">' +
        '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path>' +
        '</svg></div>' +
        '<p class="mt-5 font-mono text-xs uppercase tracking-widest text-rose-400">Invalid Credential</p>' +
        '<h1 class="mt-2 text-2xl font-bold tracking-tight text-white">Member ID Not Found</h1>' +
        '<p class="mt-4 text-xs leading-relaxed text-slate-400">The identifier <span class="font-mono text-slate-200">SIN-UEPX3B</span> does not exist in the SINet registry.</p>' +
        '<a class="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-white/10 px-6 text-xs font-semibold text-white transition hover:bg-white/20" href="/">Go to Homepage</a>' +
        '</div></main>';

      (headers as jest.Mock).mockReturnValue(
        HeadersAdapter.seal(HeadersAdapter.from({ 'x-real-ip': '203.0.113.50' }))
      );

      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(referralDerivedMember);
      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(false);

      const apiRes = await getVerify(
        new NextRequest('http://localhost:3000/api/verify/SIN-UEPX3B?sig=wrong'),
        { params: Promise.resolve({ memberId: 'SIN-UEPX3B' }) }
      );
      expect(await apiRes.text()).toBe(expectedNotFoundApi);

      const pageHtml = renderToStaticMarkup(
        await MemberVerificationPage({
          params: Promise.resolve({ memberId: 'SIN-UEPX3B' }),
          searchParams: Promise.resolve({ sig: 'wrong' }),
        })
      );
      expect(pageHtml).toBe(expectedNotFoundHtml);
    });

    it('generateMetadata omits member existence when referral-derived has no valid sig', async () => {
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(referralDerivedMember);
      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(false);

      const metaNoSig = await generateMetadata({
        params: Promise.resolve({ memberId: 'SIN-UEPX3B' }),
        searchParams: Promise.resolve({}),
      });
      expect(metaNoSig.title).toBe('Credential Verification — SINet');
      expect(metaNoSig.description).toBe('Verify digital membership credentials on SINet.');
      expect(metaNoSig.description).not.toContain('SIN-UEPX3B');
    });

    it('API & Page reject non-active (pending) referral-derived IDs even when sig matches', async () => {
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(null);
      const unknownApiRes = await getVerify(
        new NextRequest('http://localhost:3000/api/verify/SIN-UNKNOWN99'),
        { params: Promise.resolve({ memberId: 'SIN-UNKNOWN99' }) }
      );
      const unknownApiBody = await unknownApiRes.text();

      const pendingReferralMember = {
        ...referralDerivedMember,
        status: 'pending',
      };
      (memberIdModule.getVerifiedMemberRecord as jest.Mock).mockResolvedValue(pendingReferralMember);
      (memberIdModule.verifyMemberSignature as jest.Mock).mockReturnValue(true);

      const pendingApiRes = await getVerify(
        new NextRequest('http://localhost:3000/api/verify/SIN-UEPX3B?sig=valid_sig'),
        { params: Promise.resolve({ memberId: 'SIN-UEPX3B' }) }
      );
      expect(pendingApiRes.status).toBe(404);
      expect(await pendingApiRes.text()).toBe(unknownApiBody);

      (headers as jest.Mock).mockReturnValue(
        HeadersAdapter.seal(HeadersAdapter.from({ 'x-real-ip': '203.0.113.50' }))
      );
      const pendingPageJsx = await MemberVerificationPage({
        params: Promise.resolve({ memberId: 'SIN-UEPX3B' }),
        searchParams: Promise.resolve({ sig: 'valid_sig' }),
      });
      expect(extractText(pendingPageJsx)).toContain('Member ID Not Found');
      expect(extractText(pendingPageJsx)).not.toContain('Referral Member');
    });
  });
});

function extractText(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (!node || typeof node !== 'object') return '';
  if (Array.isArray(node)) return node.map(extractText).join(' ');
  const props = (node as { props?: Record<string, unknown> }).props;
  if (!props) return '';
  return extractText(props.children);
}
