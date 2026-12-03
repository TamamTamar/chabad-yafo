import { Router } from "express";
import { getPublicCampaign } from "../controllers/campaignController";

export const campaignRoutes = Router();
campaignRoutes.get("/:slug", getPublicCampaign);
