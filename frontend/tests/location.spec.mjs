import assert from "node:assert/strict";
import { canRequestLocation, getCheckInLocation, getCurrentLocation, openLocationSettingsIfDenied } from "../.tmp-tests/location.js";

const position = { latitude: 33.7, longitude: 73.0 };
let browserCalls = 0;
let nativeCalls = 0;
let settingsCalls = 0;
let initCalls = 0;

// Run the bundled SDK with Telegram events but no downloadable WebApp script.
globalThis.window = Object.assign(new EventTarget(), {
  parent: new MessageChannel().port1,
  location: { hash: "#tgWebAppData=fixture", search: "" },
  setTimeout, clearTimeout,
});
globalThis.document = {
  createElement: () => ({}),
  head: { appendChild(script) { queueMicrotask(() => script.onerror()); } },
};
const { configure, emitEvent } = await import("@telegram-apps/sdk-react");

function setup({ version = true, available = true, requested = false, granted = false, result = position, stall = false, stallCheck = false } = {}) {
  configure({
    launchParams: { tgWebAppPlatform: "android", tgWebAppVersion: version ? "8.0" : "7.0" },
    postEvent(method) {
      if (method === "web_app_check_location") {
        initCalls++;
        if (!stallCheck) queueMicrotask(() => emitEvent("location_checked", { available, access_requested: requested, access_granted: granted }));
      } else if (method === "web_app_request_location") {
        nativeCalls++;
        if (!stall) queueMicrotask(() => emitEvent("location_requested", { available: !!result, ...result }));
      } else if (method === "web_app_open_location_settings") {
        settingsCalls++;
      }
    },
  });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {
    geolocation: { getCurrentPosition(success) { browserCalls++; success({ coords: position }); } },
  } });
  browserCalls = nativeCalls = settingsCalls = initCalls = 0;
}

setup();
assert.equal(canRequestLocation(), true);
assert.deepEqual(await getCurrentLocation(), position);
assert.equal(initCalls, 1);
assert.equal(nativeCalls, 1);
assert.equal(browserCalls, 0, "Use Telegram rather than asking the browser too");

setup({ requested: true, granted: true });
assert.deepEqual(await getCurrentLocation(), position);
assert.equal(initCalls, 1, "Recheck access after settings changes");
assert.equal(nativeCalls, 1, "Previously granted access still returns a fresh location");
assert.equal(browserCalls, 0);

setup({ requested: true, granted: true, result: { ...position, horizontal_accuracy: 12 } });
assert.deepEqual(await getCheckInLocation(), { ...position, accuracyMeters: 12 });
assert.equal(browserCalls, 0, "Check-in uses the Telegram fix and its accuracy");

setup({ requested: true, granted: true });
assert.deepEqual(await getCheckInLocation(), { ...position, accuracyMeters: null }, "Missing accuracy must remain explicit");

setup({ available: false });
navigator.geolocation.getCurrentPosition = (success, failure, options) => {
  browserCalls++;
  if (options.enableHighAccuracy) failure({ code: 3 });
  else success({ coords: { ...position, accuracy: 24 } });
};
assert.deepEqual(await getCheckInLocation(), { ...position, accuracyMeters: 24 }, "Check-in retries after a precise location timeout");
assert.equal(browserCalls, 2);

setup({ requested: true, granted: true, stall: true });
const originalSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (callback, delay, ...args) => originalSetTimeout(callback, delay === 8000 ? 0 : delay, ...args);
try {
  assert.deepEqual(await getCheckInLocation(), { ...position, accuracyMeters: null }, "A stalled Telegram bridge falls back when access was granted");
  assert.equal(nativeCalls, 1);
  assert.equal(browserCalls, 1);
} finally {
  globalThis.setTimeout = originalSetTimeout;
}

setup({ stallCheck: true });
globalThis.setTimeout = (callback, delay, ...args) => originalSetTimeout(callback, delay === 8000 ? 0 : delay, ...args);
try {
  assert.deepEqual(await getCurrentLocation(), position, "Map location recovers from a stalled Telegram bridge");
  assert.equal(browserCalls, 1);
} finally {
  globalThis.setTimeout = originalSetTimeout;
}

setup();
delete navigator.geolocation;
assert.equal(canRequestLocation(), true);
assert.deepEqual(await getCurrentLocation(), position, "Retry uses Telegram after a stalled access check");
assert.deepEqual(await getCheckInLocation(), { ...position, accuracyMeters: null });
assert.equal(nativeCalls, 2, "Both flows work without telegram.org or browser geolocation");

setup({ requested: true, granted: false });
await assert.rejects(getCheckInLocation(), /Location access is disabled/);
assert.equal(browserCalls, 0, "Check-in must not bypass a Telegram permission denial");
await assert.rejects(getCurrentLocation(), /Location access is disabled/);
assert.equal(nativeCalls, 0, "Do not request permission again after a denial");
assert.equal(browserCalls, 0, "Do not bypass native denial with a browser prompt");
assert.equal(settingsCalls, 0, "Startup must not open settings without a user gesture");
assert.equal(openLocationSettingsIfDenied(), true);
assert.equal(settingsCalls, 1);

setup({ result: null });
await assert.rejects(getCurrentLocation(), /Location was not shared/);
assert.equal(browserCalls, 0, "A declined native request must not trigger a second prompt");

setup({ result: { latitude: NaN, longitude: 73 } });
await assert.rejects(getCurrentLocation(), /unavailable/);
assert.equal(browserCalls, 0);

setup({ available: false });
assert.deepEqual(await getCurrentLocation(), position);
assert.equal(nativeCalls, 0);
assert.equal(browserCalls, 1, "Use browser fallback when native location is unavailable");

setup({ version: false });
assert.deepEqual(await getCurrentLocation(), position);
assert.equal(initCalls, 0);
assert.equal(browserCalls, 1, "Older clients use the browser fallback");

setup();
configure({ launchParams: { tgWebAppVersion: "0.0", tgWebAppPlatform: "unknown" } });
assert.deepEqual(await getCurrentLocation(), position);
assert.equal(browserCalls, 1, "Standalone browser usage remains supported");

setup({ version: false });
navigator.geolocation.getCurrentPosition = (_success, failure) => { browserCalls++; failure({ code: 1 }); };
await assert.rejects(getCurrentLocation(), /Location permission is blocked/);
assert.equal(browserCalls, 1, "Do not retry a denied browser request");

setup({ version: false });
navigator.geolocation.getCurrentPosition = (success, failure) => {
  browserCalls++;
  if (browserCalls === 1) failure({ code: 3 });
  else success({ coords: position });
};
assert.deepEqual(await getCurrentLocation(), position);
assert.equal(browserCalls, 2, "Retry an accuracy timeout with the lower accuracy fallback");

setup({ version: false });
delete navigator.geolocation;
assert.equal(canRequestLocation(), false);
await assert.rejects(getCurrentLocation(), /not available/);

console.log("Location tests passed (native access, denial, settings and browser fallback)");
