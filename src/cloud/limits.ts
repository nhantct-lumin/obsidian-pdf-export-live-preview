/** Hard client-side cap (Lumin's paid-plan limit). The free-plan limit (20 MB) is enforced server-side. */
export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;

/**
 * The upload limit in the mobile app. An upload holds the file and the
 * request body built from it, about twice the file's size, which a phone
 * may not have to spare.
 */
export const MAX_UPLOAD_BYTES_MOBILE = 50 * 1024 * 1024;
