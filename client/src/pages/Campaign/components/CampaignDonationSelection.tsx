import { useEffect, useId, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import CampaignDonorFields from "./CampaignDonationModal/CampaignDonorFields";
import type { DonorForm, CampaignActivityItem, CampaignDonationConfig } from "../types";
import CampaignIntentPayment, { campaignPaymentAvailable } from "./CampaignDonationModal/CampaignIntentPayment";
import styles from "./CampaignDonationSelection.module.scss";

const money = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", minimumFractionDigits: 0, maximumFractionDigits: 2 });

type Props = { campaignId?: string; item: CampaignActivityItem; initialLocation?: string; onClose: () => void };

// Work in whole agorot; malformed values never become a valid preview amount.
function resolveSelection(config: CampaignDonationConfig, choice: string, custom: string, quantityRaw: string) {
    if (config.type === "units") {
        const quantity = /^\d+$/.test(quantityRaw) ? Number(quantityRaw) : NaN;
        const cents = quantity * Math.round(config.unitPrice * 100);
        const valid = Number.isSafeInteger(quantity) && quantity >= config.minQuantity
            && (quantity - config.minQuantity) % config.quantityStep === 0 && Number.isSafeInteger(cents);
        return { amount: valid ? cents / 100 : null, label: config.unitLabel, quantity: valid ? quantity : undefined };
    }
    if (choice === "custom") {
        const value = /^\d+(?:[.,]\d{1,2})?$/.test(custom.trim()) ? Number(custom.trim().replace(",", ".")) : NaN;
        const cents = Math.round(value * 100);
        const valid = config.customAmount && Number.isFinite(value) && value >= config.customAmount.min && Number.isSafeInteger(cents);
        return { amount: valid ? cents / 100 : null, label: "סכום חופשי", quantity: undefined };
    }
    const option = config.options.find(entry => entry.id === choice);
    return { amount: option?.amount ?? null, label: option?.label ?? "", quantity: undefined };
}

// Grouping is explicit presentation metadata; different purposes stay separate by default.
function donationGroups(config: Extract<CampaignDonationConfig, {type: "options"}>) {
    const assigned = new Set<string>();
    const groups = (config.amountGroups ?? []).map(group => ({
        title: group.title,
        options: group.optionIds.flatMap(id => {
            const option = config.options.find(entry => entry.id === id && entry.kind === "participation");
            if (!option || assigned.has(id)) return [];
            assigned.add(id);
            return [option];
        }),
    })).filter(group => group.options.length);
    for (const option of config.options) {
        if (option.kind === "participation" && !assigned.has(option.id)) groups.push({title: option.label, options: [option]});
    }
    return groups;
}

export default function CampaignDonationSelection({ campaignId, item, initialLocation, onClose }: Props) {
    const config = item.donation;
    const fieldId = useId();
    const [choice, setChoice] = useState(config?.type === "options" ? config.initialOptionId : "");
    const [custom, setCustom] = useState("");
    const [quantityRaw, setQuantityRaw] = useState(config?.type === "units" ? String(config.initialQuantity) : "");
    const [locationId, setLocationId] = useState(config?.type === "options"
        ? config.locations?.find(location => location.label === initialLocation || location.id === initialLocation)?.id ?? "" : "");
    const [candleId, setCandleId] = useState("");
    const [step, setStep] = useState<1 | 2 | 3>(1);
    const [dedicationType, setDedicationType] = useState("ללא הקדשה");
    const [dedicationText, setDedicationText] = useState("");
    const [dedicationTouched, setDedicationTouched] = useState(false);
    const [anonymous, setAnonymous] = useState(false);
    const [publishName, setPublishName] = useState(false);
    const [publishDedication, setPublishDedication] = useState(false);
    const [paymentEnabled, setPaymentEnabled] = useState(false);
    const [paymentRequest, setPaymentRequest] = useState<(Record<string, unknown> & {activityId: string})>();
    const { register, trigger, getValues, formState: { errors, isValid } } = useForm<DonorForm>({
        mode: "onTouched", reValidateMode: "onChange", shouldUnregister: false,
        defaultValues: { firstName: "", lastName: "", phone: "", email: "" },
    });
    useEffect(() => {
        let active = true;
        if (campaignId === "hanukkah") void campaignPaymentAvailable().then(enabled => { if (active) setPaymentEnabled(enabled); });
        return () => { active = false; };
    }, [campaignId]);
    const needsDedication = dedicationType !== "ללא הקדשה";
    const dedicationValid = !needsDedication || (dedicationText.trim().length > 0 && dedicationText.trim().length <= 250);
    const heading = useRef<HTMLHeadingElement>(null);
    const body = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (body.current) body.current.scrollTop = 0;
        heading.current?.focus();
    }, [step]);

    if (!config) return null;
    const selection = resolveSelection(config, choice, custom, quantityRaw);
    const location = config.type === "options" ? config.locations?.find(entry => entry.id === locationId) : undefined;
    const option = config.type === "options" ? config.options.find(entry => entry.id === choice) : undefined;
    const candle = location?.candles.find(entry => entry.id === candleId);
    const needsCandle = Boolean(option?.requiresCandle);
    const schedulePending = needsCandle && !location?.candles.length;
    const missingLocation = config.type === "options" && Boolean(config.locations?.length) && !location;
    const missingCandle = needsCandle && !candle;
    const valid = selection.amount !== null && !missingLocation && !missingCandle;

    const changeQuantity = (direction: number) => {
        if (config.type !== "units") return;
        const current = selection.quantity ?? config.initialQuantity;
        const next = current + direction * config.quantityStep;
        if (Number.isSafeInteger(next) && next >= config.minQuantity) setQuantityRaw(String(next));
    };

    return <div className={styles.selection} dir="rtl">
        <header className={styles.header}>
            <div><span>שותפים באור{item.category && ` · ${item.category}`}</span><h2 id="campaign-selection">{item.title}</h2></div>
            <button type="button" className={styles.close} onClick={onClose} aria-label="סגירת בחירת התרומה">✕</button>
        </header>
        <ol className={styles.steps} aria-label="שלבי התרומה">
            {["פעילות וסכום", "פרטים והקדשה", "תשלום"].map((label, index) => <li key={label} aria-current={step === index + 1 ? "step" : undefined} aria-disabled={index === 2 && !paymentEnabled || undefined}><span>{index + 1}</span>{label}</li>)}
        </ol>
        <div ref={body} className={styles.body} key={step}>
            {step === 3 && paymentRequest ? <CampaignIntentPayment request={paymentRequest} /> : step === 2 ? <form id={`${fieldId}-details`} className={styles.detailsForm} noValidate onSubmit={event => { event.preventDefault(); setDedicationTouched(true); void trigger(); }}>
                <h3 ref={heading} tabIndex={-1} className={styles.summaryHeading}>פרטי התורם וההקדשה</h3>
                <CampaignDonorFields detailsOnly register={register} errors={errors} />
                <div className={styles.field}>
                    <label htmlFor={`${fieldId}-dedication-type`}>הקדשה אישית</label>
                    <select id={`${fieldId}-dedication-type`} value={dedicationType} onChange={event => { setDedicationType(event.target.value); setPublishDedication(false); setDedicationTouched(false); }}>
                        {["ללא הקדשה", "לעילוי נשמת", "לרפואה שלמה", "להצלחה", "לזכות", "הקדשה אחרת"].map(type => <option key={type}>{type}</option>)}
                    </select>
                </div>
                {needsDedication && <div className={styles.field}>
                    <label htmlFor={`${fieldId}-dedication`}>{dedicationType === "הקדשה אחרת" ? "תוכן ההקדשה" : `${dedicationType} — שמות ותוכן ההקדשה`}</label>
                    <textarea id={`${fieldId}-dedication`} rows={2} value={dedicationText} onChange={event => { setDedicationText(event.target.value); if (!event.target.value.trim() || event.target.value.trim().length > 250) setPublishDedication(false); }} onBlur={() => setDedicationTouched(true)} aria-invalid={dedicationTouched && !dedicationValid} aria-describedby={`${fieldId}-dedication-help`} />
                    <small id={`${fieldId}-dedication-help`}>{dedicationTouched && !dedicationValid ? "יש להזין תוכן הקדשה, עד 250 תווים." : "עד 250 תווים. ההקדשה לא תפורסם ללא אישורכם."}</small>
                </div>}
                <fieldset className={styles.permissions}><legend>פרטיות ופרסום</legend>
                    <label><input type="checkbox" checked={anonymous} onChange={event => { setAnonymous(event.target.checked); if (event.target.checked) setPublishName(false); }} />תרומה אנונימית</label>
                    <label><input type="checkbox" checked={publishName} disabled={anonymous} onChange={event => setPublishName(event.target.checked)} />אישור לפרסום שם התורם</label>
                    <label><input type="checkbox" checked={publishDedication} disabled={!needsDedication || !dedicationValid} onChange={event => setPublishDedication(event.target.checked)} />אישור לפרסום תוכן ההקדשה</label>
                    <small>פרטי הקשר נדרשים גם בתרומה אנונימית. אישורי הפרסום הם לבחירתכם.</small>
                </fieldset>
            </form> : <>
                <h3 ref={heading} tabIndex={-1} className={styles.srOnly}>בחירת פעילות וסכום</h3>
                <div className={styles.intro}>
                    {item.image && <img src={item.image} alt={item.imageAlt ?? ""} loading="lazy" style={{ objectFit: item.imageFit ?? "cover", objectPosition: item.imagePosition }} />}
                    <div><p>{item.description}</p><small>בחרו כיצד לקחת חלק בפעילות.</small></div>
                </div>
                {(item.details?.length || item.location || item.eventDate || item.notice || item.imageCaption) && <details className={styles.activityDetails}>
                    <summary>פרטי הפעילות</summary>
                    {item.location && <p><strong>מיקום:</strong> {item.location}</p>}
                    {item.eventDate && <p><strong>מועד:</strong> <time dateTime={item.eventDate}>{new Intl.DateTimeFormat("he-IL", {weekday: "long", day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem"}).format(new Date(item.eventDate))}</time></p>}
                    {item.details?.length ? <ul>{item.details.map(detail => <li key={detail}>{detail}</li>)}</ul> : null}
                    {item.notice && <p>{item.notice}</p>}
                    {item.imageCaption && <small>{item.imageCaption}</small>}
                </details>}
                {config.type === "options" ? <>
                    {config.plannedQuantity !== undefined && <p className={styles.unitInfo}>כמות מתוכננת לרכישה: {config.plannedQuantity}</p>}
                    <div className={styles.options}>
                        {config.options.filter(entry => entry.kind !== "participation").map(entry => <label key={entry.id} className={`${styles.option} ${styles.sponsorship} ${choice === entry.id ? styles.selected : ""}`}>
                            <input type="radio" name={`${fieldId}-amount`} value={entry.id} checked={choice === entry.id} onChange={() => setChoice(entry.id)} />
                            <span><b>{entry.label}</b><small>{entry.description ?? "בקשה בכפוף לאישור בית חב״ד · ללא חיוב או שריון בשלב זה"}</small></span><strong>{money.format(entry.amount)}</strong>
                        </label>)}
                        {donationGroups(config).map(group => <fieldset key={group.options[0].id} className={styles.amountGroup}>
                            <legend>{group.title}</legend>
                            <div className={styles.amountButtons}>
                                {group.options.map(entry => <label key={entry.id} className={`${styles.amountButton} ${choice === entry.id ? styles.selected : ""}`}>
                                    <input type="radio" name={`${fieldId}-amount`} value={entry.id} checked={choice === entry.id} onChange={() => setChoice(entry.id)} />
                                    <strong>{money.format(entry.amount)}</strong>
                                </label>)}
                            </div>
                        </fieldset>)}
                        {config.customAmount && <label className={`${styles.amountButton} ${styles.customChoice} ${choice === "custom" ? styles.selected : ""}`}>
                            <input type="radio" name={`${fieldId}-amount`} value="custom" checked={choice === "custom"} onChange={() => setChoice("custom")} /><span>סכום אחר</span>
                        </label>}
                    </div>
                    {choice === "custom" && config.customAmount && <div className={styles.field}>
                        <label htmlFor={`${fieldId}-custom`}>סכום התרומה בש״ח</label>
                        <input id={`${fieldId}-custom`} inputMode="decimal" value={custom} onChange={event => setCustom(event.target.value)} aria-describedby={`${fieldId}-custom-help`} aria-invalid={selection.amount === null} />
                        <small id={`${fieldId}-custom-help`}>מינימום {money.format(config.customAmount.min)}, עד שתי ספרות אחרי הנקודה.</small>
                    </div>}
                    {config.locations?.length ? <div className={styles.locationFields}>
                        <div className={styles.field}><label htmlFor={`${fieldId}-location`}>מוקד ההדלקה</label>
                            <select id={`${fieldId}-location`} value={locationId} onChange={event => { setLocationId(event.target.value); setCandleId(""); }}>
                                <option value="">בחרו מוקד</option>{config.locations.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
                            </select>
                        </div>
                        {needsCandle && <div className={styles.field}><label htmlFor={`${fieldId}-candle`}>נר בחג</label>
                            <select id={`${fieldId}-candle`} value={candleId} onChange={event => setCandleId(event.target.value)} disabled={!location?.candles.length} aria-describedby={`${fieldId}-schedule`}>
                                <option value="">{schedulePending ? "מועדי ההדלקה יוגדרו בהמשך" : "בחרו נר בחג"}</option>
                                {location?.candles.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
                            </select>
                        </div>}
                        {needsCandle && <small id={`${fieldId}-schedule`} className={styles.scheduleNote}>{schedulePending ? "בחירת הנר תתאפשר לאחר הגדרת המועדים למוקד. לא ניתן להמשיך בהקדשת ערב מסוים לפני בחירת נר." : "מוצגים רק הנרות שהוגדרו למוקד שנבחר."}</small>}
                    </div> : null}
                </> : <>
                    <p className={styles.unitInfo}>מחיר ערכה: <strong>{money.format(config.unitPrice)}</strong> · כמות מתוכננת: {config.plannedQuantity} ערכות</p>
                    <fieldset className={styles.quickQuantities}><legend>בחרו כמות ערכות</legend>
                        {config.quickQuantities.map(quantity => <label key={quantity} className={Number(quantityRaw) === quantity ? styles.selectedQuantity : ""}>
                            <input type="radio" name={`${fieldId}-quantity`} checked={Number(quantityRaw) === quantity} onChange={() => setQuantityRaw(String(quantity))} /><span>{quantity}</span>
                        </label>)}
                    </fieldset>
                    <label className={styles.quantityLabel} htmlFor={`${fieldId}-quantity`}>כמות לבחירתכם</label>
                    <div className={styles.quantityControl}>
                        <button type="button" aria-label="הוספת ערכה" onClick={() => changeQuantity(1)}>+</button>
                        <input id={`${fieldId}-quantity`} inputMode="numeric" value={quantityRaw} onChange={event => setQuantityRaw(event.target.value)} aria-invalid={selection.amount === null} />
                        <button type="button" aria-label="הפחתת ערכה" disabled={selection.quantity === undefined || selection.quantity <= config.minQuantity} onClick={() => changeQuantity(-1)}>−</button>
                    </div>
                    {selection.amount === null && <p role="alert" className={styles.validation}>יש להזין כמות שלמה ותקינה של ערכות.</p>}
                </>}
            </>}
        </div>
        <footer className={styles.footer}>
            <div className={styles.liveSummary} aria-live="polite" aria-atomic="true">
                <div><small>{item.title}</small><small>{selection.label || "סכום התרומה"}{selection.quantity !== undefined && ` · כמות: ${selection.quantity}`}</small>{location && <small>{location.label}{needsCandle && ` · ${candle?.label ?? "טרם נבחר נר"}`}</small>}</div>
                <strong>{selection.amount === null ? "—" : money.format(selection.amount)}</strong>
            </div>
            {step === 3 ? <small className={styles.previewNote}>אפשר לסגור את החלונית. אם החל ניסיון תשלום, אין לבצע חיוב נוסף לפני בירור. חסות והקדשה מסוימת כפופות לאישור בית חב״ד.</small> : step === 1 ? <>
                {missingLocation && <small className={styles.validation}>בחרו מוקד כדי להמשיך.</small>}
                {missingCandle && <small className={styles.validation}>{schedulePending ? "מועדי המוקד טרם הוגדרו. אפשר לבחור בינתיים אפשרות השתתפות אחרת." : "בחרו נר מבין המועדים שהוגדרו למוקד."}</small>}
                <button className={styles.continue} type="button" disabled={!valid} onClick={() => { if (valid) setStep(2); }}>המשך לפרטי ההקדשה</button>
            </> : <>
                <div className={styles.actions}>
                    <button className={styles.back} type="button" onClick={() => setStep(1)}>חזרה לבחירת התרומה</button>
                    <button className={styles.continue} type="button" disabled={!paymentEnabled || !valid} onClick={async () => {
                        setDedicationTouched(true);
                        if (!await trigger() || !dedicationValid || !valid || !paymentEnabled) return;
                        setPaymentRequest({campaignId, activityId: item._id, optionId: config.type === "units" ? "units" : choice,
                            amount: selection.amount, currency: "ILS", quantity: selection.quantity, locationId, candleId,
                            donor: getValues(), dedicationType, dedicationText: needsDedication ? dedicationText.trim() : "",
                            anonymous, publishName: !anonymous && publishName, publishDedication: needsDedication && dedicationValid && publishDedication});
                        setStep(3);
                    }} aria-describedby={`${fieldId}-payment-note`}>המשך לתשלום</button>
                </div>
                <small id={`${fieldId}-payment-note`} className={styles.previewNote}>{paymentEnabled ? "חסות והקדשה מסוימת נשמרות כבקשה בכפוף לאישור בית חב״ד, ללא תשלום או שריון." : "שלב התשלום עדיין אינו זמין. לא בוצעו חיוב או שריון."}</small>
                <small className={styles.previewNote} role="status">{isValid && dedicationValid ? "הפרטים תקינים. ניתן להמשיך כאשר התשלום זמין." : "יש להשלים פרטי תורם תקינים והקדשה, אם נבחרה."}</small>
            </>}
            {step === 1 && <small className={styles.previewNote}>בחירה ראשונית בלבד · ללא תשלום או שריון חסות</small>}
        </footer>
    </div>;
}
