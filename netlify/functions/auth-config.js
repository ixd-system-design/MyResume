// Serves the public Auth0 settings used by the browser.
import { auth0Config } from '../../server/auth.js';

// Return the settings on GET, or signal that sign-in setup is incomplete.
export default (request) => {
  if (request.method !== 'GET') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET' } });
  }
  return Response.json(auth0Config, {
    status: auth0Config ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' }
  });
};

export const config = { path: '/api/auth-config' };
