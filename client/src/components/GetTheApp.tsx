import { useState } from "react";
import { Apple, ExternalLink, Smartphone } from "lucide-react";
import { isNativePlatform } from "@/lib/api";
import {
    APP_STORE_URL, IOS_ON_APP_STORE, PLAY_STORE_URL, TESTFLIGHT_APP_URL, TESTFLIGHT_URL,
    detectDevicePlatform,
} from "@/lib/appLinks";

const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors";

function AndroidCard() {
    return (
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white">
                <Smartphone className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                <h3 className="font-semibold">Android</h3>
            </div>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Available now on Google Play. Free, no ads.
            </p>
            <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer" className={`${button} mt-4 bg-emerald-700 text-white hover:bg-emerald-800`}>
                Get it on Google Play <ExternalLink className="h-4 w-4" />
            </a>
        </div>
    );
}

function IosCard() {
    if (IOS_ON_APP_STORE && APP_STORE_URL) {
        return (
            <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
                <div className="flex items-center gap-2 text-slate-900 dark:text-white">
                    <Apple className="h-5 w-5" />
                    <h3 className="font-semibold">iPhone and iPad</h3>
                </div>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">Available on the App Store. Free, no ads.</p>
                <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer" className={`${button} mt-4 bg-slate-900 text-white hover:bg-slate-700 dark:bg-white dark:text-slate-900`}>
                    Open the App Store <ExternalLink className="h-4 w-4" />
                </a>
            </div>
        );
    }
    return (
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-2 text-slate-900 dark:text-white">
                <Apple className="h-5 w-5" />
                <h3 className="font-semibold">iPhone and iPad</h3>
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">Beta on TestFlight</span>
            </div>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                The iPhone app is not on the App Store yet. It is in Apple's review. Until then you can join the public beta through Apple's TestFlight app.
            </p>
            <a href={TESTFLIGHT_URL} target="_blank" rel="noopener noreferrer" className={`${button} mt-4 bg-slate-900 text-white hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200`}>
                Join the beta on TestFlight <ExternalLink className="h-4 w-4" />
            </a>
            <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Open this link on your iPhone. You need the free{" "}
                <a href={TESTFLIGHT_APP_URL} target="_blank" rel="noopener noreferrer" className="underline hover:text-slate-700 dark:hover:text-slate-200">TestFlight app</a>{" "}
                from Apple first.
            </p>
        </div>
    );
}

/** Store links for the native apps. Renders nothing inside the iOS or Android app. */
export default function GetTheApp() {
    const [platform] = useState(detectDevicePlatform);
    if (isNativePlatform()) return null;
    const cards = platform === "ios" ? [<IosCard key="ios" />, <AndroidCard key="android" />] : [<AndroidCard key="android" />, <IosCard key="ios" />];
    return <div className="grid gap-4 md:grid-cols-2">{cards}</div>;
}
