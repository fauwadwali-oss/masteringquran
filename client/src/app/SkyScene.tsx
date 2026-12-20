import { useScreenBars } from "@/app/useSystemBars";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Place } from "@/lib/prayer";
import { SITTING_PRAYERS, type SittingDay, type SittingPrayer } from "@/lib/sittings";
import { skyFor, sunAltitude, type Sky } from "@/lib/sky";

const HORIZON = 250;
const PEAK = 132;
const HEIGHT = 300;
const EDGE = 22;
const MARGIN_MS = 40 * 60_000;

/** The sky now. Without a city, a calm daytime sky. */
export function skyNow(day: SittingDay | null, place: Place | null, now: Date): Sky {
    if (!day || !place) return skyFor(30, true);
    const noon = day.times.dhuhr;
    const evening = now > noon;
    return skyFor(sunAltitude(now, noon, place.latitude), !evening);
}

/** Maps the day onto the drawing: real times across, the sun's real height up. */
export function dayPath(day: SittingDay, latitude: number, width: number) {
    const start = day.times.fajr.getTime() - MARGIN_MS;
    const end = day.times.isha.getTime() + MARGIN_MS;
    const noon = day.times.dhuhr;
    const highest = Math.max(4, sunAltitude(noon, noon, latitude));
    const x = (t: number) => EDGE + ((t - start) / (end - start)) * (width - EDGE * 2);
    const y = (t: number) => {
        const a = sunAltitude(new Date(t), noon, latitude);
        return a >= 0 ? HORIZON - (a / highest) * (HORIZON - PEAK) : HORIZON + Math.min(24, -a * 1.5);
    };
    const points: string[] = [];
    for (let i = 0; i <= 100; i++) {
        const t = start + ((end - start) * i) / 100;
        if (y(t) <= HORIZON) points.push(`${x(t).toFixed(1)} ${y(t).toFixed(1)}`);
    }
    return { x, y, start, end, line: points.length > 1 ? `M${points.join(" L")}` : "" };
}

const STARS = Array.from({ length: 34 }, (_, i) => ({
    x: ((i * 61.8034) % 100) / 100,
    y: 108 + ((i * 37.7) % 120),
    r: [0.8, 1, 1.4][i % 3],
    o: 0.45 + ((i * 17) % 45) / 100,
}));

interface SkySceneProps {
    day: SittingDay | null;
    place: Place | null;
    now: Date;
    chosen: readonly SittingPrayer[];
    done: readonly SittingPrayer[];
}

export default function SkyScene({ day, place, now, chosen, done }: SkySceneProps) {
    const box = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(390);
    useEffect(() => {
        if (!box.current) return;
        const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)));
        observer.observe(box.current);
        return () => observer.disconnect();
    }, []);

    const sky = skyNow(day, place, now);
    const path = useMemo(() => (day && place ? dayPath(day, place.latitude, width) : null), [day, place, width]);
    const t = now.getTime();
    const sunUp = path && t >= path.start && t <= path.end && path.y(t) <= HORIZON + 1;
    useScreenBars(sky.lightText ? "dark" : "light", sky.night ? "dark" : undefined);
    const ink = sky.lightText ? "#ffffff" : "#12303d";
    const horizon = `M0 ${HORIZON + 6}C${width * 0.23} ${HORIZON - 5} ${width * 0.77} ${HORIZON - 5} ${width} ${HORIZON + 6}V${HEIGHT}H0z`;

    return (
        <div ref={box} aria-hidden className="pointer-events-none absolute inset-x-0 top-0 overflow-hidden" style={{ height: `calc(${HEIGHT}px + env(safe-area-inset-top))` }}>
            <div className="absolute inset-x-0 top-0" style={{ bottom: HEIGHT - HORIZON - 8, background: sky.background }} />
            <svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} className="absolute bottom-0 left-0">
                {sky.stars && STARS.map((s, i) => <circle key={i} cx={s.x * width} cy={s.y} r={s.r} fill="#ffffff" opacity={s.o} />)}
                {sky.stars && <circle cx={width * 0.79} cy={138} r={16} fill="#f4f1e6" />}
                {sunUp && path && (
                    <g fill="#fff3cf">
                        <circle cx={path.x(t)} cy={path.y(t)} r={44} opacity={0.28} />
                        <circle cx={path.x(t)} cy={path.y(t)} r={27} opacity={0.45} />
                        <circle cx={path.x(t)} cy={path.y(t)} r={14} fill="#fffaf0" />
                    </g>
                )}
                {path && <path d={path.line} fill="none" stroke={ink} strokeOpacity={0.7} strokeWidth={1.5} strokeDasharray="2 5" strokeLinecap="round" />}
                <path d={horizon} fill="var(--app-paper)" />
                {path &&
                    day &&
                    SITTING_PRAYERS.map((p) => {
                        const at = day.times[p].getTime();
                        const below = path.y(at) > HORIZON - 6;
                        const color = below ? "var(--app-accent)" : ink;
                        const read = done.includes(p);
                        return (
                            <circle
                                key={p}
                                cx={path.x(at)}
                                cy={path.y(at)}
                                r={read ? 6 : 5}
                                fill={read ? color : below ? "var(--app-paper)" : "none"}
                                stroke={color}
                                strokeWidth={2}
                                opacity={chosen.length && !chosen.includes(p) ? 0.35 : 1}
                            />
                        );
                    })}
            </svg>
        </div>
    );
}
