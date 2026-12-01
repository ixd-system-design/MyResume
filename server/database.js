import mongoose from 'mongoose';

let connectionPromise;

// Reuse the connection when Netlify runs another request in the same process.
export async function connectDatabase() {
  if (mongoose.connection.readyState === 1) return;
  if (!connectionPromise) {
    const uri = process.env.MONGODB_URI;
    if (!uri) throw new Error('MONGODB_URI is not configured');
    // Concurrent requests share the same connection attempt.
    connectionPromise = mongoose.connect(uri).finally(() => {
      connectionPromise = undefined;
    });
  }
  await connectionPromise;
}
