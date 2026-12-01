// Read a public display name or let a signed-in owner change their own name.
import { getResumeOwnerId, signInRequired } from '../../server/auth.js';
import { connectDatabase } from '../../server/database.js';
import { ResumeUser, resumeIdPattern } from '../../server/models.js';

const headers = { 'Cache-Control': 'no-store' };

export default async (request) => {
  if (request.method !== 'GET' && request.method !== 'PUT') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, PUT' } });
  }

  // A resume ID can look up a public name. Every write uses the ID from the token.
  const publicId = new URL(request.url).searchParams.get('resume');
  const publicRead = request.method === 'GET' && publicId !== null;
  if (publicRead && !resumeIdPattern.test(publicId)) {
    return Response.json({ error: 'Invalid resume ID.' }, { status: 400, headers });
  }
  const ownerId = publicRead ? publicId : await getResumeOwnerId(request);
  if (!ownerId) return signInRequired();

  try {
    if (request.method === 'GET') {
      await connectDatabase();
      const profile = await ResumeUser.findById(ownerId).select('displayName').lean();
      return Response.json({ displayName: profile?.displayName ?? '' }, { headers });
    }

    const body = await request.json();
    if (typeof body?.displayName !== 'string') {
      return Response.json({ error: 'Provide a display name as text.' }, { status: 400, headers });
    }
    await connectDatabase();
    // Upsert creates the profile on the first save and updates it on later saves.
    const profile = await ResumeUser.findByIdAndUpdate(
      ownerId,
      { $set: { displayName: body.displayName } },
      { upsert: true, runValidators: true, returnDocument: 'after' }
    );
    return Response.json({ displayName: profile.displayName }, { headers });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return Response.json({ error: 'Send the display name as JSON.' }, { status: 400, headers });
    }
    if (error.name === 'ValidationError') {
      return Response.json({ error: 'Use a display name of 80 characters or fewer.' }, { status: 400, headers });
    }
    console.error('Resume profile API error:', error.name);
    return Response.json({ error: 'Could not load or save the display name.' }, { status: 500, headers });
  }
};

export const config = { path: '/api/resume-profile' };
