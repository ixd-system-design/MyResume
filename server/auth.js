// Verifies Auth0 access tokens for the server and turns them into resume owner IDs.
import { createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const domain = process.env.AUTH0_DOMAIN;
const clientId = process.env.AUTH0_CLIENT_ID;

// Use this exact public identifier when registering the API in Auth0.
const audience = '/api/resume-items';

// AUTH0_DOMAIN is a hostname, such as example.us.auth0.com.
const hostnamePattern = /^[a-z0-9.-]+$/i;
const validDomain = Boolean(domain) && hostnamePattern.test(domain);

let issuer = null;
let signingKeys = null;
export let auth0Config = null;

if (validDomain && clientId) {
  // The issuer identifies the Auth0 tenant that issued the token.
  issuer = `https://${domain}/`;
  auth0Config = { domain, clientId, audience };

  // jose uses Auth0's public keys to check the token signature.
  const signingKeysUrl = new URL('.well-known/jwks.json', issuer);
  signingKeys = createRemoteJWKSet(signingKeysUrl);
}

// Check who issued the token, which API and app it belongs to, and whether it is still valid.
export async function getResumeOwnerId(request) {
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token || !signingKeys) return null;

  try {
    const { payload } = await jwtVerify(token, signingKeys, {
      issuer,
      audience,
      algorithms: ['RS256'],
      requiredClaims: ['sub', 'exp']
    });
    const tokenClient = payload.azp ?? payload.client_id;
    const subject = payload.sub;
    // The subject identifies the account. An @clients subject belongs to a machine app.
    const hasUser = typeof subject === 'string' && subject.length > 0 && !subject.endsWith('@clients');
    if (tokenClient !== clientId || !hasUser) return null;

    // The public resume ID stays stable without exposing the Auth0 subject.
    return createHash('sha256').update(JSON.stringify([issuer, subject])).digest('hex');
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
