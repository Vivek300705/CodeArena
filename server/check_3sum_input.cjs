const mongoose = require("mongoose");
const MONGODB_URI = "mongodb+srv://codearena:codearena123@cluster0.0vqtiyo.mongodb.net/?appName=Cluster0";

async function main() {
  await mongoose.connect(MONGODB_URI, { dbName: "codearena" });
  const db = mongoose.connection.db;
  
  const problem = await db.collection("problems").findOne({ title: /3Sum/i });
  if (problem) {
    console.log("EXAMPLES:");
    console.log(JSON.stringify(problem.examples, null, 2));
    console.log("TESTCASES:");
    console.log(JSON.stringify(problem.testcases, null, 2));
  } else {
    console.log("Problem not found");
  }
  
  process.exit(0);
}

main();
