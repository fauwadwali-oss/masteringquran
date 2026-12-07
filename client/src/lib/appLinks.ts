// Where to get the native apps. Shown on the website only, never inside the apps
// (Apple rejects an iOS app that points to Google Play or TestFlight).
//
// iOS is a public TestFlight beta while the App Store version is in review. When Apple
// approves it: set IOS_ON_APP_STORE to true and fill in APP_STORE_URL. Until then the site
// must not use the "Download on the App Store" badge or wording.
export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.nusratwaliventures.masteringquran";
export const TESTFLIGHT_URL = "https://testflight.apple.com/join/unEau4cY";
export const TESTFLIGHT_APP_URL = "https://apps.apple.com/app/testflight/id899247664";
export const IOS_ON_APP_STORE = false;
export const APP_STORE_URL = "";

export type DevicePlatform = "ios" | "android" | "other";

export function detectDevicePlatform(): DevicePlatform {
    if (typeof navigator === "undefined") return "other";
    const ua = navigator.userAgent || "";
    if (/android/i.test(ua)) return "android";
    // iPadOS reports itself as a Mac; touch support tells them apart.
    if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
    return "other";
}
