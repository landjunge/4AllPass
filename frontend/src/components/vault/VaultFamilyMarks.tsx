import { useEffect, useState, type ReactNode } from "react";
import {
  FAMILY_VAULT_SLOTS,
  familyVaultPreferenceKey,
  readFamilyVaultMarks,
  toggleFamilyVaultMark,
  type FamilyVaultSlot,
} from "../../lib/vault-family-marks.ts";
import { useCopy } from "../../state/copy-mode.tsx";

export function VaultFamilyMarks({ authority, account, vaultId }: {
  authority: string;
  account: string;
  vaultId: string;
}): ReactNode {
  const { t } = useCopy();
  const [preferences, setPreferences] = useState<{ key: string; slots: FamilyVaultSlot[] } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void familyVaultPreferenceKey(authority, account, vaultId).then((key) => {
      if (!active) return;
      if (!key) {
        setFailed(true);
        return;
      }
      setPreferences({ key, slots: readFamilyVaultMarks(key) });
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [authority, account, vaultId]);

  if (!preferences && !failed) return null;
  const label = t({ de: "KiraBridge-Markierungen", en: "KiraBridge markers" });
  return (
    <div className="vault-family-marks">
      {preferences ? (
        <div className="kind-filters" role="group" aria-label={label} aria-describedby="vault-family-marks-hint">
          <span className="muted small">{label}</span>
          {FAMILY_VAULT_SLOTS.map((slot) => (
            <button
              key={slot}
              type="button"
              className={preferences.slots.includes(slot) ? "chip active" : "chip"}
              aria-pressed={preferences.slots.includes(slot)}
              aria-label={t({ de: `Tresor für ${slot} markieren`, en: `Mark vault for ${slot}` })}
              onClick={() => {
                try {
                  const slots = toggleFamilyVaultMark(preferences.key, slot);
                  setPreferences({ key: preferences.key, slots });
                  setFailed(false);
                } catch {
                  setFailed(true);
                }
              }}
            >
              {slot}
            </button>
          ))}
        </div>
      ) : null}
      <p className="muted small" id="vault-family-marks-hint">
        {t({ de: "Markierungen gelten auf diesem Gerät. Freigaben verwaltest du getrennt.",
          en: "Markers are saved on this device. Access is managed separately." })}
      </p>
      {failed ? (
        <p className="hint compact" role="status">
          {t({ de: "KiraBridge-Markierungen sind vorübergehend nicht verfügbar.",
            en: "KiraBridge markers are temporarily unavailable." })}
        </p>
      ) : null}
    </div>
  );
}
