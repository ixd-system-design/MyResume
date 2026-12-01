// Defines the public profile and resume item records stored in MongoDB.
import mongoose from 'mongoose';

export const resumeIdPattern = /^[0-9a-f]{64}$/;

const resumeUserSchema = new mongoose.Schema({
  // This ID also appears as ownerId on all of this user's resume items.
  _id: { type: String, required: true, match: resumeIdPattern },
  displayName: { type: String, trim: true, maxlength: 80, default: '' }
}, { collection: 'resume_users', autoIndex: false });

const resumeItemSchema = new mongoose.Schema({
  // The API sets this from the signed-in account when it saves an experience.
  ownerId: { type: String, required: true, match: resumeIdPattern },
  job_title: { type: String, required: true, trim: true, maxlength: 100 },
  start_year: { type: Number, required: true, min: 1900, max: 2100, validate: Number.isInteger },
  end_year: { type: Number, min: 1900, max: 2100, validate: Number.isInteger },
  employer: { type: String, required: true, trim: true, maxlength: 100 },
  accomplishment: { type: String, required: true, trim: true, maxlength: 1000 },
  url: { type: String },
  image: { type: String, match: /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/ }
}, { collection: 'resume_items', autoIndex: false });

export const ResumeUser = mongoose.models.ResumeUser || mongoose.model('ResumeUser', resumeUserSchema);
export const ResumeItem = mongoose.models.ResumeItem || mongoose.model('ResumeItem', resumeItemSchema);
