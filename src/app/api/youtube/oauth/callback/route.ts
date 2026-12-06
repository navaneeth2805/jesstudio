import { NextRequest, NextResponse } from 'next/server';
import { decryptSecret, encryptSecret } from '@/lib/security/crypto';
import { exchangeOAuthCode, fetchMyYoutubeChannelInfo } from '@/lib/youtube/client';
import { execute } from '@/lib/db';

export async function GET(req: NextRequest) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  const code = req.nextUrl.searchParams.get('code');
  const stateEnc = req.nextUrl.searchParams.get('state');
  const errParam = req.nextUrl.searchParams.get('error');

  if (errParam) {
    return NextResponse.redirect(
      `${appUrl}/channels?oauthError=${encodeURIComponent(errParam)}`
    );
  }
  if (!code || !stateEnc) {
    return NextResponse.redirect(`${appUrl}/channels?oauthError=Missing+OAuth+parameters`);
  }

  let parsedState: { userId: string; channelId: string; ts: number };
  try {
    parsedState = JSON.parse(decryptSecret(stateEnc));
    if (!parsedState.userId || !parsedState.channelId || Date.now() - parsedState.ts > 15 * 60_000) {
      throw new Error('Expired or invalid OAuth state');
    }
  } catch {
    return NextResponse.redirect(`${appUrl}/channels?oauthError=Invalid+OAuth+state`);
  }

  try {
    const tokens = await exchangeOAuthCode({ userId: parsedState.userId, code });
    const ytInfo = await fetchMyYoutubeChannelInfo(tokens.access_token);
    const expiresAt = new Date(Date.now() + Number(tokens.expires_in || 3600) * 1000);

    await execute(
      `UPDATE youtube_channels
       SET oauth_connected = TRUE,
           oauth_access_token_enc = $3,
           oauth_refresh_token_enc = COALESCE($4, oauth_refresh_token_enc),
           oauth_token_expires_at = $5,
           oauth_scope = $6,
           youtube_channel_id = COALESCE(NULLIF(youtube_channel_id, ''), $7),
           channel_url = COALESCE(NULLIF(channel_url, ''), $8),
           last_tested_at = NOW(),
           last_test_status = 'CONNECTED',
           last_test_message = $9,
           updated_at = NOW()
       WHERE id = $1 AND user_id = $2`,
      [
        parsedState.channelId,
        parsedState.userId,
        encryptSecret(tokens.access_token),
        tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null,
        expiresAt.toISOString(),
        tokens.scope || '',
        ytInfo?.id || null,
        ytInfo?.customUrl ? `https://www.youtube.com/${ytInfo.customUrl}` : null,
        ytInfo ? `Connected to ${ytInfo.title} (${ytInfo.id})` : 'OAuth connected',
      ]
    );

    return NextResponse.redirect(`${appUrl}/channels?oauthSuccess=1`);
  } catch (err) {
    return NextResponse.redirect(
      `${appUrl}/channels?oauthError=${encodeURIComponent((err as Error).message)}`
    );
  }
}
