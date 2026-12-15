# @nexus/ui

## 0.1.1

### Patch Changes

- 2290664: Signing in through Google, GitHub, Slack, OIDC or SAML as a deactivated account now answers 403 `account_disabled`, and the login page says the account was deactivated. It used to fail with a 500 from the unique email.

  - Two sign-ups racing for one address get 409 `email_taken` instead of a 500.
