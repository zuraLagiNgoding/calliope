// API keys live in the OS credential store (Windows Credential Manager, macOS
// Keychain, libsecret on Linux) via Bun.secrets. They are never written to the
// SQLite database, project folders or logs, and never returned to the UI.
import { env } from "../env.ts";
import { HttpError } from "../http.ts";

const name = (providerId: string) => `provider:${providerId}`;

export async function setApiKey(providerId: string, key: string): Promise<void> {
  try {
    await Bun.secrets.set({ service: env.secretService, name: name(providerId), value: key });
  } catch (e) {
    throw new HttpError(500, `Could not store API key in the OS credential store: ${(e as Error).message}`);
  }
}

export async function getApiKey(providerId: string): Promise<string | null> {
  try {
    return await Bun.secrets.get({ service: env.secretService, name: name(providerId) });
  } catch (e) {
    throw new HttpError(500, `Could not read API key from the OS credential store: ${(e as Error).message}`);
  }
}

export async function deleteApiKey(providerId: string): Promise<void> {
  try {
    await Bun.secrets.delete({ service: env.secretService, name: name(providerId) });
  } catch {
    // Missing entries are fine.
  }
}
