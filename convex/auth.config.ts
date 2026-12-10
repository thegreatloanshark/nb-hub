// Convex trusts the hub's Clerk app. In Clerk, add a JWT template named "convex" (Clerk's Convex
// preset, which carries email and name), then set CLERK_JWT_ISSUER_DOMAIN in Convex to the
// template's issuer (https://<your-app>.clerk.accounts.dev or your Clerk custom domain).
export default {
  providers: process.env.CLERK_JWT_ISSUER_DOMAIN
    ? [{ domain: process.env.CLERK_JWT_ISSUER_DOMAIN, applicationID: "convex" }]
    : [],
};
