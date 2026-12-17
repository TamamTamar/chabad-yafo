import styles from "./SurveyAnalysis.module.scss";

const percent = new Intl.NumberFormat("he-IL", { style: "percent", maximumFractionDigits: 1 });

export default function SurveyBars({ label, rows, denominator }: {
    label: string; rows: { label: string; count: number }[]; denominator?: number;
}) {
    const max = Math.max(1, denominator ?? Math.max(0, ...rows.map(row => row.count)));
    return <ul className={styles.bars} aria-label={label}>
        {rows.map((row, index) => <li key={index}>
            <span>{row.label}</span>
            <span className={styles.track} aria-hidden="true"><span style={{ inlineSize: `${row.count / max * 100}%` }} /></span>
            <b><bdi>{row.count}{denominator !== undefined && ` · ${denominator ? percent.format(row.count / denominator) : "—"}`}</bdi></b>
        </li>)}
    </ul>;
}
