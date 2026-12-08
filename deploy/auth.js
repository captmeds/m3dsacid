const callback = 'https://acid.m3dsai.com/auth/google/callback';
const sessionName = '__Host-acid_session';
const flowName = '__Host-acid_google';
const sessionSeconds = 28800;
const encoder = new TextEncoder();

function hex(bytes) {
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function cookie(name, value, lifetime) {
  return `${name}=${value}; Path=/; Max-Age=${lifetime}; Secure; HttpOnly; SameSite=Lax`;
}

function readCookie(request, name) {
  return (request.headers.get('Cookie') || '').split(';').map(value => value.trim())
    .find(value => value.startsWith(name + '='))?.slice(name.length + 1);
}

function redirect(location, cookies = []) {
  const headers = new Headers({Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer'});
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(null, {status: 303, headers});
}

function authError(message, status = 400) {
  return new Response(message, {status, headers: {'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8'}});
}

function key(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify']);
}

async function signedSession(subject, secret) {
  const data = `${subject}.${Math.floor(Date.now() / 1000) + sessionSeconds}`;
  return `${data}.${hex(await crypto.subtle.sign('HMAC', await key(secret), encoder.encode(data)))}`;
}

async function validSession(request, secret) {
  const token = readCookie(request, sessionName) || '';
  const match = /^([A-Za-z0-9_-]{1,255})\.(\d{1,12})\.([0-9a-f]{64})$/.exec(token);
  if (!match || Number(match[2]) <= Date.now() / 1000) return false;
  const signature = Uint8Array.from(match[3].match(/../g), value => parseInt(value, 16));
  return crypto.subtle.verify('HMAC', await key(secret), signature, encoder.encode(`${match[1]}.${match[2]}`));
}

async function start(env) {
  const state = hex(crypto.getRandomValues(new Uint8Array(32)));
  const verifier = hex(crypto.getRandomValues(new Uint8Array(32)));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(verifier)));
  const challenge = btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const google = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  google.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: callback, response_type: 'code',
    scope: 'openid email', state, code_challenge: challenge, code_challenge_method: 'S256',
  });
  return redirect(google.href, [cookie(flowName, `${state}.${verifier}`, 600)]);
}

async function captureSignup(email, env) {
  const endpoint = `https://wa.m3dsai.com/platform/api/businesses/${encodeURIComponent(env.CRM_BUSINESS_ID)}/contacts`;
  const result = await fetch(endpoint, {
    method: 'POST',
    headers: {Authorization: `Bearer ${env.CRM_API_KEY}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({channel: 'email', address: email, email, source: 'm3dsacid', acquisitionSource: 'Website', tags: ['m3dsacid']}),
    signal: AbortSignal.timeout(10000),
  });
  // CRM enforces uniqueness by workspace, channel, and address. A returning
  // user or a contact from the other studio already has a CRM record.
  if (result.status === 409 && (await result.json().catch(() => null))?.error?.code === 'conflict') return;
  if (!result.ok || !(await result.json())?.data?.id) throw new Error('CRM registration failed');
}

async function finish(request, url, env) {
  const flow = readCookie(request, flowName) || '';
  const [state, verifier] = flow.split('.');
  const code = url.searchParams.get('code');
  if (!/^[0-9a-f]{64}$/.test(state) || !/^[0-9a-f]{64}$/.test(verifier) || state !== url.searchParams.get('state') || !code) {
    return authError('Sign-in could not be completed. Return to the studio and try again.');
  }

  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
      code_verifier: verifier, redirect_uri: callback, grant_type: 'authorization_code',
    }),
  });
  if (!tokenResponse.ok) return authError('Google sign-in expired. Return to the studio and try again.');
  const {access_token} = await tokenResponse.json();
  if (typeof access_token !== 'string') return authError('Google sign-in did not return a token.');
  const profileResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: {Authorization: `Bearer ${access_token}`},
  });
  if (!profileResponse.ok) return authError('Unable to verify your Google account.');
  const {sub, email, email_verified: verifiedEmail} = await profileResponse.json();
  if (typeof sub !== 'string' || !/^[A-Za-z0-9_-]{1,255}$/.test(sub)) return authError('Unable to verify your Google account.');

  if (verifiedEmail !== true || typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return authError('A verified Google email address is required.');
  }
  await captureSignup(email.trim().toLowerCase(), env);
  return redirect('/', [cookie(flowName, '', 0), cookie(sessionName, await signedSession(sub, env.SESSION_SECRET), sessionSeconds)]);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const configured = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.SESSION_SECRET?.length >= 32 && env.CRM_API_KEY && env.CRM_BUSINESS_ID);
    try {
      if (url.pathname.startsWith('/auth/')) {
        if (!configured) return authError('Google registration is not yet configured.', 503);
        if (request.method === 'GET' && url.pathname === '/auth/google') return await start(env);
        if (request.method === 'GET' && url.pathname === '/auth/google/callback') return await finish(request, url, env);
        if (request.method === 'POST' && url.pathname === '/auth/logout' && request.headers.get('Origin') === url.origin) {
          return redirect('/', [cookie(sessionName, '', 0)]);
        }
        return authError('Not found.', 404);
      }
      const isStudio = url.pathname === '/' || url.pathname === '/index.html';
      if (!configured && env.AUTH_REQUIRED === '1' && isStudio) {
        return authError('Studio sign-in is temporarily unavailable. Please try again.', 503);
      }
      if (configured && isStudio) {
        const authenticated = await validSession(request, env.SESSION_SECRET);
        const original = await env.ASSETS.fetch(new Request(new URL('/', url), request));
        const headers = new Headers(original.headers);
        headers.set('Cache-Control', 'private, no-store');
        headers.delete('ETag');
        const page = new Response(original.body, {status: original.status, headers});
        const rewriter = new HTMLRewriter();
        if (authenticated) {
          return rewriter.on('.studio-menu nav', {element(el) {
            el.append('<form action="/auth/logout" method="post"><button>Sign out</button></form>', {html: true});
          }}).transform(page);
        }
        return rewriter.on('#instrument', {element(el) {
          el.setInnerContent('<section class="panel help registration"><h1>Register to use Music Acid</h1><p>Sign in with Google to use the hosted studio. We use your Google account ID to sign you in and add your verified email to the M3DS AI CRM to record your registration. This does not subscribe you to marketing. <a href="https://m3dsai.com/privacy-policy/">Privacy policy</a> Your camera stays off until you start it inside the studio.</p><p><a href="/auth/google">Continue with Google</a></p></section>', {html: true});
        }}).on('script[src]', {element(el) { el.remove(); }}).transform(page);
      }
      return env.ASSETS.fetch(request);
    } catch {
      return authError('Sign-in is temporarily unavailable. Please try again.', 503);
    }
  },
};
