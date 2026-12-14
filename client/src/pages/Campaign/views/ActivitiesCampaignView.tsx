import GeographicLightingMap from "../../Hanukkah/map/GeographicLightingMap";
import { ArrowDown, ArrowUpLeft, CalendarDays, MapPin, Flame, HeartHandshake } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import type { DonationType } from "../../../services/campaignService";
import type { ActivitiesCampaignData, CampaignActivityItem } from "../types";
import CampaignHeader from "../components/CampaignHeader";
import CampaignIntro from "../components/CampaignIntro";
import CampaignDonationSelection from "../components/CampaignDonationSelection";
import styles from "./ActivitiesCampaignView.module.scss";

const money = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const eventDateFormat = new Intl.DateTimeFormat("he-IL", { weekday: "long", day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" });

const donationLabels: Record<DonationType, string> = {
    exclusive: "הקדשה בלעדית",
    shared: "הקדשה משותפת",
    units: "תרומה לפי יחידות",
    free: "תרומה בסכום לבחירה",
};

function CampaignProgress({ goal, raisedAmount }: { goal?: number; raisedAmount?: number }) {
    return (
        <section className={styles.progress} aria-label="התקדמות הגיוס">
            <strong>התקדמות הגיוס</strong>
            {raisedAmount == null ? (
                <p>נתוני הגיוס יוצגו כאן כשיהיו זמינים.</p>
            ) : (
                <>
                    <p>גויסו {money.format(raisedAmount)}</p>
                    {goal != null && goal > 0 && (
                        <progress aria-label="התקדמות ביחס ליעד" value={raisedAmount} max={goal} />
                    )}
                </>
            )}
        </section>
    );
}

function DonationPriceHint({ item }: { item: CampaignActivityItem }) {
    const config = item.donation;
    if (!config || item.available === false) return null;
    const amount = config.type === "units" ? config.unitPrice * config.minQuantity : Math.min(...config.options.map(option => option.amount));
    return Number.isFinite(amount) ? <p className={styles.priceHint}>החל מ־<strong>{money.format(amount)}</strong></p> : null;
}

function CampaignGraphic({ parade = false }: { parade?: boolean }) {
    return <svg viewBox="0 0 640 400" className={styles.campaignGraphic} aria-hidden="true">
        {parade ? <>
            <path d="M-30 330 Q220 180 670 295 M-30 365 Q240 212 670 335" fill="none" stroke="#c6a56d" strokeWidth="1" opacity=".4" />
            {[0, 1, 2].map((n) => <g key={n} transform={`translate(${80 + n * 165} ${180 - n * 19}) scale(${1 - n * .1})`}>
                <path d="M0 60 L18 25 H112 L133 60 V106 H0 Z M20 58 H110 M43 25 V58 M88 25 V58" fill="#19334f" stroke="#ddbf89" strokeWidth="2" />
                <circle cx="25" cy="108" r="12" fill="#0b1728" stroke="#ddbf89" /><circle cx="108" cy="108" r="12" fill="#0b1728" stroke="#ddbf89" />
                <path d="M65 24 V-96" fill="none" stroke="#f5d49d" strokeWidth="2" />
                {[9,23,37,51,79,93,107,121].map((x, i) => <path key={x} d={`M${x} -78 V-48 L65 ${8 - (i < 4 ? i : 7 - i) * 13}`} fill="none" stroke="#f5d49d" strokeWidth="2" />)}
                {[9,23,37,51,65,79,93,107,121].map(x => <ellipse key={x} cx={x} cy={x === 65 ? -105 : -85} rx="3" ry="7" fill="#ffda8a" />)}
                <ellipse cx="65" cy="-60" rx="65" ry="45" fill="#d8af69" opacity=".05" />
            </g>)}
        </> : <>
            <circle cx="340" cy="180" r="132" fill="none" stroke="#c9a35c" strokeWidth=".7" opacity=".25" />
            <circle cx="340" cy="180" r="158" fill="none" stroke="#c9a35c" strokeWidth=".5" opacity=".15" />
            <g transform="translate(180 125) rotate(-8 120 100)">
                <path d="M0 30 L140 0 L268 52 L130 90 Z" fill="#23445d" stroke="#e4c084" />
                <path d="M0 30 V181 L130 238 V90 Z" fill="#122a40" stroke="#e4c084" />
                <path d="M130 90 V238 L268 197 V52 Z" fill="#19334f" stroke="#e4c084" />
                <path d="M80 12 L207 70 V215 M60 56 V208" fill="none" stroke="#e4c084" strokeWidth="10" opacity=".7" />
                <path d="M190 34 V-55" fill="none" stroke="#f5d49d" strokeWidth="2" />
                {[134,148,162,176,204,218,232,246].map((x, i) => <path key={x} d={`M${x} -36 V-10 L190 ${33 - (i < 4 ? i : 7 - i) * 12}`} fill="none" stroke="#f5d49d" strokeWidth="2" />)}
                {[134,148,162,176,190,204,218,232,246].map(x => <ellipse key={x} cx={x} cy={x === 190 ? -63 : -44} rx="3" ry="7" fill="#ffda8a" />)}
            </g>
        </>}
    </svg>;
}

function CityLights({ item, onSelect }: { item: CampaignActivityItem; onSelect: (item: CampaignActivityItem, location?: string) => void }) {
    const [active, setActive] = useState(0);
    const reducedMotion = useReducedMotion();
    const locations = item.lightingLocations ?? (item.details ?? []).map(name => ({ id: name, name, description: "", location: name, schedule: [] as string[], image: undefined as string | undefined, imageAlt: undefined as string | undefined }));
    const selectedLocation = locations[active];
    return <section className={styles.citySection} aria-labelledby="campaign-lights">
        <div className={styles.cityIntro} data-reveal>
            <h2 id="campaign-lights" tabIndex={-1}>עיר אחת.{" "}<br /><em>הרבה נקודות אור.</em></h2>
            <p>ממוקדי ההדלקה של חב״ד יפו. בחרו נקודת אור והקדישו את הפעילות.</p>
        </div>
        <div className={styles.cityComposition}>
            <GeographicLightingMap locations={locations} active={active} onSelect={setActive} />
            <div className={styles.locationDetail} id="light-location-detail" data-reveal>
                <AnimatePresence initial={false}>
                    {selectedLocation && <motion.div key={selectedLocation.id} className={styles.locationPanel}
                        initial={{ opacity: 0, y: reducedMotion ? 0 : 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reducedMotion ? 0 : -5 }} transition={{ duration: reducedMotion ? 0 : .25 }}>
                        <div className={styles.locationCopy}>
                            <h3>{selectedLocation.name}</h3>
                            {selectedLocation.schedule.length > 0 && <p className={styles.locationFacts}><CalendarDays size={15} aria-hidden="true" />{selectedLocation.schedule.join(" · ")}</p>}
                        </div>
                    </motion.div>}
                </AnimatePresence>
                <span className={styles.locationAnnouncement} role="status">{selectedLocation?.name}</span>
                <button className={styles.button} type="button" disabled={item.available === false} onClick={() => selectedLocation && onSelect(item, selectedLocation.id)}>הקדישו הדלקה כאן<ArrowUpLeft size={18} aria-hidden="true" /></button>
            </div>
        </div>
    </section>;
}

function CampaignProductCard({ item, index, onSelect }: { item: CampaignActivityItem; index: number; onSelect: () => void }) {
    const event = Boolean(item.eventDate);
    return <article className={`${styles.productCard} ${event ? styles.featuredProduct : ""}`} data-reveal>
        <figure className={styles.productMedia}>
            {item.image ? item.eventDate && item.imageFit === "contain" ? <a href={item.image} target="_blank" rel="noopener noreferrer" aria-label={`פתיחת מודעת ${item.title} בגודל מלא (בלשונית חדשה)`}>
                <img src={item.image} alt={item.imageAlt ?? ""} loading="lazy" style={{ objectPosition: item.imagePosition, objectFit: item.imageFit }} />
                <span className={styles.posterLink}>למודעה המלאה <ArrowUpLeft size={14} aria-hidden="true" /></span>
            </a> : <img src={item.image} alt={item.imageAlt ?? ""} loading="lazy" style={{ objectPosition: item.imagePosition, objectFit: item.imageFit }} /> : <CampaignGraphic parade={item.visual === 'parade'} />}
            <span className={styles.activityNumber} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
        </figure>
        <div className={styles.productCopy}>
            <h3><button type="button" className={styles.productTrigger} disabled={item.available === false} onClick={onSelect} aria-label={`${item.title} — פרטים ותרומה`}>{item.title}</button></h3>
            <p className={styles.productDescription}>{event && item.eventDate ? <time dateTime={item.eventDate}>{eventDateFormat.format(new Date(item.eventDate))}</time> : item.cardSummary ?? item.notice ?? item.description}</p>
            <div className={styles.productBottom}>
                <DonationPriceHint item={item} />
                <button type="button" className={styles.productAction} disabled={item.available === false} onClick={onSelect}>{event ? item.buttonLabel : "לפרטים ולתרומה"}<ArrowUpLeft size={17} aria-hidden="true" /></button>
            </div>
        </div>
    </article>;
}

function AdditionalDonation({ item, index, onSelect }: { item: CampaignActivityItem; index: number; onSelect: () => void }) {
    const Icon = item.visual === "gift" ? HeartHandshake : Flame;
    return <article className={styles.supportOption} data-reveal>
        <span className={styles.activityNumber} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
        <span className={styles.supportIcon}><Icon size={30} strokeWidth={1.3} aria-hidden="true" /></span>
        <div><h3><button type="button" className={styles.productTrigger} disabled={item.available === false} onClick={onSelect} aria-label={`${item.title} — פרטים ותרומה`}>{item.title}</button></h3><DonationPriceHint item={item} /></div>
        <ArrowUpLeft className={styles.supportArrow} size={22} aria-hidden="true" />
    </article>;
}

function ActivityCard({ item, onSelect, night }: { item: CampaignActivityItem; onSelect: () => void; night: boolean }) {
    return (
        <article className={`${styles.card} ${item.featured ? styles.featured : ""}`}>
            {item.image ? <figure className={styles.cardMedia}>
                <img className={styles.cardImage} src={item.image} alt={item.imageAlt ?? ""} loading="lazy" style={{ objectPosition: item.imagePosition, objectFit: item.imageFit }} />
                {item.imageCaption && <figcaption>{item.imageCaption}</figcaption>}
            </figure> : null}
            <div className={styles.cardBody}>
                {!night && <span className={styles.eyebrow}>{item.category}</span>}
                <h3>{item.title}</h3>
                {item.description && <p>{item.description}</p>}
                {item.location && <p className={styles.eventDetail}><MapPin size={16} aria-hidden="true" />{item.location}</p>}
                {item.eventDate && <time dateTime={item.eventDate}><CalendarDays size={16} aria-hidden="true" />{eventDateFormat.format(new Date(item.eventDate))}</time>}
                {item.details?.length ? <ul className={styles.details}>{item.details.map((detail) => <li key={detail}>{detail}</li>)}</ul> : null}
                {item.notice && <p className={styles.notice}>{item.notice}</p>}
                {item.donationType && <p className={styles.donationType}>{donationLabels[item.donationType]}</p>}
                {item.suggestedAmounts.length > 0 && (
                    <p>סכומים מוצעים · {item.suggestedAmounts.map((amount) => money.format(amount)).join(" · ")}</p>
                )}
                <div className={styles.donationAction}>
                <button type="button" className={styles.button} disabled={item.available === false} onClick={onSelect}>
                    {item.buttonLabel ?? "להשתתפות בתרומה או בהקדשה"}{night && <ArrowUpLeft size={18} aria-hidden="true" />}
                </button>
                </div>
            </div>
        </article>
    );
}

export default function ActivitiesCampaignView({ campaign, items }: ActivitiesCampaignData) {
    const [selected, setSelected] = useState<CampaignActivityItem>();
    const dialog = useRef<HTMLDialogElement>(null);
    const night = campaign.appearance === "night";
    const rootRef = useRef<HTMLElement>(null);
    const [selectedLocation, setSelectedLocation] = useState<string>();
    const primaryItems = items.filter(item => item.placement !== "additional");
    const additionalItems = items.filter(item => item.placement === "additional");
    const lightItem = items.find(item => item._id === campaign.lightItemId);
    const selectActivity = (item: CampaignActivityItem, location?: string) => {
        setSelectedLocation(location);
        setSelected(item);
    };

    useEffect(() => {
        const root = rootRef.current;
        if (!night || !root || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
        const observer = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.setAttribute("data-visible", "true");
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.08 });
        const elements = root.querySelectorAll<HTMLElement>("[data-reveal]");
        elements.forEach(element => {
            if (element.getBoundingClientRect().top > window.innerHeight) element.setAttribute("data-visible", "false");
            observer.observe(element);
        });
        return () => {
            observer.disconnect();
            elements.forEach(element => element.removeAttribute("data-visible"));
        };
    }, [night]);

    useEffect(() => {
        if (selected && dialog.current && !dialog.current.open) {
            dialog.current.showModal();
        }
    }, [selected]);

    return (
        <main ref={rootRef} className={`${styles.page} ${night ? styles.night : ""}`} dir="rtl" lang="he">
            {night ? <header className={styles.nightHero}>
                <img className={styles.heroPhoto} src={campaign.coverImage} alt="" fetchPriority="high" style={{ objectPosition: campaign.coverImagePosition, objectFit: campaign.coverImageFit }} />
                <div className={styles.heroContent}>
                    <p className={styles.heroEyebrow}>{campaign.subtitle}</p>
                    <h1>{(campaign.heroTitle ?? campaign.title).split("\n").map(line => <span key={line}>{line}</span>)}</h1>
                    <p className={styles.heroDescription}>{campaign.description}</p>
                    <a className={styles.heroButton} href="#campaign-lights" onClick={(event) => {
                        const target = document.getElementById("campaign-lights");
                        if (!target) return;
                        event.preventDefault();
                        target.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
                        target.focus({ preventScroll: true });
                    }}>{campaign.primaryButton?.label ?? "בחרו פעילות להקדשה"}<ArrowDown size={18} aria-hidden="true" /></a>
                </div>
            </header> : <CampaignHeader imageUrl={campaign.coverImage} variant="compact">
                <CampaignIntro title={campaign.title} description={campaign.description} />
                {campaign.primaryButton && (
                    <a className={styles.heroButton} href={campaign.primaryButton.href} onClick={(event) => {
                        if (campaign.primaryButton?.href !== "#campaign-activities") return;
                        const section = document.getElementById("campaign-activities");
                        if (!section) return;
                        event.preventDefault();
                        section.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
                        section.focus({ preventScroll: true });
                    }}>{campaign.primaryButton.label}<span aria-hidden="true"> ↓</span></a>
                )}
                {(campaign.fundraisingGoal != null || campaign.showProgress) && (
                    <div className={styles.fundraising}>
                        {campaign.fundraisingGoal != null && (
                            <p><strong>יעד גיוס · {money.format(campaign.fundraisingGoal)}</strong></p>
                        )}
                        {campaign.showProgress && <CampaignProgress goal={campaign.fundraisingGoal} />}
                    </div>
                )}
            </CampaignHeader>}

            {night && lightItem && <CityLights item={lightItem} onSelect={selectActivity} />}
            <section className={styles.activities} aria-labelledby="campaign-activities">
                <div className={styles.sectionIntro}>
                    <h2 id="campaign-activities" tabIndex={-1}>{night ? "חמש דרכים להאיר את יפו." : "פעילויות והקדשות"}</h2>
                    {night && <p>בחרו את הפעילות הקרובה ללבכם וקחו חלק באור של החג.</p>}
                </div>
                {items.length === 0 ? <p>אין כרגע פעילויות זמינות בקמפיין.</p> : (
                    night ? <div className={styles.productGrid}>
                        {[...primaryItems].sort((a, b) => Number(Boolean(b.eventDate)) - Number(Boolean(a.eventDate))).map((item, index) => <CampaignProductCard key={item._id} item={item} index={index} onSelect={() => selectActivity(item)} />)}
                    </div> : <div className={styles.grid}>
                        {items.map(item => <ActivityCard night={false} key={item._id} item={item} onSelect={() => selectActivity(item)} />)}
                    </div>
                )}
                {night && additionalItems.length > 0 && <section className={styles.supportSection} aria-labelledby="additional-donations">
                    <h2 id="additional-donations">עוד דרכים להוסיף אור</h2>
                    <div className={styles.supportGrid}>{additionalItems.map((item, index) => <AdditionalDonation key={item._id} item={item} index={primaryItems.length + index} onSelect={() => selectActivity(item)} />)}</div>
                </section>}
            </section>

            {night && <div className={styles.closingNote} data-reveal><span>חנוכה תשפ״ז</span><p>את האור הזה,<br /><em>מדליקים יחד.</em></p><a href="#campaign-lights" onClick={event => {
                const target = document.getElementById("campaign-lights");
                if (!target) return;
                event.preventDefault();
                target.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
                target.focus({ preventScroll: true });
            }}>בחרו איפה להוסיף אור <ArrowUpLeft size={18} aria-hidden="true" /></a></div>}
            <dialog ref={dialog} className={`${styles.dialog} ${selected?.donation ? styles.selectionDialog : ""}`} aria-labelledby="campaign-selection" onClose={() => setSelected(undefined)}>
                {selected?.donation ? <CampaignDonationSelection campaignId={campaign.slug} key={`${selected._id}:${selectedLocation ?? ""}`} item={selected} initialLocation={selectedLocation} onClose={() => dialog.current?.close()} /> : <>
                    <h2 id="campaign-selection">{selectedLocation ? `הדלקה ב${selectedLocation}` : selected?.title}</h2>
                    <p>אפשרות ההקדשה לפעילות תיפתח בהמשך.</p>
                    <form method="dialog"><button className={styles.button}>סגירה</button></form>
                </>}
            </dialog>
        </main>
    );
}
