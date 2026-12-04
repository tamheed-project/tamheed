export function patientLink(
  token: string,
  currentOrigin = window.location.origin,
  patientOrigin: string | undefined = import.meta.env?.VITE_PATIENT_SITE_ORIGIN,
): string {
  return new URL(`/i/${encodeURIComponent(token)}`, patientOrigin || currentOrigin).href;
}
