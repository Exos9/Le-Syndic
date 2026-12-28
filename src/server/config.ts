function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export function appOrigin(): string {
  return new URL(required("APP_URL")).origin;
}

export const isSecure = () => appOrigin().startsWith("https:");

export function oidcSettings() {
  return {
    issuer: new URL(required("OIDC_ISSUER")),
    clientId: required("OIDC_CLIENT_ID"),
    clientSecret: required("OIDC_CLIENT_SECRET"),
    redirectUri: `${appOrigin()}/api/auth/callback`,
  };
}
