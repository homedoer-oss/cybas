import { useEffect, useState } from "react";
import { useI18n } from "../i18n";
import { CyberIcon } from "./CyberIcon";

interface GameLoaderProps {
  errorMsg: string | null;
  onRetry: () => void;
}

export function GameLoader({ errorMsg, onRetry }: GameLoaderProps) {
  const { t } = useI18n();
  const [progress, setProgress] = useState(36);

  useEffect(() => {
    if (errorMsg) return;
    setProgress(36);
    const start = Date.now();
    const id = window.setInterval(() => {
      const elapsed = Date.now() - start;
      // Asymptotically approaches 94% while waiting for backend auth/state
      const next = Math.min(94, 36 + 58 * (1 - Math.exp(-elapsed / 1400)));
      setProgress(next);
    }, 60);
    return () => window.clearInterval(id);
  }, [errorMsg]);

  const isAuthBlocked = Boolean(
    errorMsg &&
      (errorMsg.includes("UNAUTHORIZED") ||
        errorMsg.includes("DEV_AUTH") ||
        errorMsg.includes("INIT_DATA") ||
        errorMsg.includes("401"))
  );

  const pct = Math.round(progress);
  const stepText =
    pct < 55 ? t("loaderStepInit") : pct < 78 ? t("loaderStepAuth") : t("loaderStepSync");

  return (
    <main className="app-shell loading-screen">
      <div className="loader-grid-bg" aria-hidden="true" />
      <div className={`loader-card ${errorMsg ? "loader-card-error" : ""}`}>
        <div className="loader-emblem-wrap" aria-hidden="true">
          <div className="loader-emblem-glow" />
          <svg
            className="loader-emblem"
            viewBox="0 0 96 96"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <circle
              cx="48"
              cy="48"
              r="42"
              stroke="var(--cyan)"
              strokeOpacity="0.32"
              strokeWidth="1.5"
              strokeDasharray="6 6"
              className="loader-ring-outer"
            />
            <circle
              cx="48"
              cy="48"
              r="34"
              stroke="var(--emerald)"
              strokeOpacity="0.65"
              strokeWidth="2"
              strokeDasharray="36 18 12 18"
              strokeLinecap="round"
              className="loader-ring-inner"
            />
            <path
              d="M48 18L72 32V64L48 78L24 64V32L48 18Z"
              fill="rgba(19, 24, 34, 0.85)"
              stroke="var(--cyan)"
              strokeWidth="2"
            />
            <path
              d="M48 28L63 36.8V59.2L48 68L33 59.2V36.8L48 28Z"
              stroke="var(--emerald)"
              strokeOpacity="0.55"
              strokeWidth="1.4"
            />
            <circle cx="48" cy="48" r="7" fill="var(--cyan)" className="loader-core-dot" />
            <circle cx="48" cy="48" r="3" fill="#ffffff" />
          </svg>
        </div>

        <h1 className="loader-title">CYBER BASTION</h1>
        <div className="loader-tagline">{t("loaderTagline")}</div>

        {!errorMsg ? (
          <div className="loader-progress-section" role="status" aria-live="polite">
            <div className="loader-progress-meta">
              <span className="loader-step-text">{stepText}</span>
              <span className="loader-pct">{pct}%</span>
            </div>
            <div className="loader-progress-track">
              <div className="loader-progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <div className="loader-step-dots" aria-hidden="true">
              <span className={pct >= 36 ? "active" : ""} />
              <span className={pct >= 55 ? "active" : ""} />
              <span className={pct >= 78 ? "active" : ""} />
            </div>
          </div>
        ) : (
          <div className="loader-error-section">
            <p className="loader-error-msg">
              {isAuthBlocked ? t("openInTelegramDesc") : t("errorPrefix", { msg: errorMsg })}
            </p>
            <div className="row-gap loader-error-actions">
              <a
                className="btn btn-primary"
                href="https://t.me/cyber_bastion_bot/game"
                target="_blank"
                rel="noreferrer"
              >
                {t("openInTelegramBtn")}
              </a>
              <button type="button" className="btn btn-ghost" onClick={onRetry}>
                {t("authRetryBtn")}
              </button>
            </div>
          </div>
        )}

        <div className="loader-footer">
          <CyberIcon name="shield" size={13} />
          <span>{t("loaderSecureLabel")}</span>
        </div>
      </div>
    </main>
  );
}
