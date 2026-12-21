import "@fontsource/assistant/600.css";
import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Briefcase, CircleCheck, Ellipsis, Footprints, GraduationCap, House, MessageSquareOff } from "lucide-react";
import { resolveSurveyRoute, type SurveyAnswer } from "../../../../server/src/survey/resolveSurveyRoute";
import surveyLogo from "../../assets/survey/beit-shel-tzvi-logo.png";
import harbor from "../../assets/survey/jaffa-harbor-illustration.webp";
import alley from "../../assets/survey/old-jaffa-alley-illustration.webp";
import styles from "./SurveyPreview.module.scss";
import SurveyQuestionField from "./SurveyQuestionField";
import { useSurveyActivity } from "./useSurveyActivity";
import { getPublicSurvey, submitPublicSurvey, surveyHttpStatus, type PublicSurvey } from "../../services/surveyService";
import { clearSurveyDraft, readSurveySession, writeSurveyDraft } from "./surveyDraft";

type LoadState =
    | { readonly kind: "loading" }
    | { readonly kind: "ready"; readonly survey: PublicSurvey }
    | { readonly kind: "error"; readonly status: number | undefined };

const connectionIcons = new Map([
    ["residence", House], ["work", Briefcase], ["study", GraduationCap],
    ["regular-visit", Footprints], ["other", Ellipsis], ["prefer-not-to-say", MessageSquareOff],
]);

function SurveyBrand() {
    return (
        <div className={styles.brand}>
            <img src={surveyLogo} width="156" height="52" alt="הבית של צבי" />
            <span>מבית חב״ד יפו</span>
        </div>
    );
}

function SurveyLoadStatus({ state, onRetry }: {
    state: Exclude<LoadState, { kind: "ready" }>;
    onRetry: () => void;
}) {
    const loading = state.kind === "loading";
    const status = state.kind === "error" ? state.status : undefined;
    const heading = loading ? "טוען את השאלון…" : status === 410 ? "הסקר נסגר"
        : status === 403 ? "הסקר טרם נפתח למענה" : status === 404 ? "הסקר אינו זמין" : "לא ניתן לטעון את הסקר";
    const retry = !loading && status !== 410 && status !== 403 && status !== 404;

    return (
        <main className={`${styles.page} ${styles.thanksPage}`} lang="he" dir="rtl">
            <div className={`${styles.frame} ${styles.thanksFrame}`}>
                <section className={`${styles.panel} ${styles.thanks}`} aria-labelledby="survey-load-heading">
                    <SurveyBrand />
                    <h1 className={styles.chapterTitle} id="survey-load-heading" role={loading ? "status" : "alert"}>
                        {heading}
                    </h1>
                    {retry && <button className={styles.next} type="button" onClick={onRetry}>ניסיון חוזר</button>}
                </section>
            </div>
        </main>
    );
}

function LoadSurvey({ slug, channel }: { slug: string; channel: string | null }) {
    const [state, setState] = useState<LoadState>({ kind: "loading" });
    const [generation, setGeneration] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        void getPublicSurvey(slug, channel, controller.signal).then(survey => {
            if (!controller.signal.aborted) setState({ kind: "ready", survey });
        }).catch(error => {
            if (!controller.signal.aborted) setState({ kind: "error", status: surveyHttpStatus(error) });
        });
        return () => controller.abort();
    }, [slug, channel, generation]);

    if (state.kind === "ready") return <SurveyForm activeSurvey={state.survey} />;

    return <SurveyLoadStatus state={state} onRetry={() => {
        setState({ kind: "loading" });
        setGeneration(previous => previous + 1);
    }} />;
}

