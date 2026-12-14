export function responseError(data: unknown, fallback: string) {
  return typeof data === "object" &&
    data !== null &&
    typeof (data as Record<string, unknown>).error === "string"
    ? String((data as Record<string, unknown>).error)
    : fallback;
}
