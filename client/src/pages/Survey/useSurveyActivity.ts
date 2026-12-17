import { useEffect, useRef } from "react";
import { recordSurveyActivity, type PublicSurvey } from "../../services/surveyService";

export function useSurveyActivity(survey: PublicSurvey, attemptId: string, chapterId: string, enabled: boolean) {
    const pending = useRef(Promise.resolve());

    useEffect(() => {
        if (!enabled || !attemptId || !chapterId) return;
        let active = true;
        let lastSent = 0;
        function checkpoint() {
            if (document.visibilityState !== "visible" || Date.now() - lastSent < 60_000) return;
            lastSent = Date.now();
            pending.current = pending.current.then(async () => {
                if (active) await recordSurveyActivity(survey, attemptId, chapterId);
            }).catch(() => {
                // Survey completion must work even when measurement is unavailable.
            });
        }

        checkpoint();
        document.addEventListener("pointerdown", checkpoint, { passive: true });
        document.addEventListener("keydown", checkpoint);
        document.addEventListener("visibilitychange", checkpoint);
        return () => {
            active = false;
            document.removeEventListener("pointerdown", checkpoint);
            document.removeEventListener("keydown", checkpoint);
            document.removeEventListener("visibilitychange", checkpoint);
        };
    }, [survey, attemptId, chapterId, enabled]);
}