export function SurveyForm({ activeSurvey, preview = false }: { activeSurvey: PublicSurvey; preview?: boolean }) {
    const [{ survey, draft: restoredDraft }] = useState(() => preview
        ? { survey: activeSurvey, draft: { attemptId: "", chapterId: activeSurvey.chapters[0]?.id ?? "", answers: {}, started: false } }
        : readSurveySession(activeSurvey));
    const [draft, setDraft] = useState(restoredDraft);
    const firstChapter = survey.chapters[0];
    const [titleLead, ...titleRest] = survey.title.split(" ");
    const { answers, chapterId } = draft;
    const [saved, setSaved] = useState<boolean | null>(null);
    const [showThanks, setShowThanks] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submissionError, setSubmissionError] = useState("");
    const [closed, setClosed] = useState(false);
    const submitting = useRef(false);
    const heading = useRef<HTMLHeadingElement>(null);
    const frame = useRef<HTMLDivElement>(null);
    const hasNavigated = useRef(false);
    const route = resolveSurveyRoute(survey.chapters, answers);
    const index = Math.max(0, route.chapters.findIndex(item => item.id === chapterId));
    const current = route.chapters[index];
    const chapter = survey.chapters.find(item => item.id === current?.id) ?? firstChapter;
    const visible = new Set(current?.questionIds);
    const previous = route.chapters[index - 1];
    const next = route.chapters[index + 1];

    useSurveyActivity(survey, draft.attemptId, chapter.id, draft.started,
        !preview && !showThanks && !closed && activeSurvey.measureAbandonment === true);

    useEffect(() => {
        if (preview) return;
        const stored = writeSurveyDraft(survey, draft);
        let active = true;
        queueMicrotask(() => {
            if (active) setSaved(stored);
        });
        return () => { active = false; };
    }, [draft, survey, preview]);

    useEffect(() => {
        if (!hasNavigated.current && !showThanks) return;
        heading.current?.focus({ preventScroll: true });
        frame.current?.scrollTo({ top: 0, behavior: "instant" });
        window.scrollTo({ top: 0, behavior: "instant" });
    }, [chapter.id, showThanks]);

    function goTo(id: string) {
        hasNavigated.current = true;
        setDraft(previous => ({ ...previous, chapterId: id, started: true }));
    }

    function updateAnswer(questionId: string, value: SurveyAnswer) {
        setDraft(previous => ({
            ...previous,
            started: true,
            answers: resolveSurveyRoute(survey.chapters, { ...previous.answers, [questionId]: value }).answers,
        }));
    }

    async function submit() {
        if (preview) {
            setShowThanks(true);
            return;
        }
        if (submitting.current || closed) return;
        submitting.current = true;
        setIsSubmitting(true);
        setSubmissionError("");

        try {
            await submitPublicSurvey(survey, draft.attemptId, draft.answers);
            clearSurveyDraft(survey, draft.attemptId);
            setShowThanks(true);
        } catch (error) {
            const status = surveyHttpStatus(error);
            if (status === 410) {
                setClosed(true);
                setSubmissionError("הסקר נסגר. הטיוטה נשארה במכשיר כל עוד השמירה המקומית זמינה.");
            } else if (status === 422) {
                setSubmissionError("יש לבדוק את התשובות ולנסות שוב.");
            } else {
                setSubmissionError("לא ניתן לשלוח את השאלון כרגע. אפשר לנסות שוב.");
            }
        } finally {
            submitting.current = false;
            setIsSubmitting(false);
        }
    }

    if (showThanks) {
        return (
            <main className={`${styles.page} ${styles.thanksPage}`} lang={survey.locale} dir={survey.direction}>
                <div className={`${styles.frame} ${styles.thanksFrame}`} ref={frame}>
                    <section className={`${styles.panel} ${styles.thanks}`} aria-labelledby="survey-thanks">
                        <SurveyBrand />
                        <CircleCheck className={styles.thanksIcon} size={38} aria-hidden="true" />
                        <h1 className={styles.chapterTitle} id="survey-thanks" ref={heading} tabIndex={-1}>
                            {preview && survey.completionMessage ? survey.completionMessage : "תודה שהקדשת מזמנך לענות על השאלון."}
                        </h1>
                    </section>
                </div>
            </main>
        );
    }

    return (
        <main className={styles.page} lang={survey.locale} dir={survey.direction}>
            <div ref={frame} className={chapter.id === firstChapter.id ? styles.frame : `${styles.frame} ${styles.laterChapter}`}>
                <header className={styles.header}>
                    <SurveyBrand />
                    <div className={styles.progress}>
                        <div className={styles.segments} aria-hidden="true">
                            {route.chapters.map(item => (
                                <span key={item.id} className={item.step <= (current?.step ?? 0) ? styles.currentSegment : undefined} />
                            ))}
                        </div>
                        <span>פרק {current?.step} מתוך {route.progress.totalSteps}</span>
                    </div>
                </header>

                <div className={styles.layout}>
                    <section className={styles.panel} aria-labelledby="survey-chapter-title">
                        <h2 className={styles.chapterTitle} id="survey-chapter-title" tabIndex={-1} ref={heading}>{chapter.title}</h2>
                        <p className={`${styles.instructions} ${styles.draftInstructions}`}>
                            <span>אפשר לדלג על שאלות.</span>
                            <span className={styles.draftStatus} role="status">
                                {saved === true && "ההתקדמות נשמרת במכשיר הזה."}
                                {saved === false && "השמירה במכשיר אינה זמינה."}
                            </span>
                        </p>
                        {chapter.id === firstChapter.id && survey.introduction && (
                            <section aria-label="פתיח לשאלון">
                                {survey.introduction.split(/\n\s*\n/).map((paragraph, index) => (
                                    <p key={index}>{paragraph}</p>
                                ))}
                            </section>
                        )}
                        <fieldset className={styles.questions} disabled={isSubmitting}>
                            {chapter.questions.map(question => (
                                <SurveyQuestionField
                                    key={question.id}
                                    question={question}
                                    answers={answers}
                                    visibleQuestionIds={visible}
                                    onAnswer={updateAnswer}
                                    optionIcons={question.id === firstChapter.questions[0].id ? connectionIcons : undefined}
                                />
                            ))}
                        </fieldset>
                        {submissionError && <p className={styles.submissionError} role="alert">{submissionError}</p>}
                        <nav className={styles.navigation} aria-label="ניווט בין פרקי הסקר">
                            {next ? (
                                <button className={styles.next} type="button" onClick={() => goTo(next.id)}>
                                    לפרק הבא <ArrowLeft size={20} aria-hidden="true" />
                                </button>
                            ) : (
                                <button className={styles.next} type="button" onClick={() => { void submit(); }}
                                    disabled={isSubmitting || closed} aria-busy={isSubmitting}>
                                    {preview ? "סיום התצוגה" : isSubmitting ? "שולח את השאלון…" : "שליחת השאלון"}
                                </button>
                            )}
                            {previous && (
                                <button className={styles.previous} type="button" disabled={isSubmitting} onClick={() => goTo(previous.id)}>
                                    לפרק הקודם
                                </button>
                            )}
                        </nav>
                    </section>

                    <aside className={styles.editorial} aria-labelledby="survey-title">
                        <figure className={styles.photos}>
                            <div className={styles.photoStrip}>
                                <img src="/jaffa-waterfront-social-preview.webp" alt="קו החוף של יפו" />
                                <img src={alley} alt="המחשה של סמטת אבן מקומרת ביפו העתיקה" />
                                <img src={harbor} alt="המחשה של סירות דייגים בנמל יפו" />
                            </div>
                            <figcaption>הסמטה והנמל בתמונות המחשה</figcaption>
                        </figure>
                        <div className={styles.editorialCopy}>
                            <h1 id="survey-title"><span>{titleLead}</span>{" "}{titleRest.join(" ")}</h1>
                            <p>שאלון קצר על החיים, הפעילות והצרכים בקהילה ביפו.</p>
                        </div>
                    </aside>
                </div>
            </div>
        </main>
    );
}

export default function SurveyPage() {
    const { slug = "" } = useParams();
    const [search] = useSearchParams();
    const channel = search.get("channel");
    return <LoadSurvey key={JSON.stringify([slug, channel])} slug={slug} channel={channel} />;
}
