import { useEffect, useId, useRef, useState } from "react";
import { lightingMapLocations } from "./lightingLocations";
import styles from "../../Campaign/views/ActivitiesCampaignView.module.scss";

// Illustrated campaign composition: preserve geographic north/south and east/west
// relationships while independently fitting each axis to the available space.
// WGS84 source coordinates stay untouched in lightingLocations.ts.
const mercator = (latitude: number, longitude: number) => [longitude * Math.PI / 180, Math.log(Math.tan(Math.PI / 4 + latitude * Math.PI / 360))];
const projectedLocations = lightingMapLocations.map(point => mercator(point.latitude, point.longitude));
const minX = Math.min(...projectedLocations.map(point => point[0]));
const maxX = Math.max(...projectedLocations.map(point => point[0]));
const minY = Math.min(...projectedLocations.map(point => point[1]));
const maxY = Math.max(...projectedLocations.map(point => point[1]));
type LabelBox = { x: number; y: number; width: number; height: number };
const intersects = (a: LabelBox, b: LabelBox, gap = 1) => a.x < b.x + b.width + gap && a.x + a.width + gap > b.x && a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;

type Location = { id: string; name: string };
export default function GeographicLightingMap({ locations, active, onSelect }: { locations: Location[]; active: number; onSelect: (index: number) => void }) {
    const seaId = useId();
    const container = useRef<HTMLDivElement>(null);
    const labelRefs = useRef(new Map<string, HTMLSpanElement>());
    const [labelWidths, setLabelWidths] = useState<Record<string, number>>({});
    const [size, setSize] = useState({ width: 600, height: 245 });
    useEffect(() => {
        const element = container.current;
        if (!element) return;
        const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
        observer.observe(element);
        return () => observer.disconnect();
    }, []);
    useEffect(() => {
        let disposed = false;
        void document.fonts.ready.then(() => {
            if (!disposed) setLabelWidths(Object.fromEntries([...labelRefs.current].map(([id, label]) => [id, label.getBoundingClientRect().width])));
        });
        return () => { disposed = true; };
    }, []);
    const mapHeight = size.height - 24;
    const project = (latitude: number, longitude: number) => {
        const [x, y] = mercator(latitude, longitude);
        return [size.width * (.18 + (x - minX) / (maxX - minX) * .70), mapHeight * (.18 + (maxY - y) / (maxY - minY) * .60)];
    };
    // Small presentation offsets separate nearby flames; these are not coordinates.
    const offsets: Record<string, [number, number]> = {
        "שוק הפשפשים": [-.025, .04], "נמל יפו": [-.02, .08],
        "הגשר": [.025, -.015], "בית חב״ד": [.035, .08], "המצפור": [-.02, -.14],
    };
    const points = locations.flatMap((location, index) => {
        const point = lightingMapLocations.find(point => point.id === location.id);
        if (!point) return [];
        const [x, y] = project(point.latitude, point.longitude);
        const [dx, dy] = offsets[point.id] ?? [0, 0];
        return [{ ...point, name: location.name, x: x + dx * size.width, y: y + dy * mapHeight, index }];
    });
    // Lay out complete clickable units, never independent flames and captions.
    // Geographic display anchors and their relative order stay the reference;
    // resolve collisions only within their immediate neighborhood.
    const markerHeight = size.height <= 145 ? 40 : 52;
    const candidates = points.map(point => {
        const width = labelWidths[point.id] ?? Math.max(68, point.name.length * 8 + 20);
        const result: { box: LabelBox; score: number }[] = [];
        const x = Math.max(3, Math.min(size.width - width - 3, point.x - width / 2));
        const maxTop = size.height - 21 - markerHeight;
        const preferredTop = Math.max(1, Math.min(maxTop, point.y - 9));
        for (const y of [preferredTop, 1, (maxTop + 1) / 2, maxTop]) {
            const box = { x, y, width, height: markerHeight };
            result.push({ box, score: (y + 9 - point.y) ** 2 });
        }
        return result.sort((a, b) => a.score - b.score);
    });
    type Layout = { boxes: LabelBox[]; score: number };
    let layouts: Layout[] = [{ boxes: [], score: 0 }];
    for (const choices of candidates) {
        const next: Layout[] = [];
        for (const layout of layouts) {
            for (const choice of choices) {
                if (layout.boxes.some((box, previous) => {
                    if (intersects(box, choice.box)) return true;
                    const latitudeOrder = points[layout.boxes.length].y - points[previous].y;
                    return latitudeOrder > 12 && choice.box.y < box.y || latitudeOrder < -12 && choice.box.y > box.y;
                })) continue;
                next.push({ boxes: [...layout.boxes, choice.box], score: layout.score + choice.score });
            }
        }
        layouts = next.sort((a, b) => a.score - b.score).slice(0, 256);
    }
    const markers = layouts[0]?.boxes ?? points.map((point, i) => candidates[i][0]?.box ?? { x: point.x, y: point.y, width: 100, height: markerHeight });
    const w = size.width;
    const h = mapHeight;
    const shore = `M${w * .35} -8 C${w * .34} ${h * .18} ${w * .12} ${h * .15} ${w * .145} ${h * .43} S${w * .07} ${h * .78} ${w * .11} ${h + 8}`;
    return <div ref={container} className={`${styles.cityMap} ${styles.geographicMap}`} role="group" aria-label="מפת מוקדי ההדלקה ביפו" data-reveal>
        <svg viewBox={`0 0 ${w} ${size.height}`} aria-hidden="true" className={styles.mapDrawing}>
            <defs>
                <linearGradient id={seaId} x1="0" x2="1" y1="0" y2="0">
                    <stop offset="0" stopColor="#155578" stopOpacity="0" />
                    <stop offset="1" stopColor="#155578" stopOpacity=".68" />
                </linearGradient>
            </defs>
            <path d={`${shore} L0 ${h + 8} L0 -8 Z`} fill={`url(#${seaId})`} />
            <path d={shore} fill="none" stroke="#c8ad7e" strokeWidth="1.5" opacity=".65" />
            <g fill="none" stroke="#bba77f" strokeWidth=".9" opacity=".36">
                {[.14, .32, .51, .71, .91].map((y, i) => <path key={y} d={`M${w * (.23 - i * .023)} ${h * y} Q${w * .54} ${h * (y - .13)} ${w * .98} ${h * (y - .06)}`} />)}
                {[.32, .49, .67, .84].map(x => <path key={x} d={`M${w * x} -5 Q${w * (x + .045)} ${h * .5} ${w * (x + .10)} ${h + 3}`} />)}
            </g>
            <g fill="#d5bf91" opacity=".09">
                {Array.from({ length: 24 }, (_, i) => {
                    const x = w * (.28 + (i % 6) * .108);
                    const y = h * (.09 + Math.floor(i / 6) * .23);
                    return <rect key={i} x={x} y={y} width={w * (.035 + i % 3 * .009)} height={h * (.09 + i % 2 * .025)} rx="2" transform={`rotate(-9 ${x} ${y})`} />;
                })}
            </g>
            <text x={w * .055} y={h * .64} fill="#95bdc8" opacity=".5" fontSize="11" textAnchor="middle" transform={`rotate(-90 ${w * .055} ${h * .64})`}>הים התיכון</text>
        </svg>
        {points.map((point, i) => {
            const box = markers[i];
            return <button key={point.id} type="button" className={`${styles.mapPoint} ${active === point.index ? styles.activePoint : ""}`} style={{ left: `${box.x}px`, top: `${box.y}px` }} data-location={point.id} aria-label={`${point.name}, ${point.address}`} aria-pressed={active === point.index} aria-controls="light-location-detail" onClick={() => onSelect(point.index)}>
                <span className={styles.pointFlame} aria-hidden="true" /><span ref={label => { if (label) labelRefs.current.set(point.id, label); else labelRefs.current.delete(point.id); }}>{point.name}</span>
            </button>;
        })}
        <p className={styles.mapAttribution}><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© תורמי OpenStreetMap · ODbL</a><span>מפה מאוירת · המיקומים להמחשה</span></p>
    </div>;
}
