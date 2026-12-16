import * as Updates from 'expo-updates';
import { fmtShortDate, fmtTime } from './format';

/** Which code is running: the one built into the APK, or an update from EAS Update.
 *  `version` is the first line ("Versione 1.1.4", or "Versione di sviluppo" in the dev build),
 *  `detail` the second one, when there is one. */
export function versionParts(): { version: string; detail: string | null } {
  if (!Updates.isEnabled) return { version: 'Versione di sviluppo', detail: null };
  const version = `Versione ${Updates.runtimeVersion ?? '?'}`;
  const at = Updates.createdAt;
  if (Updates.isEmbeddedLaunch || !at) return { version, detail: "Codice dell'installazione" };
  return { version, detail: `Aggiornamento del ${fmtShortDate(at.getTime())} alle ${fmtTime(at.getTime())}` };
}

/** The same in one line, as Altro shows it. */
export function versionText(): string {
  const { version, detail } = versionParts();
  return detail ? `${version} · ${detail.charAt(0).toLowerCase()}${detail.slice(1)}` : version;
}
