import { parseSubmission, SubmissionError, validateDirectory } from './listing.mjs';
import { maintenance } from './maintenance.mjs';
import { proposeListing } from './github.mjs';

// Bound the body even for requests without a Content-Length header.
async function readBody(request, limit, message) {
  const tooLarge = () => new SubmissionError(message, 413);
  if (Number(request.headers.get('Content-Length')) > limit) throw tooLarge();
  if (!request.body) throw new SubmissionError('The form is empty.');
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body) {
    size += chunk.byteLength;
    if (size > limit) throw tooLarge();
    chunks.push(chunk);
  }
  return new Blob(chunks);
}

async function readForm(request) {
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('multipart/form-data;')) {
    throw new SubmissionError('Expected a listing form.', 415);
  }
  const body = await readBody(request, 550 * 1024, 'Submission too large. Choose a smaller image.');
  let form;
  try {
    form = await new Response(body, {headers: {'Content-Type': request.headers.get('Content-Type')}}).formData();
  } catch {
    throw new SubmissionError('Invalid form data.');
  }
  const fields = [...form.keys()];
  if (fields.length !== new Set(fields).size ||
      fields.some(key => !['listing', 'image', 'public_email', 'cf-turnstile-response'].includes(key))) {
    throw new SubmissionError('Unexpected form fields.');
  }
  return form;
}

async function verify(token, action, env, site, ip) {
  const invalid = () => new SubmissionError('Complete the verification again and resubmit.', 403);
  if (typeof token !== 'string' || !token || token.length > 2048) throw invalid();
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', redirect: 'manual',
    body: new URLSearchParams({secret: env.TURNSTILE_SECRET, response: token, remoteip: ip})
  });
  if (!response.ok) throw new SubmissionError('Verification is unavailable. Try again later.', 503);
  const result = await response.json();
  if (result.success !== true || result.hostname !== site.hostname || result.action !== action) throw invalid();
}

export default {
  async fetch(request, env) {
    const site = new URL(env.SITE_URL);
    const headers = {'Cache-Control': 'no-store', 'Vary': 'Origin'};
    const reply = (status, data) => Response.json(data, {status, headers});
    const path = new URL(request.url).pathname;
    const maintain = path === '/api/submit/maintenance';
    if (!maintain && path !== '/api/submit') return reply(404, {error: 'Unknown endpoint.'});
    if (request.headers.get('Origin') !== site.origin) return reply(403, {error: 'Origin not allowed.'});
    headers['Access-Control-Allow-Origin'] = site.origin;
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers});
    if (request.method !== 'POST') return reply(405, {error: 'Use POST.'});
    if (!env.GITHUB_TOKEN || !env.TURNSTILE_SECRET || !env.SUBMISSIONS) {
      return reply(503, {error: 'Submissions are not configured yet.'});
    }
    try {
      const ip = request.headers.get('CF-Connecting-IP') || '';
      const {success} = await env.SUBMISSIONS.limit({key: ip || 'unknown'});
      if (!success) throw new SubmissionError('Too many requests. Wait a minute before trying again.', 429);
      if (maintain) {
        if (!env.MAINTENANCE_CLIENT_ID || !env.MAINTENANCE_CLIENT_SECRET) {
          throw new SubmissionError('GitHub sign-in for maintenance has not been configured yet.', 503);
        }
        if (request.headers.get('Content-Type') !== 'application/json') throw new SubmissionError('Expected JSON.', 415);
        const body = await readBody(request, 3 * 1024 * 1024, 'Split these changes into smaller proposals.');
        let input;
        try { input = JSON.parse(await body.text()); }
        catch { throw new SubmissionError('Invalid maintenance request.'); }
        // The sign-in bootstrap only returns public settings. All submissions
        // require a maintenance token before exchanging a code with GitHub.
        const redirect = env.SITE_URL + '/maintenance.html';
        if (input?.start === true && Object.keys(input).length === 1) {
          return reply(200, {clientId: env.MAINTENANCE_CLIENT_ID, redirect});
        }
        await verify(input?.['cf-turnstile-response'], 'maintenance', env, site, ip);
        const result = await maintenance(env, input, redirect);
        return reply(201, result);
      }
      const form = await readForm(request);
      const submission = await parseSubmission(form);
      await verify(form.get('cf-turnstile-response'), 'listing', env, site, ip);
      await validateDirectory(env.SITE_URL, submission);
      const number = await proposeListing(env, submission);
      return reply(201, {number});
    } catch (error) {
      if (error instanceof SubmissionError) return reply(error.status, {error: error.message});
      console.error('Submission failed', error.name);
      return reply(502, {error: 'The directory is temporarily unavailable. Please try again later.'});
    }
  }
};
