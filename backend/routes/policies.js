import express from "express";
import {
  getPoliciesByCountryId,
  getPolicyById,
  createPolicy,
  updatePolicy,
  deletePolicy,
  getAllTimeOffTypes,
  getRuleTypesByTimeOffTypeId,
  getRuleTypesByTimeOffTypeAndCountry,
  getAllRuleTypes,
  getPolicyRulesByPolicyId,
  getAvailableTimeOffTypesForUser,
  createPolicyRule,
  updatePolicyRule,
  deletePolicyRule,
  deletePolicyRulesByPolicyId,
  insertVacationIncreaseRuleType,
  checkPolicyExists,
} from "../controllers/policies.js";
import { authenticateToken } from "../middleware/auth.js";

const router = express.Router();


router.use(authenticateToken);

//Time off types routes 
router.get("/time-off-types", getAllTimeOffTypes);

//Rule types routes
router.get("/rule-types", getAllRuleTypes);
router.get("/timeoff/:timeOffTypeId/rule-types", getRuleTypesByTimeOffTypeId);
router.get(
  "/timeoff/:timeOffTypeId/country/:countryId/rule-types",
  getRuleTypesByTimeOffTypeAndCountry
);

//Policy routes
router.get("/country/:countryId", getPoliciesByCountryId);
router.get("/:id", getPolicyById);
router.post("/", createPolicy);
router.put("/:id", updatePolicy);
router.delete("/:id", deletePolicy);

//Policy rules routes
router.get("/:policyId/rules", getPolicyRulesByPolicyId);
router.post("/rules", createPolicyRule);
router.put("/rules/:id", updatePolicyRule);
router.delete("/rules/:id", deletePolicyRule);
router.delete("/:policyId/rules", deletePolicyRulesByPolicyId);

//User-specific routes
router.get("/user/:userId/time-off-types", getAvailableTimeOffTypesForUser);

//Setup routes
router.post("/setup/vacation-increase-rule", insertVacationIncreaseRuleType);

//Check policy existence route
router.get("/check/:countryId/:contractType/:timeOffTypeId", checkPolicyExists);

export default router;
