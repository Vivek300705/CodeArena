const mongoose = require("mongoose");
const MONGODB_URI = "mongodb+srv://codearena:codearena123@cluster0.0vqtiyo.mongodb.net/?appName=Cluster0";

async function main() {
  await mongoose.connect(MONGODB_URI, { dbName: "codearena" });
  const db = mongoose.connection.db;
  
  const problem = await db.collection("problems").findOne({ title: /3Sum/i });
  if (problem) {
    const cppDriver = problem.driverCode?.find(d => d.language === "cpp");
    console.log("DRIVER:");
    console.log(cppDriver?.code || "No driver code");
  } else {
    console.log("Problem not found");
  }
  
  process.exit(0);
}

main();
