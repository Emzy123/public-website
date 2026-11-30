import { NextRequest, NextResponse } from 'next/server';
import { getVerifiedMemberRecord, verifyMemberSignature } from '@/lib/members/member-id';
import { enforceRateLimit, getClientIp } from '@/lib/security/rate-limit-unified';
import { sanitizeDatabaseError } from '@/lib/db';

export async function GET(request: NextRequest, props: { params: Promise<{ memberId: string }> }) {
  const params = await props.params;
  const ip = getClientIp(request);

  // Rate limit: 60 checks per minute per IP to mitigate automated enumeration/scraping
  const limit = await enforceRateLimit(ip, 'verify-member-credential', 60, 60);
  if (!limit.ok) {
    return NextResponse.json(
      { valid: false, error: 'Too many verification requests. Please slow down.' },
      { status: 429, headers: limit.headers }
    );
  }

  const rawMemberId = params.memberId?.trim();
  if (!rawMemberId || rawMemberId.length > 50) {
    return NextResponse.json(
      { valid: false, error: 'Invalid Member ID parameter format.' },
      { status: 400 }
    );
  }

  try {
    const record = await getVerifiedMemberRecord(rawMemberId);
    const { searchParams } = new URL(request.url);
    const sig = searchParams.get('sig');
    const signatureValid =
      record && sig
        ? verifyMemberSignature(record.fullMemberId, record.userId, record.issuedAt, sig)
        : null;

    // Verification oracle & status gating:
    // Legacy/referral-derived IDs require BOTH an active member status AND a valid signature.
    // Otherwise return the exact same 404 body as an unknown Member ID.
    if (!record || (!record.isMinted && (record.status !== 'active' || signatureValid !== true))) {
      return NextResponse.json(
        {
          valid: false,
          error: 'Member ID not found. This credential may be invalid or unissued.',
        },
        { status: 404 }
      );
    }

    const isRevoked = record.status === 'suspended';
    const isValid = record.status === 'active' && !isRevoked;

    // Public payload: name, role, chapter, status / valid|revoked only — never email or phone.
    return NextResponse.json({
      valid: isValid,
      revoked: isRevoked,
      signatureValid,
      member: {
        memberId: record.fullMemberId,
        fullName: record.fullName,
        campusCode: record.campusCode || null,
        universityName: record.universityName || null,
        chapterName: record.chapterName || null,
        role: record.division,
        status: isRevoked ? 'revoked' : record.status,
        credential: isValid ? 'valid' : isRevoked ? 'revoked' : 'pending',
        issuedAt: record.issuedAt,
      },
    });
  } catch (error) {
    console.error('Member verification error:', sanitizeDatabaseError(error));
    return NextResponse.json(
      {
        valid: false,
        error: 'Verification service temporarily unavailable. Please retry shortly.',
      },
      { status: 503 }
    );
  }
}
