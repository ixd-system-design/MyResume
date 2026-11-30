// Verifies Auth0 access tokens for the server and turns them into resume owner IDs.
import { createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const { AUTH0_DOMAIN: domain, AUTH0_CLIENT_ID: clientId, AUTH0_AUDIENCE: audience } = process.env;
const issuer = domain && /^[a-z0-9.-]+$/i.test(domain) ? `https://${domain}/` : null;
export const auth0Config = issuer && clientId && audience ? { domain, clientId, audience } : null;
const keys = auth0Config && createRemoteJWKSet(new URL('.well-known/jwks.json', issuer));

// Check who issued the token, which API and app it belongs to, and whether it is still valid.
export async function getResumeOwnerId(request) {
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token || !keys) return null;

  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience,
      algorithms: ['RS256'],
      requiredClaims: ['sub', 'exp']
    });
    // Only accept user tokens issued to the Resume Builder app.
    if ((payload.azp ?? payload.client_id) !== clientId || typeof payload.sub !== 'string'
      || !payload.sub || payload.sub.endsWith('@clients')) return null;

    // The public resume ID stays stable without exposing the Auth0 subject.
    return createHash('sha256').update(JSON.stringify([issuer, payload.sub])).digest('hex');
  } catch {
    return null;
  }
}

// Return the same sign-in response from every protected endpoint.
export function signInRequired() {
  return Response.json({ error: 'Log in to manage your resume.' }, {
    status: 401,
    headers: { 'WWW-Authenticate': 'Bearer', 'Cache-Control': 'no-store' }
  });
}
