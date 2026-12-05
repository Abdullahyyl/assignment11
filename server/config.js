// Settings that come from the environment (loaded with --env-file=.env)
export const JWT_SECRET = process.env.JWT_SECRET ?? "";

// "1h", "30m" ... A plain number (for example "3600") means seconds.
const expiresIn = process.env.JWT_EXPIRES_IN || "1h";
export const JWT_EXPIRES_IN = /^\d+$/.test(expiresIn) ? Number(expiresIn) : expiresIn;

// Cost factor of bcrypt: every +1 doubles the time of one hash
export const BCRYPT_COST = 12;

// bcrypt only uses the first 72 bytes of a password
export const MAX_PASSWORD_BYTES = 72;
export const MIN_PASSWORD_LENGTH = 8;

// The server must never run with a missing or weak secret
export function assertJwtSecret() {
  if (JWT_SECRET.length < 32) {
    console.error("JWT_SECRET is missing or shorter than 32 characters.");
    console.error('Generate one: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))"');
    process.exit(1);
  }
}
