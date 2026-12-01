// Serves public resumes, the resume directory, and the signed-in owner's view.
import { getResumeOwnerId, signInRequired } from '../../server/auth.js';
import { connectDatabase } from '../../server/database.js';
import { ResumeItem, ResumeUser, resumeIdPattern } from '../../server/models.js';

const headers = { 'Cache-Control': 'no-store' };

// List one resume per owner. The newest item gives older resumes a fallback label.
function listPublicResumes() {
  return ResumeItem.aggregate([
    { $match: { ownerId: { $type: 'string' } } },
    { $sort: { _id: -1 } },
    { $group: {
      _id: '$ownerId',
      job_title: { $first: '$job_title' },
      employer: { $first: '$employer' }
    } },
    // Join the owner ID on the items to the same ID on the public profile.
    { $lookup: { from: ResumeUser.collection.name, localField: '_id', foreignField: '_id', as: 'profile' } },
    { $project: {
      _id: 0,
      id: '$_id',
      displayName: { $arrayElemAt: ['$profile.displayName', 0] },
      job_title: 1,
      employer: 1
    } },
    { $sort: { displayName: 1, job_title: 1, employer: 1, id: 1 } }
  ]);
}

// Choose the requested view and check the token for My resume requests.
export default async (request) => {
  if (request.method !== 'GET') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET' } });
  }

  const query = new URL(request.url).searchParams;
  const mine = query.get('mine') === '1';
  const directory = query.get('directory') === '1';
  const resumeId = query.get('resume');
  if (resumeId !== null && !resumeIdPattern.test(resumeId)) {
    return Response.json({ error: 'Invalid resume ID.' }, { status: 400, headers });
  }
  if (!mine && !directory && resumeId === null) {
    return Response.json({ error: 'Choose a resume or request the directory.' }, { status: 400, headers });
  }
  // My resume uses the identity from the verified token. Public reads use the URL.
  const ownerId = mine ? await getResumeOwnerId(request) : null;
  if (mine && !ownerId) return signInRequired();

  try {
    await connectDatabase();
    if (directory && !mine) {
      const resumes = await listPublicResumes();
      return Response.json(resumes, { headers });
    }

    const items = await ResumeItem.find({ ownerId: ownerId ?? resumeId }).select('-ownerId').lean();
    return Response.json(mine ? { items, resumeId: ownerId } : items, { headers });
  } catch (error) {
    console.error('Resume API error:', error.name);
    return Response.json({ error: 'Unable to process the request. Please try again later.' }, { status: 500 });
  }
};

export const config = { path: '/api/resume-items' };
