/** Server-only configuration, read from environment variables. */

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

function required(name: string, minLength = 1): string {
  const value = process.env[name]?.trim() ?? "";
  if (value.length < minLength) {
    throw new ConfigError(
      value
        ? `${name} must be at least ${minLength} characters`
        : `The server isn't configured: ${name} is missing. See .env.example.`,
    );
  }
  return value;
}

export function supabaseConfig(): { url: string; serviceKey: string } {
  return { url: required("SUPABASE_URL"), serviceKey: required("SUPABASE_SERVICE_ROLE_KEY") };
}

export function sessionSecret(): string {
  return required("SESSION_SECRET", 32);
}

export function pinPepper(): string {
  return required("PIN_PEPPER", 32);
}
