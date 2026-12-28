import mongoose from "mongoose";

// MongoDB database se connect karne ka reusable function
async function connectDB() {
  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri) {
    console.error("ERROR: MONGO_URI is missing. Set it in backend/.env locally or in Railway Variables.");
    process.exit(1);
  }

  try {
    const conn = await mongoose.connect(mongoUri);
    console.log(`MongoDB Connected: ${conn.connection.host}/${conn.connection.name}`);
  } catch (error) {
    console.error(`MongoDB Connection Error: ${error.message}`);
    console.error(
      "Tip: Check that MongoDB is running OR verify MONGO_URI in backend/.env / Railway Variables (and Atlas IP allowlist)."
    );
    process.exit(1);
  }
}

export default connectDB;
