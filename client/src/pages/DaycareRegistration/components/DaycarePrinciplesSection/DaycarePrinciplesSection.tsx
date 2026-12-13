import {
    BookHeart,
    Flower2,
    HeartHandshake,
    UsersRound,
} from "lucide-react";
import styles from "./DaycarePrinciplesSection.module.scss";

const principles = [
    {
        icon: UsersRound,
        title: "יחס אישי לכל תינוק",
        text: "תשומת לב לצרכים ולקצב של כל תינוק.",
    },
    {
        icon: Flower2,
        title: "חצר וגינה",
        text: "מרחב נעים לאוויר, למשחק ולגילוי.",
    },
    {
        icon: BookHeart,
        title: "ערכים ומסורת יהודית",
        text: "שבת וחגים בדרך נעימה ומותאמת לגיל הרך.",
    },
    {
        icon: HeartHandshake,
        title: "קשר אישי עם ההורים",
        text: "שיח פתוח ועדכונים לאורך הדרך.",
    },
];

const DaycarePrinciplesSection = () => (
    <section className={styles.principlesSection}>
        <div className={styles.principlesHeader}>
            <h2 className={styles.principlesTitle}>לגדול באהבה, בקצב שלהם</h2>
        </div>

        <div className={styles.principlesGrid}>
            {principles.map((principle) => (
                <article className={styles.principleCard} key={principle.title}>
                    <span className={styles.principleIcon} aria-hidden="true">
                        <principle.icon size={24} strokeWidth={1.8} />
                    </span>
                    <h3 className={styles.principleTitle}>
                        {principle.title}
                    </h3>
                    <p className={styles.principleText}>
                        {principle.text}
                    </p>
                </article>
            ))}
        </div>


    </section>
);

export default DaycarePrinciplesSection;
