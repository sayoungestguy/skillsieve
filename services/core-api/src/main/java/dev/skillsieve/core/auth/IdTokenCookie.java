package dev.skillsieve.core.auth;

import java.time.Duration;
import org.springframework.http.ResponseCookie;

/**
 * Keeps Keycloak's raw ID token for sign-out only: sent back as id_token_hint so Keycloak ends its
 * session without asking "Do you want to log out?" (ADR-009). HttpOnly and scoped to the OIDC
 * endpoints, so no other request carries it. Not trusted for anything: Keycloak checks it.
 */
final class IdTokenCookie {

  static final String NAME = "ss_idt";
  private static final String PATH = "/api/auth/oidc";

  private IdTokenCookie() {}

  static ResponseCookie issue(String idToken, Duration ttl, boolean secure) {
    return base(idToken, secure).maxAge(ttl).build();
  }

  static ResponseCookie clear(boolean secure) {
    return base("", secure).maxAge(Duration.ZERO).build();
  }

  private static ResponseCookie.ResponseCookieBuilder base(String value, boolean secure) {
    // Lax, not Strict: the sign-out link is a top-level navigation that must carry it.
    return ResponseCookie.from(NAME, value)
        .httpOnly(true)
        .secure(secure)
        .sameSite("Lax")
        .path(PATH);
  }
}
