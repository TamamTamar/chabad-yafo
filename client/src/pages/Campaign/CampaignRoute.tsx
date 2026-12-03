import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { getPublicCampaign } from "../../services/campaignService";
import DonationCampaignPage from "./DonationCampaignPage";
import type { ActivitiesCampaignData } from "./types";
import styles from "./CampaignRoute.module.scss";

function CampaignLoader({ slug }: { slug: string }) {
    const [data, setData] = useState<ActivitiesCampaignData>();
    const [error, setError] = useState<string>();

    useEffect(() => {
        const controller = new AbortController();

        getPublicCampaign(slug, controller.signal)
            .then((result) => {
                if (!controller.signal.aborted) setData(result);
            })
            .catch((requestError: unknown) => {
                if (controller.signal.aborted) return;
                setError(isAxiosError(requestError) && requestError.response?.status === 404
                    ? "הקמפיין אינו זמין כרגע."
                    : "טעינת הקמפיין נכשלה. אפשר לנסות שוב ברענון העמוד.");
            });

        return () => controller.abort();
    }, [slug]);

    if (error) return <main dir="rtl" lang="he"><p className={styles.message} role="alert">{error}</p></main>;
    if (!data) return <main dir="rtl" lang="he"><p className={styles.message} role="status">טוען את הקמפיין…</p></main>;

    return <DonationCampaignPage layout="activities" data={data} />;
}

export default function CampaignRoute({ fixedSlug }: { fixedSlug?: string }) {
    const { slug } = useParams();
    const campaignSlug = fixedSlug ?? slug;

    return campaignSlug ? <CampaignLoader key={campaignSlug} slug={campaignSlug} /> : null;
}
