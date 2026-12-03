import type { ReactNode } from "react";
import styles from "../DonationCampaignPage.module.scss";
import CampaignHeroImage from "./CampaignHeroImage";

type Props = {
  imageUrl: string;
  variant?: "default" | "compact";
  children: ReactNode;
};

export default function CampaignHeader({ imageUrl, variant, children }: Props) {
  return (
    <>
      <CampaignHeroImage imageUrl={imageUrl} variant={variant} />
      <header className={styles.header}>
        <div className={styles.headerInner}>{children}</div>
      </header>
    </>
  );
}
