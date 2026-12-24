import mongoose from "mongoose";

// MongoDB database se connect karne ka reusable function
async function connectDB() {
  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri) {
    console.error("ERROR: MONGO_URI is missing in backend/.env file.");
    process.exit(1);
  }

  try {
    const conn = await mongoose.connect(mongoUri);
    console.log(`MongoDB Connected: ${conn.connection.host}/${conn.connection.name}`);
  } catch (error) {
    console.error(`MongoDB Connection Error: ${error.message}`);
    console.error(
      "Tip: Check that local MongoDB is running OR update MONGO_URI in backend/.env with your MongoDB Atlas URI."
    );
    process.exit(1);
  }
}

export default connectDB;
