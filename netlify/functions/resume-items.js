// Serves public resumes, the resume directory, and the signed-in owner's view.
import { getResumeOwnerId, signInRequired } from '../../server/auth.js';
import { connectDatabase } from '../../server/database.js';
import { ResumeItem } from '../../server/models.js';

const headers = { 'Cache-Control': 'no-store' };

// Choose the requested view and check the token for My resume requests.
export default async (request) => {
  if (request.method !== 'GET') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET' } });
  }

  const query = new URL(request.url).searchParams;
  const mine = query.get('mine') === '1';
  const directory = query.get('directory') === '1';
  const resume = query.get('resume') ?? 'sample';
  if (resume !== 'sample' && !/^[0-9a-f]{64}$/.test(resume)) {
    return Response.json({ error: 'Invalid resume ID.' }, { status: 400, headers });
  }
  const ownerId = mine ? await getResumeOwnerId(request) : null;
  if (mine && !ownerId) return signInRequired();

  try {
    await connectDatabase();
    if (directory && !mine) {
      // Use the most recently added experience to label each resume in the directory.
      const resumes = await ResumeItem.aggregate([
        { $match: { ownerId: { $type: 'string' } } },
        { $sort: { _id: -1 } },
        { $group: {
          _id: '$ownerId',
          job_title: { $first: '$job_title' },
          employer: { $first: '$employer' }
        } },
        { $sort: { job_title: 1, employer: 1, _id: 1 } },
        { $project: { _id: 0, id: '$_id', job_title: 1, employer: 1 } }
      ]);
      return Response.json(resumes, { headers });
    }

    // The sample page reads legacy items that have no owner.
    const publicOwnerId = resume === 'sample' ? null : resume;
    const items = await ResumeItem.find({ ownerId: ownerId ?? publicOwnerId }).select('-ownerId').lean();
    return Response.json(mine ? { items, resumeId: ownerId } : items, { headers });
  } catch (error) {
    console.error('Resume API error:', error.name);
    return Response.json({ error: 'Unable to process the request. Please try again later.' }, { status: 500 });
  }
};

export const config = { path: '/api/resume-items' };
