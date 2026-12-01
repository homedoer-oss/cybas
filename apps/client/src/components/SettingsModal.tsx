import { useState } from "react";
import { NICKNAME_MAX_LEN, NameValidationError, validateNickname } from "@cyber-bastion/shared";
import { HydratedPlayerState, updateNickname, updatePreferences } from "../api";
import { LANGUAGES, useI18n } from "../i18n";
import { isSoundMuted, toggleSoundMute } from "../sound";
import { hapticNotify, hapticSelect } from "../tma";
import { THEME_CONCEPTS, ThemeId } from "../themes";
import { CyberIcon } from "./CyberIcon";

interface SettingsModalProps {
  token: string;
  currentNickname: string;
  notifyOffline: boolean;
  theme: ThemeId;
  onSelectTheme: (id: ThemeId) => void;
  onStateChange: (next: HydratedPlayerState) => void;
  onOpenGuide: () => void;
  onError: (msg: string) => void;
  onClose: () => void;
}

export function SettingsModal({
  token,
  currentNickname,
  notifyOffline,
  theme,
  onSelectTheme,
  onStateChange,
  onOpenGuide,
  onError,
  onClose,
}: SettingsModalProps) {
  const { lang, setLang, t, themeName, themeDesc } = useI18n();
  const [muted, setMuted] = useState(isSoundMuted());
  const [savingNotify, setSavingNotify] = useState(false);
  const [nickInput, setNickInput] = useState(currentNickname);
  const [savingNick, setSavingNick] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  function getNicknameErrorText(code: NameValidationError): string {
    switch (code) {
      case "FORBIDDEN_LINK":
        return t("nickErrForbiddenLink");
      case "TOO_SHORT":
        return t("nickErrTooShort");
      case "TOO_LONG":
        return t("nickErrTooLong", { max: NICKNAME_MAX_LEN });
      case "INVALID_CHARS":
        return t("nickErrInvalidChars");
    }
  }

  const check = validateNickname(nickInput);
  const unchanged = check.ok && check.value === currentNickname;
  const validationError = !check.ok ? getNicknameErrorText(check.error) : null;

  async function handleSaveNickname() {
    if (!check.ok || unchanged || savingNick) return;
    setSavingNick(true);
    setSavedNotice(false);
    try {
      const res = await updateNickname(token, check.value);
      onStateChange(res.state);
      setNickInput(res.state.user.nickname);
      setSavedNotice(true);
      hapticNotify("success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save nickname";
      if (msg.includes("FORBIDDEN_LINK")) {
        onError(t("nickErrForbiddenLink"));
      } else {
        onError(t("nickErrInvalid"));
      }
      hapticNotify("error");
    } finally {
      setSavingNick(false);
    }
  }

  return (
    <div
      className="modal-backdrop unit3d-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("settingsTitle")}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="card unit3d-modal settings-modal">
        <div className="row-between">
          <div>
            <div className="card-title">{t("settingsTitle")}</div>
            <div className="card-sub">{t("settingsSubtitle")}</div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm unit3d-close"
            onClick={onClose}
            aria-label={t("close")}
          >
            <CyberIcon name="close" size={16} />
          </button>
        </div>

        <div className="settings-sound-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
          <div>
            <div className="module-name inline-icon-label">
              <CyberIcon name="globe" size={15} />
              <span>{t("settingsLanguageTitle")}</span>
            </div>
            <div className="card-sub">{t("settingsLanguageSub")}</div>
          </div>
          <div className="lang-grid">
            {LANGUAGES.map((opt) => {
              const active = lang === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`lang-btn ${active ? "active" : ""}`}
                  onClick={() => {
                    setLang(opt.id);
                    hapticSelect();
                  }}
                >
                  <span className="lang-code">{opt.flag}</span>
                  <span className="truncate">{opt.nativeName}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="settings-sound-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
          <div>
            <div className="module-name">{t("settingsNicknameTitle")}</div>
            <div className="card-sub">{t("settingsNicknameSub")}</div>
          </div>
          <div className="row-gap">
            <input
              className="input"
              maxLength={NICKNAME_MAX_LEN}
              placeholder={t("settingsNicknamePlaceholder")}
              value={nickInput}
              onChange={(e) => {
                setNickInput(e.target.value);
                setSavedNotice(false);
              }}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!check.ok || unchanged || savingNick}
              onClick={() => void handleSaveNickname()}
            >
              {savingNick ? "..." : t("save")}
            </button>
          </div>
          {validationError && (
            <div className="card-sub" style={{ color: "var(--danger, #ff6b6b)" }}>
              {validationError}
            </div>
          )}
          {savedNotice && !validationError && (
            <div className="card-sub" style={{ color: "var(--accent, #22d3ee)" }}>
              {t("settingsNicknameUpdated")}
            </div>
          )}
        </div>

        <div className="row-between settings-sound-row">
          <div>
            <div className="module-name">{t("settingsGuideTitle")}</div>
            <div className="card-sub">{t("settingsGuideSub")}</div>
          </div>
          <button
            type="button"
            className="btn btn-accent btn-sm nowrap"
            onClick={() => {
              hapticSelect();
              onClose();
              onOpenGuide();
            }}
          >
            <CyberIcon name="guide" size={15} />
            <span>{t("settingsGuideOpenBtn")}</span>
          </button>
        </div>

        <div className="row-between settings-sound-row">
          <div>
            <div className="module-name">{t("settingsSoundTitle")}</div>
            <div className="card-sub">{t("settingsSoundSub")}</div>
          </div>
          <button
            type="button"
            className={`btn btn-sm ${muted ? "btn-ghost" : "btn-primary"}`}
            onClick={() => {
              setMuted(toggleSoundMute());
              hapticSelect();
            }}
          >
            <CyberIcon name={muted ? "soundOff" : "soundOn"} size={15} />
            <span>{muted ? t("settingsSoundOff") : t("settingsSoundOn")}</span>
          </button>
        </div>

        <div className="row-between settings-sound-row">
          <div>
            <div className="module-name">{t("settingsNotifyTitle")}</div>
            <div className="card-sub">{t("settingsNotifySub")}</div>
          </div>
          <button
            type="button"
            className={`btn btn-sm nowrap ${notifyOffline ? "btn-primary" : "btn-ghost"}`}
            disabled={savingNotify}
            onClick={async () => {
              setSavingNotify(true);
              try {
                const res = await updatePreferences(token, !notifyOffline);
                onStateChange(res.state);
                hapticSelect();
              } catch (err) {
                onError(err instanceof Error ? err.message : t("actionFailed"));
              } finally {
                setSavingNotify(false);
              }
            }}
          >
            <span>{notifyOffline ? t("settingsNotifyOn") : t("settingsNotifyOff")}</span>
          </button>
        </div>

        <div>
          <div className="card-title" style={{ marginBottom: 8 }}>
            {t("settingsThemesTitle")}
          </div>
          <div className="theme-list">
            {THEME_CONCEPTS.map((th) => {
              const active = theme === th.id;
              return (
                <button
                  key={th.id}
                  type="button"
                  className={`theme-option ${active ? "active" : ""}`}
                  onClick={() => {
                    onSelectTheme(th.id);
                    hapticSelect();
                  }}
                >
                  <div className="theme-swatches" aria-hidden="true">
                    {th.swatches.map((hex, i) => (
                      <span
                        key={i}
                        className="theme-swatch"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  <div className="min-w-0" style={{ textAlign: "left", flex: 1 }}>
                    <div className="module-name">
                      <span className="truncate">{themeName(th.id)}</span>
                      {active && <span className="tag">{t("settingsThemeActive")}</span>}
                    </div>
                    <div className="card-sub">{themeDesc(th.id)}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
