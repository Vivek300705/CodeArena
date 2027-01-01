const mongoose = require("mongoose");
const { MONGODB_URI } = process.env; // never write the address here: this repo is public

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
