import { useId, type ComponentProps, type ReactNode } from 'react';
import { AdminButton } from './AdminPrimitives';
import styles from './AdminForm.module.scss';

export function AdminFormLayout({ children, summary, actions }: {
    children: ReactNode; summary: ReactNode; actions: ReactNode;
}) {
    return <div className={styles.frame}>
        <div className={styles.scroll}><div className={styles.layout}><div>{children}</div>{summary}</div></div>
        <div className={styles.actions}>{actions}</div>
    </div>;
}

export function AdminQuestion({ title, children, hint, error }: {
    title: string; children: (descriptionId?: string) => ReactNode; hint?: string; error?: string;
}) {
    const id = useId();
    return <fieldset className={styles.question}>
        <legend>{title}</legend>
        {children(hint || error ? id : undefined)}
        {(hint || error) && <div id={id}>
            {hint && <p className={styles.hint}>{hint}</p>}
            {error && <p className={styles.error} role="alert">{error}</p>}
        </div>}
    </fieldset>;
}

export function AdminChoiceGroup<Value extends string>({ name, value, options, onChange, describedBy, invalid, stacked }: {
    name: string; value?: Value; options: readonly { value: Value; label: string; hint?: string }[];
    onChange: (value: Value) => void; describedBy?: string; invalid?: boolean; stacked?: boolean;
}) {
    return <div className={stacked ? styles.stacked : styles.choices}>
        {options.map(option => <label key={option.value} className={styles.choice}>
            <input type="radio" name={name} value={option.value} checked={value === option.value}
                aria-describedby={describedBy} aria-invalid={invalid || undefined}
                onChange={() => onChange(option.value)} />
            <span>{option.label}{option.hint && <small>{option.hint}</small>}</span>
        </label>)}
    </div>;
}

export function AdminConditionalField({ visible, compact, children }: {
    visible: boolean; compact?: boolean; children: ReactNode;
}) {
    return visible ? <div className={styles.conditional} data-compact={compact || undefined}>{children}</div> : null;
}

export function AdminFormAction(props: Omit<ComponentProps<typeof AdminButton>, 'className' | 'variant'>) {
    return <AdminButton {...props} variant="navigation" className={styles.inlineAction} />;
}

type SummaryRow = { label: string; value: ReactNode; emphasis?: boolean };
export function AdminFormSummary({ title, rows, highlighted, children }: {
    title: string; rows: SummaryRow[]; highlighted?: SummaryRow[]; children?: ReactNode;
}) {
    const id = useId();
    const renderRows = (items: SummaryRow[]) => items.map(({ label, value, emphasis }) =>
        <div key={label} data-emphasis={emphasis || undefined}><dt>{label}</dt><dd>{value}</dd></div>);
    return <section className={styles.summary} aria-labelledby={id}>
        <h3 id={id}>{title}</h3>
        <div aria-live="polite">
            {highlighted && <dl className={styles.highlighted}>{renderRows(highlighted)}</dl>}
            <dl>{renderRows(rows)}</dl>
        </div>
        {children}
    </section>;
}
