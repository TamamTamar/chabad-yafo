import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import styles from './AdminTooltip.module.scss';

export default function AdminTooltip({ content, children, disabled = false }: {
    content: string;
    children: (descriptionId: string | undefined) => ReactNode;
    disabled?: boolean;
}) {
    const id = useId();
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLSpanElement>(null), tooltip = useRef<HTMLSpanElement>(null);
    useLayoutEffect(() => {
        if (!open || disabled || !trigger.current || !tooltip.current) return;
        const anchor = trigger.current.getBoundingClientRect(), bubble = tooltip.current.getBoundingClientRect();
        const left = anchor.left - bubble.width - 8;
        tooltip.current.style.left = `${Math.max(8, Math.min(innerWidth - bubble.width - 8, left < 8 ? anchor.right + 8 : left))}px`;
        tooltip.current.style.top = `${Math.max(8, Math.min(innerHeight - bubble.height - 8, anchor.top + (anchor.height - bubble.height) / 2))}px`;
    }, [open, disabled, content]);
    useEffect(() => {
        if (!open) return;
        const hide = () => setOpen(false);
        window.addEventListener('resize', hide);
        document.addEventListener('scroll', hide, true);
        return () => { window.removeEventListener('resize', hide); document.removeEventListener('scroll', hide, true); };
    }, [open]);
    return <span ref={trigger} className={styles.trigger}
        onPointerEnter={event => { if (!disabled && event.pointerType === 'mouse') setOpen(true); }}
        onPointerLeave={() => { if (!trigger.current?.contains(document.activeElement)) setOpen(false); }}
        onFocusCapture={event => { if (!disabled && (event.target.matches(':focus-visible') || matchMedia('(hover: hover)').matches)) setOpen(true); }}
        onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
        onKeyDown={event => { if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false); } }}>
        {children(disabled ? undefined : id)}
        {!disabled && <span ref={tooltip} id={id} role="tooltip" className={styles.tooltip} hidden={!open}>{content}</span>}
    </span>;
}
