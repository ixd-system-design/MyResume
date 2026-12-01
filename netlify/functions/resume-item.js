// Handles resume writes and checks that each caller owns the item they change.
import mongoose from "mongoose";
import { getResumeOwnerId, signInRequired } from "../../server/auth.js";
import { connectDatabase } from "../../server/database.js";
import { ResumeItem } from "../../server/models.js";

const editableFields = ["job_title", "start_year", "end_year", "employer", "accomplishment", "url", "image"];

// Create, replace, or delete an experience after verifying the caller's token.
export default async (request) => {
  if (!["POST", "PUT", "DELETE"].includes(request.method)) {
    return new Response("Method not allowed", {
      status: 405,
      headers: { Allow: "POST, PUT, DELETE" },
    });
  }

  const ownerId = await getResumeOwnerId(request);
  if (!ownerId) return signInRequired();

  try {
    // MongoDB assigns the ID on creation. Edits and deletes need an existing item ID.
    const creating = request.method === "POST";
    const id = new URL(request.url).searchParams.get("id");
    if (!creating && !mongoose.isObjectIdOrHexString(id)) {
      return Response.json({ error: "Missing or invalid item ID." }, { status: 400 });
    }

    // Match both IDs in MongoDB so an edit or delete can only affect the caller's item.
    const filter = { _id: id, ownerId };
    if (request.method === "DELETE") {
      await connectDatabase();
      const item = await ResumeItem.findOneAndDelete(filter);
      if (!item) return Response.json({ error: "Item not found." }, { status: 404 });
      return Response.json({ message: "Item deleted successfully.", id: item._id });
    }

    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return Response.json({ error: "Provide a JSON object for the experience." }, { status: 400 });
    }
    // Copy experience fields from the request and take ownership from the verified token.
    const data = { ownerId };
    for (const field of editableFields) {
      if (Object.hasOwn(body, field)) data[field] = body[field];
    }

    await connectDatabase();
    // A replacement keeps the verified owner and validates the full set of experience fields.
    const item = creating
      ? await ResumeItem.create(data)
      : await ResumeItem.findOneAndReplace(filter, data, { returnDocument: "after", runValidators: true });
    if (!item) return Response.json({ error: "Item not found." }, { status: 404 });
    // The browser needs the item fields and item ID to show the saved experience.
    const saved = item.toObject();
    delete saved.ownerId;
    return Response.json(saved, { status: creating ? 201 : 200 });
  } catch (error) { 
    console.error("API error:", error.name, error.message);
    if (error instanceof mongoose.Error.ValidationError) {
      return Response.json({ error: "Validation failed, check item fields." }, { status: 400 });
    }
    if (error instanceof mongoose.Error.CastError) {
      return Response.json({ error: "Cast Error, check ID format." }, { status: 400 });
    } 
    if (error instanceof SyntaxError) {
      return Response.json({ error: "Syntax Error, check JSON format." }, { status: 400 });
    }
    return Response.json( { error: "Server Error." },{ status: 500 });
  }
};

export const config = { path: "/api/resume-item" };
