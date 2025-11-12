import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import userRoutes from "./routes/users.js";
import countryRoutes from "./routes/countries.js";
import officeRoutes from "./routes/offices.js";
import rolesRoutes from "./routes/roles.js";
import policyRoutes from "./routes/policies.js";
import holidayRoutes from "./routes/holidays.js";
import contractTimeOffTypesRoutes from "./routes/contractRelationTypes.js";
import balanceRoutes from "./routes/balances.js";
import timeOffRequestRoutes from "./routes/timeOffRequests.js";
import userHolidayRoutes from "./routes/userHolidays.js";

dotenv.config();

const app = express();
app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json());
// Serve 'uploads' as static after app initialization
app.use("/uploads", express.static("public/uploads"));
// Routes
app.use("/offices", officeRoutes);
app.use("/users", userRoutes);
app.use("/countries", countryRoutes);
app.use("/roles", rolesRoutes);
app.use("/policies", policyRoutes);
app.use("/holidays", holidayRoutes);
app.use("/contract-time-off-types", contractTimeOffTypesRoutes);
app.use("/balances", balanceRoutes);
app.use("/time-off-requests", timeOffRequestRoutes);
app.use("/user-holidays", userHolidayRoutes);

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
