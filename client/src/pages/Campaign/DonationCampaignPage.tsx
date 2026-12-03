import type { ActivitiesCampaignData, DonationCampaignConfig } from "./types";
import ActivitiesCampaignView from "./views/ActivitiesCampaignView";
import StandardCampaignView from "./views/StandardCampaignView";

type Props =
  | { layout?: "standard"; config: DonationCampaignConfig }
  | { layout: "activities"; data: ActivitiesCampaignData };

export default function DonationCampaignPage(props: Props) {
  if (props.layout === "activities") {
    return <ActivitiesCampaignView {...props.data} />;
  }

  return <StandardCampaignView config={props.config} />;
}
