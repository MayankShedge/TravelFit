import { z } from "zod";

const email = z.email().max(254);
// Count Unicode code points, preserve whitespace and reject lone surrogates before UTF-8 conversion.
const password = z.string().max(256).refine(value => {
  const length = Array.from(value).length;
  return length >= 15 && length <= 128 && !/[\uD800-\uDFFF]/u.test(value);
});
export const accountEmail = z.strictObject({ email: z.string().trim().toLowerCase().pipe(email) });
export const authCredentials = accountEmail.extend({ password });
export const consumeAccountLink = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), newPassword: password,
});
export const changePassword = z.strictObject({ currentPassword: password, newPassword: password })
  .refine(fields => fields.currentPassword !== fields.newPassword);
export const deleteAccount = z.strictObject({ currentPassword: password, confirmation: z.literal("DELETE") });
export const logoutRequest = z.strictObject({});
export const registrationResponse = z.strictObject({ accepted: z.literal(true) });
export const logoutResponse = z.strictObject({ authenticated: z.literal(false) });
export const authenticatedSession = z.strictObject({
  authenticated: z.literal(true), email, verified: z.boolean(),
  csrfToken: z.string().regex(/^\d{1,16}\.[\w-]{43}$/),
});
export const sessionResponse = z.discriminatedUnion("authenticated", [
  authenticatedSession,
  logoutResponse.extend({ csrfToken: authenticatedSession.shape.csrfToken }),
]);
