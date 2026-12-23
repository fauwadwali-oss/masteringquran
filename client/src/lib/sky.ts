// Where the sun is, and what colour the sky is, for the app's home screen. Worked out on the device.

const RAD = Math.PI / 180;

/** Sun's height in degrees. `noon` is the place's Dhuhr for that day, close to solar noon. */
export function sunAltitude(when: Date, noon: Date, latitude: number): number {
    const dayOfYear = Math.floor((noon.getTime() - Date.UTC(noon.getUTCFullYear(), 0, 0)) / 86_400_000);
    const declination = -23.44 * Math.cos((2 * Math.PI * (dayOfYear + 10)) / 365.24) * RAD;
    const hour = ((when.getTime() - noon.getTime()) / 3_600_000) * 15 * RAD;
    const lat = latitude * RAD;
    return Math.asin(Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hour)) / RAD;
}

type Rgb = [number, number, number];
type Stop = { at: number; colors: [string, string, string, string] };
// Top of the sky down to the horizon, by the sun's height.
const MORNING: Stop[] = [
    { at: -18, colors: ["#0b1424", "#14233b", "#1b2e4c", "#22385a"] },
    { at: -10, colors: ["#1a2b50", "#3c4a78", "#86708f", "#c98f8a"] },
    { at: -4, colors: ["#2c4674", "#59608f", "#d6998f", "#f9d5a5"] },
    { at: 0.6, colors: ["#34558a", "#5f6b98", "#e0a792", "#fbdcae"] },
    { at: 1.2, colors: ["#8db9d6", "#a9cbdc", "#e3dccb", "#f8e3b9"] },
    { at: 18, colors: ["#8fc3dc", "#b4d8e4", "#d9e6df", "#f2ead0"] },
];
const EVENING: Stop[] = [
    { at: -18, colors: ["#0b1424", "#14233b", "#1b2e4c", "#22385a"] },
    { at: -10, colors: ["#172443", "#343a66", "#6d4d78", "#a85f74"] },
    { at: -4, colors: ["#27365c", "#5f4c7c", "#b76379", "#f0a06f"] },
    { at: 0.6, colors: ["#33507f", "#6b5a85", "#cf7f78", "#f6b27c"] },
    { at: 1.2, colors: ["#94b9d5", "#b3c5d0", "#eac9a0", "#f6bd84"] },
    { at: 18, colors: ["#8fc3dc", "#b4d8e4", "#d9e6df", "#f2ead0"] },
];

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const mix = (a: string, b: string, t: number) => `rgb(${rgb(a).map((x, i) => Math.round(x + (rgb(b)[i] - x) * t)).join(", ")})`;

export interface Sky {
    /** CSS background for the sky. */
    background: string;
    /** True when text on the top of the sky should be light. */
    lightText: boolean;
    /** True from a little after sunset until a little before sunrise. */
    night: boolean;
    stars: boolean;
}

export function skyFor(altitude: number, beforeNoon: boolean): Sky {
    const stops = beforeNoon ? MORNING : EVENING;
    const a = Math.min(18, Math.max(-18, altitude));
    const i = Math.max(0, stops.findIndex((s, k) => k < stops.length - 1 && a <= stops[k + 1].at));
    const [low, high] = [stops[i], stops[i + 1]];
    const t = (a - low.at) / (high.at - low.at);
    const c = low.colors.map((x, k) => mix(x, high.colors[k], t));
    return {
        background: `linear-gradient(180deg, ${c[0]} 0%, ${c[1]} 56%, ${c[2]} 84%, ${c[3]} 100%)`,
        lightText: altitude < 0.9,
        night: altitude < -0.8,
        stars: altitude < -11,
    };
}
