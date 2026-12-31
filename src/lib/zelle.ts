/** A Zelle phone number the way people write it. An email stays as it is. */
export function showZelle(zelle: string): string {
  return zelle.replace(/^(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');
}
