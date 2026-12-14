import { useEffect, useRef, useState } from "react";
import {
  Check,
  Clock,
  LocateFixed,
  LoaderCircle,
  MapPin,
  MapPinOff,
  NavigationOff,
  Radar,
  TriangleAlert,
} from "lucide-react";
import { HttpError } from "../../../shared/api/http";
import {
  getCheckInLocation,
  LocationDeniedError,
  openLocationSettingsIfDenied,
  type LocationFix,
} from "../../../shared/telegram/location";
import "./check-in.css";

const screens = {
  ask: [
    LocateFixed,
    "Confirm you’re here",
    "Share a fresh location to verify you’re within 100 m. We save the place and time, never your GPS coordinates.",
  ],
  locating: [
    LoaderCircle,
    "Checking your location…",
    "This may take a few seconds. Keep this window open.",
  ],
  saving: [LoaderCircle, "Confirming your visit…", "We’re verifying your distance from this place."],
  done: [Check, "You’re checked in", "Thanks for visiting! Help others by sharing how you paid."],
  denied: [
    NavigationOff,
    "Location is turned off",
    "Allow location access in Telegram or your device settings, then try again.",
  ],
  far: [MapPinOff, "You’re too far away", "Move within 100 m of the pin and try again."],
  weak: [Radar, "We need a clearer signal", "Step outside or closer to the entrance and try again."],
  cooldown: [Clock, "Already checked in", "You can check in here once every 24 hours."],
  error: [TriangleAlert, "Couldn’t confirm your visit", "Please try again."],
} as const;

type Props = {
  place: { name: string; address?: string | null };
  submit: (position: LocationFix) => Promise<void>;
  onSuccess: () => void;
  onClose: () => void;
  onReview: () => void;
  onReport: () => void;
  onMap: () => void;
};

export function CheckInDialog({ place, submit, onSuccess, onClose, onReview, onReport, onMap }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<keyof typeof screens>("ask");
  const [detail, setDetail] = useState("");
  const [Icon, title, copy] = screens[step];
  const busy = step === "locating" || step === "saving";
  const checked = step === "done" || step === "cooldown";
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  async function check() {
    setStep("locating");
    setDetail("");
    try {
      const position = await getCheckInLocation();
      if (!dialog.current?.open) return;
      setStep("saving");
      await submit(position);
      onSuccess();
      setStep("done");
    } catch (error) {
      if (!dialog.current?.open) return;
      if (error instanceof LocationDeniedError) return setStep("denied");
      if (error instanceof HttpError) {
        if (error.code === "TOO_FAR") return setStep("far");
        if (error.code === "LOW_ACCURACY") return setStep("weak");
        if (error.code === "COOLDOWN") {
          if (error.nextEligibleAt)
            setDetail("Next check-in available " + new Date(error.nextEligibleAt).toLocaleString());
          onSuccess();
          return setStep("cooldown");
        }
      }
      setDetail(error instanceof Error ? error.message : "");
      setStep("error");
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="visit-title"
      className="visit"
      onCancel={(event) => {
        event.preventDefault();
        if (step !== "saving") onClose();
      }}
    >
      <div className="visit-layout">
        <header>
          <MapPin size={20} />
          <div>
            <strong>{place.name}</strong>
            <small>{place.address}</small>
          </div>
        </header>
        <section aria-live="polite">
          <span data-checked={checked}>
            <Icon size={38} className={busy ? "visit-spin" : ""} />
          </span>
          <h2 id="visit-title">{title}</h2>
          <p>{detail || copy}</p>
        </section>
        <footer>
          {step === "denied" && (
            <button
              onClick={() => {
                if (!openLocationSettingsIfDenied())
                  setDetail(
                    "In your browser or device settings, allow location for this site or Telegram. Return here and tap Try again.",
                  );
              }}
            >
              Open settings
            </button>
          )}
          {!busy && (
            <button className="visit-primary" onClick={checked ? onReview : check}>
              {checked ? "Leave a review" : step === "ask" ? "Share my location" : "Try again"}
            </button>
          )}
          {step === "far" && (
            <>
              <button onClick={onMap}>Show on map</button>
              <button onClick={onReport}>Report an incorrect pin</button>
            </>
          )}
          {step !== "saving" && (
            <button onClick={onClose}>{checked ? "Done" : step === "ask" ? "Not now" : "Cancel"}</button>
          )}
        </footer>
      </div>
    </dialog>
  );
}
