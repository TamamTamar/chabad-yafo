import DonationCampaignPage from "../Campaign/DonationCampaignPage";
import { hanukkahConfig } from "./hanukkahConfig";

export default function Hanukkah() {
    return <DonationCampaignPage layout="activities" data={hanukkahConfig} />;
}
