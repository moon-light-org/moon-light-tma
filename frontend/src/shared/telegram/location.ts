import { isTimeoutError, locationManager, postEvent, request } from "@telegram-apps/sdk-react";

export type Coordinates = { latitude: number; longitude: number };
export type LocationFix = Coordinates & { accuracyMeters: number | null };

export class LocationDeniedError extends Error {}

let telegramDenied = false;

export function canRequestLocation(): boolean {
  return locationManager.isSupported() || (typeof navigator !== "undefined" && !!navigator.geolocation);
}

// Telegram requires a user gesture to open settings.
export function openLocationSettingsIfDenied(): boolean {
  if (!telegramDenied || !locationManager.isSupported()) return false;
  postEvent("web_app_open_location_settings");
  telegramDenied = false;
  return true;
}

// Use the bridge initialized in init.ts. Loading a second SDK from telegram.org
// made every location request depend on a separate network request at startup.
async function telegramPosition(): Promise<LocationFix | null> {
  if (!locationManager.isSupported()) return null;
  try {
    const status = await request("web_app_check_location", "location_checked", { timeout: 8000 });
    if (!status.available) return null;
    telegramDenied = !!status.access_requested && !status.access_granted;
    if (telegramDenied) {
      throw new LocationDeniedError("Location access is disabled. Tap the location button to open Telegram settings, or use search.");
    }
    const fix = await request("web_app_request_location", "location_requested", { timeout: 8000 });
    if (!fix.available) {
      telegramDenied = true;
      throw new LocationDeniedError("Location was not shared. Enable location access and try again.");
    }
    if (!Number.isFinite(fix.latitude) || !Number.isFinite(fix.longitude)) {
      throw new Error("Your current location is unavailable. Try again.");
    }
    return {
      latitude: fix.latitude,
      longitude: fix.longitude,
      accuracyMeters: Number.isFinite(fix.horizontal_accuracy) ? fix.horizontal_accuracy! : null,
    };
  } catch (error) {
    if (isTimeoutError(error) && !telegramDenied) return null;
    throw error;
  }
}

function browserPosition(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, options));
}

function browserErrorMessage(error: unknown): string {
  const code = (error as { code?: number } | null)?.code;
  if (code === 1) return "Location permission is blocked. Enable it in your browser or device settings, or use search instead.";
  if (code === 2) return "Your current location is unavailable right now. Try again or use search.";
  if (code === 3) return "Location is taking too long. Try again or use search.";
  return "Could not get your current location. Try again or use search.";
}

export async function getCurrentLocation(): Promise<Coordinates> {
  const fix = await telegramPosition();
  if (fix) return { latitude: fix.latitude, longitude: fix.longitude };
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    throw new Error("Geolocation is not available on this device.");
  }
  let position: GeolocationPosition;
  try {
    position = await browserPosition({ enableHighAccuracy: true, timeout: 8000, maximumAge: 0 });
  } catch (initialError) {
    if ((initialError as { code?: number } | null)?.code === 1) {
      throw new Error(browserErrorMessage(initialError));
    }
    try {
      position = await browserPosition({ enableHighAccuracy: false, timeout: 14000, maximumAge: 300000 });
    } catch (error) {
      throw new Error(browserErrorMessage(error));
    }
  }
  return { latitude: position.coords.latitude, longitude: position.coords.longitude };
}

/** Check-ins need a new fix and its reported accuracy, not the map's cached coordinates. */
export async function getCheckInLocation(): Promise<LocationFix> {
  const fix = await telegramPosition();
  if (fix) return fix;
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    throw new Error("Geolocation is not available on this device.");
  }
  let position: GeolocationPosition;
  try {
    position = await browserPosition({ enableHighAccuracy: true, timeout: 8000, maximumAge: 0 });
  } catch (initialError) {
    if ((initialError as { code?: number } | null)?.code === 1) throw new LocationDeniedError(browserErrorMessage(initialError));
    try {
      position = await browserPosition({ enableHighAccuracy: false, timeout: 8000, maximumAge: 0 });
    } catch (error) {
      if ((error as GeolocationPositionError)?.code === 1) throw new LocationDeniedError(browserErrorMessage(error));
      throw new Error(browserErrorMessage(error));
    }
  }
  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracyMeters: Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : null,
  };
}
