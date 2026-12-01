// Manages the browser's Auth0 session and shows the matching account controls.
const signIn = document.querySelector('#sign-in');
const signOut = document.querySelector('#sign-out');
const login = document.querySelector('#login');
const logout = document.querySelector('#logout');
const accountName = document.querySelector('#account-name');
const authStatus = document.querySelector('#auth-status');
const setupNotice = document.querySelector('#auth-setup-notice');
const { origin } = window.location;
const callbackQuery = new URLSearchParams(location.search);

const returnedFromAuth0 = callbackQuery.has('state')
  && (callbackQuery.has('code') || callbackQuery.has('error'));

// Start Auth0, finish any login redirect, and provide a way to request an API token.
export async function initializeAuth() {
  const response = await fetch('/api/auth-config');
  // The config endpoint returns JSON null with 503 when Auth0 settings are incomplete.
  if (response.status === 503 && (await response.json().catch(() => undefined)) === null) {
    authStatus.replaceChildren(setupNotice.content.cloneNode(true));
    return null;
  }
  if (!response.ok) throw new Error('Sign-in is unavailable.');
  const { domain, clientId, audience } = await response.json();
  const client = await window.auth0.createAuth0Client({
    domain,
    clientId,
    authorizationParams: { redirect_uri: origin, audience }
  });

  let loggedInNow = false;
  if (returnedFromAuth0) {
    try {
      await client.handleRedirectCallback();
      loggedInNow = true;
    } catch {
      authStatus.textContent = 'Could not complete sign-in. Try again.';
    } finally {
      // Clean up Auth0's one-time callback parameters.
      history.replaceState(history.state, '', location.pathname);
    }
  }

  // Open Auth0 Universal Login.
  login.addEventListener('click', async () => {
    try {
      await client.loginWithRedirect();
    } catch {
      authStatus.textContent = 'Could not open Auth0. Try again.';
    }
  });

  // End the Auth0 session and return to the site's home page.
  logout.addEventListener('click', async () => {
    try {
      await client.logout({ logoutParams: { returnTo: origin } });
    } catch {
      authStatus.textContent = 'Could not log out. Try again.';
    }
  });

  const user = await client.isAuthenticated() ? await client.getUser() : null;
  signIn.hidden = Boolean(user);
  signOut.hidden = !user;
  if (!user) return null;

  accountName.textContent = user.name || 'Signed in';
  // Ask the SDK for a current access token whenever the editor calls the API.
  async function getAccessToken() {
    try {
      return await client.getTokenSilently();
    } catch {
      throw new Error('Could not renew your session. Log out and log in again.');
    }
  }
  return { getAccessToken, loggedInNow };
}
